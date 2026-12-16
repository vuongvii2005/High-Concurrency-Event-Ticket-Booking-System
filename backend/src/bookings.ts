import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { AuthGuard, uuid } from './auth.js';
import type { Actor, AuthRequest } from './auth.js';

type ItemInput = { ticketTypeId: string; quantity: number };

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setTimeout>;
  private stopped = false;
  constructor(private readonly db: DataSource) {}
  async onModuleInit() {
    await this.sweep();
  }
  onModuleDestroy() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
  private async sweep() {
    let delay = 30_000;
    try {
      if (await this.expire() === 100) delay = 0;
    } catch {
      console.error('Booking expiry failed. Retrying in 30 seconds.');
    }
    if (!this.stopped) this.timer = setTimeout(() => void this.sweep(), delay);
  }

  async list(actor: Actor) {
    return this.db.query(`SELECT b.id,b.event_id,b.status,b.total_amount,b.currency,b.expires_at,b.created_at,e.title,
      e.status AS event_status,
      (SELECT message FROM event_updates WHERE event_id=b.event_id ORDER BY created_at DESC,id DESC LIMIT 1) AS notice
      FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.buyer_id=$1 ORDER BY b.created_at DESC LIMIT 100`, [actor.id]);
  }
  async wallet(actor: Actor, view = 'active', page = '1') {
    if (actor.role !== 'CUSTOMER') throw new ForbiddenException();
    if (view !== 'active' && view !== 'history') throw new BadRequestException('Invalid wallet view');
    if (typeof page !== 'string' || !/^[1-9]\d{0,6}$/.test(page)) throw new BadRequestException('Invalid page');
    const size = 20;
    // Classify before paginating. An overdue hold may still be waiting for the expiry worker.
    const rows = await this.db.query(
      `WITH wallet AS (
         SELECT b.id,b.event_id,b.total_amount,b.created_at,b.expires_at,
           CASE WHEN b.status='held' AND b.expires_at<=now() THEN 'expired' ELSE b.status END AS status,
           e.title,e.venue_name,e.starts_at,e.ends_at,e.status AS event_status,
           (b.status='held' AND b.expires_at>now() OR
            b.status='confirmed' AND e.status='published' AND e.ends_at>now() AND EXISTS (
              SELECT 1 FROM booking_items i JOIN tickets t ON t.booking_item_id=i.id
              WHERE i.booking_id=b.id AND t.status='valid'
            )) AS active
         FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.buyer_id=$1
       )
       SELECT w.*,now() AS server_time,
         (SELECT sum(quantity)::int FROM booking_items WHERE booking_id=w.id) AS quantity,
         (SELECT count(*)::int FROM booking_items i JOIN tickets t ON t.booking_item_id=i.id
          WHERE i.booking_id=w.id AND t.status='used') AS checked_in,
         (SELECT message FROM event_updates WHERE event_id=w.event_id ORDER BY created_at DESC,id DESC LIMIT 1) AS notice
       FROM wallet w WHERE active=$2
       ORDER BY CASE WHEN active AND status='held' THEN expires_at END ASC NULLS LAST,
         CASE WHEN active THEN starts_at END ASC,created_at DESC,id DESC
       LIMIT $3 OFFSET $4`,
      [actor.id, view === 'active', size + 1, (Number(page) - 1) * size],
    );
    return { bookings: rows.slice(0, size), hasNext: rows.length > size };
  }

  async get(actor: Actor, id: string) {
    if (!uuid.test(id)) throw new BadRequestException('Invalid booking ID');
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const rows = await manager.query(`SELECT b.id,b.event_id,b.buyer_id,b.status,b.total_amount,b.currency,b.expires_at,b.created_at,
        e.title,e.venue_name,e.starts_at,e.ends_at,e.status AS event_status,clock_timestamp() AS server_time,
        (SELECT message FROM event_updates WHERE event_id=b.event_id ORDER BY created_at DESC,id DESC LIMIT 1) AS notice,
        EXISTS (SELECT 1 FROM payments WHERE booking_id=b.id AND status='refunded' AND provider='simulated') AS refunded
        FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=$1`, [id]);
      const booking = rows[0];
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.buyer_id !== actor.id && actor.role !== 'ADMIN') throw new ForbiddenException();
      const items = await manager.query('SELECT ticket_type_id,ticket_type_name,quantity,unit_price FROM booking_items WHERE booking_id=$1', [id]);
      const tickets = booking.status === 'confirmed' ? await manager.query(
        `SELECT t.id,t.code,t.status,t.used_at,i.ticket_type_name FROM tickets t
         JOIN booking_items i ON i.id=t.booking_item_id WHERE i.booking_id=$1 ORDER BY i.ticket_type_name,t.sequence_no`, [id],
      ) : [];
      return { ...booking, items, tickets };
    });
  }
  async reserve(actor: Actor, input: unknown) {
    if (actor.role !== 'CUSTOMER') throw new ForbiddenException('Customer account required');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid body');
    const body = input as Record<string, unknown>;
    const eventId = body.eventId;
    const key = body.idempotencyKey;
    if (typeof eventId !== 'string' || !uuid.test(eventId) || typeof key !== 'string' || !uuid.test(key)) throw new BadRequestException('Invalid event or idempotency key');
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 10) throw new BadRequestException('Choose 1–10 ticket classes');
    const items: ItemInput[] = body.items.map((entry: unknown) => {
      if (!entry || typeof entry !== 'object') throw new BadRequestException('Invalid item');
      const value = entry as Record<string, unknown>;
      if (typeof value.ticketTypeId !== 'string' || !uuid.test(value.ticketTypeId) || !Number.isInteger(value.quantity) || (value.quantity as number) < 1 || (value.quantity as number) > 10) throw new BadRequestException('Invalid ticket class or quantity');
      return { ticketTypeId: value.ticketTypeId.toLowerCase(), quantity: value.quantity as number };
    }).sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
    if (new Set(items.map((item) => item.ticketTypeId)).size !== items.length) throw new BadRequestException('Duplicate ticket class');
    const hash = createHash('sha256').update(JSON.stringify({ eventId, items })).digest('hex');
    const existing = async () => {
      const rows = await this.db.query('SELECT id,request_hash FROM bookings WHERE buyer_id=$1 AND idempotency_key=$2', [actor.id, key]);
      if (!rows[0]) return null;
      if (rows[0].request_hash !== hash) throw new ConflictException('Idempotency key was used for another request');
      return this.get(actor, rows[0].id);
    };
    const previous = await existing();
    if (previous) return previous;
    const holdMinutes = Number(process.env.BOOKING_HOLD_MINUTES ?? 10);
    if (!Number.isInteger(holdMinutes) || holdMinutes < 1 || holdMinutes > 60) throw new Error('BOOKING_HOLD_MINUTES must be between 1 and 60');
    try {
      const id = await this.db.transaction(async (manager) => {
        const events = await manager.query("SELECT currency,sales_paused FROM events WHERE id=$1 AND status='published' AND starts_at>now() FOR SHARE", [eventId]);
        if (!events[0]) throw new NotFoundException('Event is unavailable');
        if (events[0].sales_paused) throw new ConflictException('Sự kiện đang tạm dừng bán vé.');
        let total = 0n;
        const snapshots: Array<ItemInput & { name: string; price: string }> = [];
        for (const item of items) {
          const rows = await manager.query(
            `UPDATE ticket_types SET held_count=held_count+$3,updated_at=now()
             WHERE id=$1 AND event_id=$2 AND sale_starts_at<=now() AND sale_ends_at>now()
               AND capacity-held_count-sold_count >= $3 RETURNING name,price`,
            [item.ticketTypeId, eventId, item.quantity],
          );
          const ticket = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
          if (!ticket) throw new ConflictException('Ticket class unavailable or sold out');
          total += BigInt(ticket.price.split('.')[0]) * BigInt(item.quantity);
          snapshots.push({ ...item, name: ticket.name, price: ticket.price });
        }
        if (total > 9_999_999_999n) throw new BadRequestException('Booking amount too large');
        const bookingRows = await manager.query(
          `INSERT INTO bookings(event_id,buyer_id,idempotency_key,request_hash,expires_at,total_amount,currency)
           VALUES ($1,$2,$3,$4,now()+($5::text || ' minutes')::interval,$6,$7) RETURNING id`,
          [eventId, actor.id, key, hash, holdMinutes, total.toString(), events[0].currency],
        );
        const bookingId = bookingRows[0].id;
        for (const item of snapshots) {
          await manager.query('INSERT INTO booking_items(booking_id,event_id,ticket_type_id,quantity,unit_price,ticket_type_name) VALUES ($1,$2,$3,$4,$5,$6)', [bookingId, eventId, item.ticketTypeId, item.quantity, item.price, item.name]);
        }
        return bookingId as string;
      });
      return this.get(actor, id);
    } catch (error) {
      // Another request with this key may have acquired the final seat while we waited.
      if (error instanceof ConflictException || (error as { code?: string }).code === '23505') {
        const previous = await existing();
        if (previous) return previous;
      }
      throw error;
    }
  }
  async cancel(actor: Actor, id: string) {
    if (actor.role !== 'CUSTOMER') throw new ForbiddenException();
    if (!uuid.test(id)) throw new BadRequestException('Invalid booking ID');
    await this.db.transaction(async (manager) => {
      const [order] = await manager.query('SELECT status FROM bookings WHERE id=$1 AND buyer_id=$2 FOR UPDATE', [id, actor.id]);
      if (!order) throw new NotFoundException('Booking not found');
      if (order.status === 'cancelled' || order.status === 'expired') return;
      if (order.status !== 'held') throw new ConflictException('Đơn đã xác nhận, không thể hủy giữ chỗ.');
      await this.release(manager, [id], 'cancelled');
    });
    return this.get(actor, id);
  }

  async pay(actor: Actor, id: string) {
    if (actor.role !== 'CUSTOMER') throw new ForbiddenException();
    if (!uuid.test(id)) throw new BadRequestException('Invalid booking ID');
    const confirmed = await this.db.transaction(async (manager) => {
      const rows = await manager.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id]);
      const booking = rows[0];
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.buyer_id !== actor.id) throw new ForbiddenException();
      if (booking.status === 'confirmed') return true;
      if (booking.status !== 'held') return false;
      const [clock] = await manager.query('SELECT clock_timestamp() >= expires_at AS expired FROM bookings WHERE id=$1', [id]);
      if (clock.expired) {
        await this.release(manager, [id]);
        return false;
      }
      const items = await manager.query('SELECT * FROM booking_items WHERE booking_id=$1 ORDER BY ticket_type_id', [id]);
      for (const item of items) {
        await manager.query('UPDATE ticket_types SET held_count=held_count-$2,sold_count=sold_count+$2,updated_at=now() WHERE id=$1', [item.ticket_type_id, item.quantity]);
      }
      await manager.query("INSERT INTO payments(booking_id,provider,provider_reference,amount,status,paid_at) VALUES ($1,'simulated',$2,$3,'succeeded',now())", [id, `sim-${id}`, booking.total_amount]);
      for (const item of items) for (let sequence = 1; sequence <= item.quantity; sequence++) {
        await manager.query('INSERT INTO tickets(booking_item_id,sequence_no,code) VALUES ($1,$2,$3)', [item.id, sequence, randomUUID()]);
      }
      await manager.query("UPDATE bookings SET status='confirmed',confirmed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=$1", [id]);
      return true;
    });
    if (!confirmed) throw new ConflictException('Booking expired or cancelled');
    return this.get(actor, id);
  }
  async expire() {
    return this.db.transaction(async (manager) => {
      const due: { id: string }[] = await manager.query("SELECT id FROM bookings WHERE status='held' AND expires_at<=now() ORDER BY expires_at FOR UPDATE SKIP LOCKED LIMIT 100");
      if (due.length) await this.release(manager, due.map((booking) => booking.id));
      return due.length;
    });
  }

  // Callers hold the booking locks. Lock inventory in the same order as reserve and pay across the entire batch.
  private async release(manager: EntityManager, ids: string[], reason: 'expired' | 'cancelled' = 'expired') {
    const items = await manager.query(
      `SELECT ticket_type_id, sum(quantity) AS quantity FROM booking_items
       WHERE booking_id = ANY($1::uuid[]) GROUP BY ticket_type_id ORDER BY ticket_type_id`, [ids],
    );
    for (const item of items) {
      await manager.query('UPDATE ticket_types SET held_count=held_count-$2,updated_at=now() WHERE id=$1', [item.ticket_type_id, item.quantity]);
    }
    await manager.query(
      `UPDATE bookings SET status=CASE WHEN expires_at<=clock_timestamp() THEN 'expired' ELSE $2 END,
       updated_at=clock_timestamp() WHERE id=ANY($1::uuid[])`, [ids, reason],
    );
  }
}

@Controller('api/bookings') @UseGuards(AuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}
  @Get() list(@Req() request: AuthRequest) { return this.bookings.list(request.actor); }
  @Get('wallet') @Header('Cache-Control', 'private, no-store')
  wallet(@Req() request: AuthRequest, @Query('view') view?: string, @Query('page') page?: string) {
    return this.bookings.wallet(request.actor, view, page);
  }
  @Get(':id') @Header('Cache-Control', 'private, no-store') get(@Req() request: AuthRequest, @Param('id') id: string) { return this.bookings.get(request.actor, id); }
  @Post() reserve(@Req() request: AuthRequest, @Body() body: unknown) { return this.bookings.reserve(request.actor, body); }
  @Post(':id/cancel') cancel(@Req() request: AuthRequest, @Param('id') id: string) { return this.bookings.cancel(request.actor, id); }
  @Post(':id/pay-simulated') pay(@Req() request: AuthRequest, @Param('id') id: string) { return this.bookings.pay(request.actor, id); }
}
