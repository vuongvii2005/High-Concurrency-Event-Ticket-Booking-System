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

  const cancel = (id: string, actor = customer) =>
    api.post('/api/bookings/' + id + '/cancel').set('Authorization', actor);

  it('keeps usable tickets ahead of old orders without exposing admission codes', async () => {
    const event = await show(4);
    const requestWallet = (query = '', actor = customer) =>
      api.get('/api/bookings/wallet' + query).set('Authorization', actor);
    await requestWallet('', owner).expect(403);
    await requestWallet('?view=other').expect(400);
    await requestWallet('?page=0').expect(400);
    const [tier] = (await event.report()).body.ticketTypes;
    const { body: order } = await api.post('/api/bookings').set('Authorization', customer)
      .send({ eventId: event.id, idempotencyKey: randomUUID(), items: [{ ticketTypeId: tier.id, quantity: 2 }] })
      .expect(201);
    const { body: paid } = await pay(order.id).expect(201);
    const { body: hold } = await event.reserve().expect(201);
    const [buyer] = await db.query('SELECT buyer_id FROM bookings WHERE id=$1', [order.id]);
    await db.query(
      `INSERT INTO bookings (event_id,buyer_id,idempotency_key,request_hash,status,expires_at,total_amount)
       SELECT $1,$2,gen_random_uuid(),repeat('a',64),'expired',now(),100 FROM generate_series(1,101)`,
      [event.id, buyer.buyer_id],
    );
    const current = await requestWallet().expect('Cache-Control', 'private, no-store').expect(200);
    expect(current.body.bookings[0].id).toBe(hold.id);
    expect(current.body.bookings).toContainEqual(expect.objectContaining({ id: order.id, checked_in: 0, quantity: 2 }));
    expect(current.text).not.toContain(paid.tickets[0].code);
    expect((await requestWallet('', await account('CUSTOMER'))).body.bookings).toEqual([]);
    await db.query("UPDATE bookings SET expires_at=now()-interval '1 second' WHERE id=$1", [hold.id]);
    await event.scan(paid.tickets[0].code).expect(200);
    const partial = await requestWallet();
    expect(partial.body.bookings).toContainEqual(expect.objectContaining({ id: order.id, checked_in: 1 }));
    expect(partial.body.bookings.map((b: { id: string }) => b.id)).not.toContain(hold.id);
    await event.scan(paid.tickets[1].code).expect(200);
    expect((await requestWallet()).body.bookings.map((b: { id: string }) => b.id)).not.toContain(order.id);
    const first = (await requestWallet('?view=history')).body;
    const second = (await requestWallet('?view=history&page=2')).body;
    expect(first.hasNext).toBe(true);
    expect(new Set([...first.bookings, ...second.bookings].map(b => b.id)).size).toBe(40);
    const last = (await requestWallet('?view=history&page=6')).body;
    expect(last.bookings).toContainEqual(expect.objectContaining({ id: hold.id, status: 'expired' }));
    expect(last.bookings).toContainEqual(expect.objectContaining({ id: order.id, checked_in: 2 }));
  });

  it('saves a complete event in one transaction and safely resumes drafts', async () => {
    const time = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    const event = { title: randomUUID(), venueName: 'Nhà hát', startsAt: time(2), endsAt: time(4) };
    const tier = { name: 'Sàn', price: 0, capacity: 20, saleStartsAt: time(-1), saleEndsAt: time(2) };
    const save = (body: object, path = '', actor = owner) =>
      api.post('/api/events' + path).set('Authorization', actor).send(body);
    await save({ ...event, ticketTypes: [tier, tier], publish: true }).expect(409);
    await save({ ...event, publish: true }).expect(400);
    await save({ ...event, publish: 'false' }).expect(400);
    await save({ ...event, ticketTypes: [tier], publish: true }, '', customer).expect(403);
    expect(await db.query('SELECT id FROM events WHERE title=$1', [event.title])).toEqual([]);

    const balcony = { ...tier, name: 'Ban công', price: 50000 };
    const { body } = await save({ ...event, ticketTypes: [tier, balcony], publish: true }).expect(201);
    expect(body.status).toBe('published');
    const details = await api.get('/api/events/' + body.id).expect(200);
    expect(details.body.ticketTypes).toHaveLength(2);
    await save({ ...event, ticketTypes: [tier] }, '/' + body.id + '/draft').expect(400);

    const draft = await save({ ...event, ticketTypes: [tier] }).expect(201);
    const path = '/' + draft.body.id + '/draft';
    const read = (actor = owner) => api.get('/api/events' + path).set('Authorization', actor);
    await read(other).expect(403);
    await read(customer).expect(403);
    const initial = (await read().expect(200)).body;
    const change = { ...event, version: initial.version, title: 'Đổi lịch', startsAt: time(3) };
    const revised = { ...tier, id: initial.ticketTypes[0].id, capacity: 50, price: 60000 };
    await save(change, path, other).expect(403);
    await save(change, path).expect(400);
    await save({ ...change, ticketTypes: [revised, revised] }, path).expect(400);
    await save({ ...change, ticketTypes: [{ ...revised, id: details.body.ticketTypes[0].id }] }, path).expect(400);
    await save({ ...change, ticketTypes: [revised, tier], publish: true }, path).expect(409);
    expect((await read()).body).toEqual(initial);

    const edit = { ...change, ticketTypes: [revised, balcony] };
    const results = await Promise.all([save(edit, path), save(edit, path, admin)]);
    expect(results.map(result => result.status).sort((a, b) => a - b)).toEqual([201, 409]);
    const current = (await read()).body;
    expect(current.title).toBe(change.title);
    expect(current.ticketTypes).toHaveLength(2);
    expect(current.ticketTypes).toContainEqual(expect.objectContaining({ id: revised.id, capacity: 50 }));
    const publish = { ...edit, version: current.version, publish: true,
      ticketTypes: [revised, { ...balcony, id: current.ticketTypes[0].id }] };
    await save(publish, path).expect(201);
    await save(publish, path).expect(400);
    await read().expect(400);
  });

  it('searches Vietnamese titles and venues literally and pages tied start times', async () => {
    const events = await Promise.all([show(1), show(1), show(1)]);
    const ids = events.map((event) => event.id).sort((a: string, b: string) => a.localeCompare(b));
    const tag = randomUUID().slice(0, 8);
    const starts = new Date(Date.now() + 36 * 3600000);
    await db.query(
      `UPDATE events SET title=$1, venue_name=$2, starts_at=$3, ends_at=$3::timestamptz + interval '1 hour'
                    WHERE id=ANY($4::uuid[])`,
      ['Đêm nhạc ' + tag, 'Hội trường Đà Nẵng 50%_' + tag, starts, ids],
    );
    const list = (query: Record<string, string | number | undefined>) => api.get('/api/events').query(query);
    const query = { q: 'DEM NHAC ' + tag, limit: 2, from: starts.toISOString(), available: 'true' };
    const first = (await list(query).expect(200)).body;
    expect(first.map((e: { id: string }) => e.id)).toEqual(ids.slice(0, 2));
    expect(first[0]).toMatchObject({ sale_state: 'on_sale', price_from: '100.00' });
    const last = (await list({ ...query, after: first[1].id }).expect(200)).body;
    expect(last).toHaveLength(1);
    expect(last[0].id).toBe(ids[2]);
    expect((await list({ q: 'da nang 50%_' + tag })).body).toHaveLength(3);
    expect((await list({ q: '50%__' + tag })).body).toEqual([]);
    expect((await list({ q: tag, until: starts.toISOString() })).body).toEqual([]);
    await events[0].reserve().expect(201);
    expect((await list({ q: tag, available: 'true' })).body).toHaveLength(2);
    for (const bad of [{ limit: 101 }, { limit: 0 }, { after: 'bad' }, { from: 'bad' }, { available: '1' }]) {
      await list(bad).expect(400);
    }
  });

  it('pauses new sales without losing existing holds, then resumes', async () => {
    const event = await show(2);
    const sales = (paused: boolean, actor = owner) =>
      api
        .post('/api/events/' + event.id + '/sales')
        .set('Authorization', actor)
        .send({ paused });
    await sales(true, other).expect(403);
    await sales(true, customer).expect(403);
    const key = randomUUID();
    const { body } = await event.reserve(key).expect(201);
    await sales(true).expect(200, { sales_paused: true });
    expect((await event.report()).body.sales_paused).toBe(true);
    expect((await event.reserve(key).expect(201)).body.id).toBe(body.id);
    await event.reserve().expect(409);
    await pay(body.id).expect(201);
    await sales(false, admin).expect(200);
    await event.reserve().expect(201);
    expect((await event.report()).body.ticketTypes[0]).toMatchObject({
      sold_count: 1,
      held_count: 1,
      available: 0,
    });
  });

  it('only lets the buyer release an unpaid booking, exactly once', async () => {
    const event = await show(1);
    const { body } = await event.reserve().expect(201);
    await cancel(body.id, owner).expect(403);
    await cancel(body.id, await account('CUSTOMER')).expect(404);
    const both = await Promise.all([cancel(body.id).expect(201), cancel(body.id).expect(201)]);
    expect(both.every((r) => r.body.status === 'cancelled')).toBe(true);
    await pay(body.id).expect(409);
    expect((await event.report()).body.ticketTypes[0].available).toBe(1);
    const next = (await event.reserve().expect(201)).body;
    const [paid, cancelled] = await Promise.all([pay(next.id), cancel(next.id)]);
    expect([paid.status, cancelled.status].sort((a, b) => a - b)).toEqual([201, 409]);
    const sold = paid.status === 201 ? 1 : 0;
    expect((await event.report()).body.ticketTypes[0]).toMatchObject({
      held_count: 0,
      sold_count: sold,
      available: 1 - sold,
    });
  });

  it('exports the full filtered report without personal data or admission codes', async () => {
    const event = await show(22);
    const orders = await Promise.all(Array.from({ length: 22 }, () => event.reserve().expect(201)));
    const paid = (await pay(orders[0].body.id)).body;
    await event.scan(paid.tickets[0].code).expect(200);
    const csv = (actor: string, filter = '') =>
      api.get('/api/events/' + event.id + '/orders.csv' + filter).set('Authorization', actor);
    await csv(customer).expect(403);
    await csv(other).expect(403);
    await csv(owner, '?status=wrong').expect(400);
    await db.query(
      `WITH historical AS (
        INSERT INTO bookings (event_id,buyer_id,idempotency_key,request_hash,status,expires_at,total_amount)
        SELECT $1,$2,gen_random_uuid(),repeat('a',64),'expired',now(),100 FROM generate_series(1,1001)
        RETURNING id,event_id
       )
       INSERT INTO booking_items (booking_id,event_id,ticket_type_id,quantity,unit_price,ticket_type_name)
       SELECT h.id,h.event_id,t.id,1,t.price,t.name FROM historical h JOIN ticket_types t ON t.event_id=h.event_id`,
      [event.id, paid.buyer_id],
    );
    const all = await csv(admin)
      .expect(200)
      .expect('Content-Type', /text\/csv/);
    const lines = all.text.trim().split('\r\n');
    expect(lines).toHaveLength(1024);
    expect(new Set(lines.slice(1).map(line => line.split(',')[0])).size).toBe(1023);
    const confirmed = await csv(owner, '?status=confirmed').expect(200);
    expect(confirmed.text.trim().split('\r\n')).toEqual([
      'order_id,created_at_utc,status,quantity,checked_in,total_amount,currency',
      [paid.id, paid.created_at, 'confirmed', 1, 1, '100.00', 'VND'].join(','),
    ]);
  });

  const callOff = (id: string, actor = owner, confirmTitle = 'Show') =>
    api
      .post('/api/events/' + id + '/cancel')
      .set('Authorization', actor)
      .send({ confirmTitle, reason: 'Nhà hát tạm đóng cửa.' });
  const detail = (id: string) =>
    api
      .get('/api/bookings/' + id)
      .set('Authorization', customer)
      .expect(200);

  it('publishes a single attributed notice on retry and only edits public copy', async () => {
    const event = await show(2);
    const order = (await event.reserve()).body;
    const message = 'Vào cửa ở cổng B';
    const publish = (actor: string) =>
      api
        .post('/api/events/' + event.id + '/updates')
        .set('Authorization', actor)
        .send({ message, description: 'Chương trình mới', title: 'Ignore', status: 'draft' });
    await publish(other).expect(403);
    await publish(customer).expect(403);
    await Promise.all([publish(owner).expect(201), publish(owner).expect(201)]);
    const info = (await api.get('/api/events/' + event.id).expect(200)).body;
    expect(info).toMatchObject({ title: 'Show', description: 'Chương trình mới' });
    expect(info.updates).toHaveLength(1);
    expect(info.updates[0]).not.toHaveProperty('author_id');
    expect((await detail(order.id)).body.notice).toBe(message);
    const [permissions] = await db.query(
      "SELECT has_table_privilege(current_user,'event_updates','UPDATE,DELETE') AS mutable",
    );
    expect(permissions.mutable).toBe(false);
  });

  it('cancels a future event once and voids tickets, preserving simulated refund history', async () => {
    const event = await show(3);
    const held = (await event.reserve()).body;
    const paid = (await pay((await event.reserve()).body.id)).body;
    await callOff(event.id, customer).expect(403);
    await callOff(event.id, other).expect(403);
    await callOff(event.id, owner, 'wrong title').expect(400);
    await Promise.all([callOff(event.id).expect(200), callOff(event.id, admin).expect(200)]);
    await api.get('/api/events/' + event.id).expect(404);
    await event.reserve().expect(404);
    await pay(held.id).expect(409);
    await event.scan(paid.tickets[0].code).expect(200, { result: 'invalid' });
    expect((await detail(held.id)).body).toMatchObject({ status: 'cancelled', refunded: false, tickets: [] });
    expect((await detail(paid.id)).body).toMatchObject({
      status: 'cancelled',
      event_status: 'cancelled',
      refunded: true,
      notice: 'Nhà hát tạm đóng cửa.',
      tickets: [],
    });
    const report = (await event.report()).body;
    expect(report.updates).toHaveLength(1);
    expect(report.ticketTypes[0]).toMatchObject({ held_count: 0, sold_count: 0, used_count: 0 });
    expect(report.orders).toHaveLength(2);
    const [ticket] = await db.query('SELECT status FROM tickets WHERE code=$1', [paid.tickets[0].code]);
    expect(ticket.status).toBe('void');
  });

  it('serializes admission and event cancellation with no admitted void ticket', async () => {
    const event = await show(2);
    const paid = (await pay((await event.reserve()).body.id)).body;
    const [scan, stopped] = await Promise.all([event.scan(paid.tickets[0].code), callOff(event.id)]);
    const admitted = scan.body.result === 'accepted';
    expect(scan.body.result).toBe(admitted ? 'accepted' : 'invalid');
    expect(stopped.status).toBe(admitted ? 409 : 200);
    expect((await detail(paid.id)).body.refunded).toBe(!admitted);
    expect((await event.report()).body.ticketTypes[0].used_count).toBe(admitted ? 1 : 0);
  });

  it('settles any concurrent simulated payment before closing the event', async () => {
    const event = await show(10);
    const orders = await Promise.all(Array.from({ length: 10 }, () => event.reserve().expect(201)));
    const payments = orders.map((order) => pay(order.body.id).then((r) => r.status));
    const stopped = callOff(event.id).expect(200);
    await Promise.all([...payments, stopped]);
    expect((await event.report()).body.ticketTypes[0]).toMatchObject({ held_count: 0, sold_count: 0 });
    const [summary] = await db.query(
      `SELECT count(*) FILTER (WHERE b.status <> 'cancelled') AS active,
              count(*) FILTER (WHERE p.status <> 'refunded') AS unreconciled,
              count(*) FILTER (WHERE t.status <> 'void') AS usable
       FROM bookings b LEFT JOIN payments p ON p.booking_id=b.id
       JOIN booking_items i ON i.booking_id=b.id LEFT JOIN tickets t ON t.booking_item_id=i.id
       WHERE b.event_id=$1`,
      [event.id],
    );
    expect(summary).toEqual({ active: '0', unreconciled: '0', usable: '0' });
    expect((await Promise.all(payments)).every((code) => code === 201 || code === 409)).toBe(true);
  });

  it('rejects cancellation after the start time even before the first scan', async () => {
    const event = await show(1);
    await db.query("UPDATE events SET starts_at=now()-interval '1 minute' WHERE id=$1", [event.id]);
    await callOff(event.id).expect(409);
    expect((await event.report()).body.status).toBe('published');
  });

  it('refuses to cancel after admission or when a payment requires reconciliation', async () => {
    const event = await show(1);
    const paid = (await pay((await event.reserve()).body.id)).body;
    await db.query("UPDATE payments SET provider='fixture' WHERE booking_id=$1", [paid.id]);
    await callOff(event.id).expect(409);
    expect((await detail(paid.id)).body.status).toBe('confirmed');
    await db.query("UPDATE payments SET provider='simulated' WHERE booking_id=$1", [paid.id]);
    await event.scan(paid.tickets[0].code).expect(200);
    await callOff(event.id).expect(409);
    expect((await detail(paid.id)).body.tickets[0].status).toBe('used');
  });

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
        checked_in: 1,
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
