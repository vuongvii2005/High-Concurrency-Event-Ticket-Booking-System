import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { BookingsService } from '../src/bookings.js';

// These tests commit concurrent requests. Only run them against a dedicated test database.
describe.runIf(process.env.DB_NAME?.endsWith('_test'))('Ticket lifecycle (PostgreSQL)', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let api: ReturnType<typeof request>;
  let owner: string, other: string, customer: string, admin: string;

  async function account(role: string) {
    const { body } = await api
      .post('/api/auth/register')
      .send({
        email: randomUUID() + '@example.invalid',
        displayName: 'Test',
        password: randomUUID(),
        role,
      })
      .expect(201);
    expect(body.user.role).toBe('CUSTOMER');
    if (role !== 'CUSTOMER') await db.query('UPDATE users SET role=$1 WHERE id=$2', [role, body.user.id]);
    return 'Bearer ' + body.accessToken;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    await app.init();
    db = app.get(DataSource);
    api = request(app.getHttpServer());
    owner = await account('ORGANIZER');
    other = await account('ORGANIZER');
    customer = await account('CUSTOMER');
    admin = await account('ADMIN');
  });
  afterAll(async () => {
    await app?.close();
  });

  async function show(capacity: number, secondType = false) {
    const time = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const { body: event } = await api
      .post('/api/events')
      .set('Authorization', owner)
      .send({
        title: 'Show',
        venueName: 'Hall',
        startsAt: time(24),
        endsAt: time(26),
      })
      .expect(201);
    const url = '/api/events/' + event.id;
    const { body: ticket } = await api
      .post(url + '/ticket-types')
      .set('Authorization', owner)
      .send({
        name: 'Standard',
        capacity,
        price: 100,
        saleStartsAt: time(-1),
        saleEndsAt: time(23),
      })
      .expect(201);
    if (secondType) {
      await api
        .post(url + '/ticket-types')
        .set('Authorization', owner)
        .send({
          name: 'Balcony',
          capacity: 1,
          price: 200,
          saleStartsAt: time(-1),
          saleEndsAt: time(23),
        })
        .expect(201);
    }
    await api
      .post(url + '/publish')
      .set('Authorization', owner)
      .expect(201);
    return {
      id: event.id,
      reserve: (idempotencyKey = randomUUID()) =>
        api
          .post('/api/bookings')
          .set('Authorization', customer)
          .send({ eventId: event.id, idempotencyKey, items: [{ ticketTypeId: ticket.id, quantity: 1 }] }),
      scan: (code: string, actor = owner) =>
        api
          .post(url + '/check-in')
          .set('Authorization', actor)
          .send({ code }),
      report: (query = '', actor = owner) => api.get(url + '/operations' + query).set('Authorization', actor),
    };
  }
  const pay = (id: string) => api.post('/api/bookings/' + id + '/pay-simulated').set('Authorization', customer);

  it('admits exactly once, records the operator and restricts event access', async () => {
    const event = await show(2);
    const another = await show(1);
    const { body: order } = await event.reserve().expect(201);
    const [paid, replay] = await Promise.all([pay(order.id).expect(201), pay(order.id).expect(201)]);
    expect(paid.body.tickets).toHaveLength(1);
    expect(replay.body.tickets).toEqual(paid.body.tickets);
    const { code } = paid.body.tickets[0];
    for (const actor of [other, customer]) {
      await event.report('', actor).expect(403);
      await event.scan(code, actor).expect(403);
    }
    await another.scan(code).expect(200, { result: 'wrong_event' });
    await event.scan(randomUUID()).expect(200, { result: 'invalid' });
    await event.scan('bad code').expect(200, { result: 'invalid' });
    const scans = await Promise.all([event.scan(code).expect(200), event.scan(code, admin).expect(200)]);
    expect(scans.map((s) => s.body.result).sort((a: string, b: string) => a.localeCompare(b))).toEqual([
      'accepted',
      'already_used',
    ]);
    const [audit] = await db.query(
      'SELECT used_at, role FROM tickets JOIN users ON used_by=users.id WHERE code=$1',
      [code],
    );
    expect(audit.role).toBe(scans[0].body.result === 'accepted' ? 'ORGANIZER' : 'ADMIN');
    for (const scan of scans) expect(scan.body.used_at).toBe(audit.used_at.toISOString());
    const { body } = await event.report('?status=confirmed', admin).expect(200);
    expect(body.ticketTypes[0]).toMatchObject({ used_count: 1, sold_count: 1, held_count: 0, available: 1 });
    expect(body.orders).toEqual([
      {
        id: order.id,
        quantity: 1,
        total_amount: '100.00',
        currency: 'VND',
        status: 'confirmed',
        created_at: order.created_at,
      },
    ]);
    expect((await event.report('?status=held')).body.orders).toEqual([]);
    await event.report('?status=invalid').expect(400);
    await event.report('?page=0').expect(400);
    const detail = await api
      .get('/api/bookings/' + order.id)
      .set('Authorization', customer)
      .expect(200);
    expect(detail.body.tickets[0]).toMatchObject({ status: 'used', ticket_type_name: 'Standard' });
  });

  it('rejects unconfirmed and void tickets without updating attendance', async () => {
    const event = await show(1);
    const { body } = await event.reserve();
    const code = randomUUID();
    await db.query(
      'INSERT INTO tickets (booking_item_id,sequence_no,code) SELECT id,1,$2 FROM booking_items WHERE booking_id=$1',
      [body.id, code],
    );
    await event.scan(code).expect(200, { result: 'unconfirmed' });
    await db.query("UPDATE tickets SET status='void' WHERE code=$1", [code]);
    await event.scan(code).expect(200, { result: 'invalid' });
    expect((await event.report()).body.ticketTypes[0].used_count).toBe(0);
  });

  it('replays a simultaneous last-seat request and never oversells', async () => {
    const event = await show(1);
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 5 }, () => event.reserve(key).expect(201)));
    expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
    await event.reserve().expect(409);
    expect((await event.report()).body.ticketTypes[0]).toMatchObject({ held_count: 1, available: 0 });
  });

  it('keeps class counts consistent across a failed reservation and partial admission', async () => {
    const event = await show(2, true);
    const [standard, balcony] = (await event.report()).body.ticketTypes;
    const reserve = (quantity: number) =>
      api
        .post('/api/bookings')
        .set('Authorization', customer)
        .send({
          eventId: event.id,
          idempotencyKey: randomUUID(),
          items: [
            { ticketTypeId: balcony.id, quantity },
            { ticketTypeId: standard.id, quantity: 2 },
          ],
        });
    await reserve(2).expect(409);
    const { body: order } = await reserve(1).expect(201);
    expect(order.total_amount).toBe('400.00');
    const { body: paid } = await pay(order.id).expect(201);
    expect(paid.tickets.map((t: { ticket_type_name: string }) => t.ticket_type_name)).toEqual([
      'Balcony',
      'Standard',
      'Standard',
    ]);
    await event.scan(paid.tickets[1].code).expect(200);
    const { body: report } = await event.report();
    expect(report.orders).toHaveLength(1);
    expect(report.orders[0].quantity).toBe(3);
    expect(report.ticketTypes).toMatchObject([
      { available: 0, held_count: 0, sold_count: 2, used_count: 1 },
      { available: 0, held_count: 0, sold_count: 1, used_count: 0 },
    ]);
  });

  it('paginates orders and releases overdue holds once across workers, restart and late payment', async () => {
    const event = await show(23);
    const orders = await Promise.all(Array.from({ length: 23 }, () => event.reserve().expect(201)));
    const first = (await event.report()).body;
    const last = (await event.report('?page=2')).body;
    expect(first.hasNext).toBe(true);
    expect(last.hasNext).toBe(false);
    expect(new Set([...first.orders, ...last.orders].map((o) => o.id)).size).toBe(23);
    const markDue = (id: string) =>
      db.query("UPDATE bookings SET expires_at=now()-interval '1 minute' WHERE id=$1", [id]);
    await markDue(orders[0].body.id);
    await pay(orders[0].body.id).expect(409);
    expect((await event.report()).body.ticketTypes[0].available).toBe(1);
    await markDue(orders[1].body.id);
    const worker = new BookingsService(db);
    try {
      await worker.onModuleInit();
    } finally {
      worker.onModuleDestroy();
    }
    expect((await event.report()).body.ticketTypes[0].available).toBe(2);
    await db.query("UPDATE bookings SET expires_at=now()-interval '1 minute' WHERE event_id=$1", [event.id]);
    const service = app.get(BookingsService);
    await Promise.all([service.expire(), service.expire(), pay(orders[2].body.id).expect(409)]);
    await service.expire();
    expect((await event.report()).body.ticketTypes[0]).toMatchObject({
      held_count: 0,
      sold_count: 0,
      available: 23,
    });
    expect((await event.report('?status=held')).body.orders).toEqual([]);
  });
});
