import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit, Param, Post, Req, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import { AuthGuard } from './auth.js';
import type { Actor, AuthRequest } from './auth.js';

type ItemInput = { ticketTypeId: string; quantity: number };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class BookingsService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  constructor(private readonly db: DataSource) {}
  onModuleInit() {
    this.timer = setInterval(() => void this.expire().catch((error: unknown) => console.error('Booking expiry failed', error)), 30_000);
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  async list(actor: Actor) {
    return this.db.query('SELECT id,event_id,status,total_amount,currency,expires_at,created_at FROM bookings WHERE buyer_id=$1 ORDER BY created_at DESC LIMIT 100', [actor.id]);
  }
  async get(actor: Actor, id: string) {
    if (!uuid.test(id)) throw new BadRequestException('Invalid booking ID');
    const rows = await this.db.query('SELECT id,event_id,buyer_id,status,total_amount,currency,expires_at,created_at FROM bookings WHERE id=$1', [id]);
    const booking = rows[0];
    if (!booking) throw new NotFoundException('Booking not found');
    if (booking.buyer_id !== actor.id && actor.role !== 'ADMIN') throw new ForbiddenException();
    const items = await this.db.query('SELECT ticket_type_id,ticket_type_name,quantity,unit_price FROM booking_items WHERE booking_id=$1', [id]);
    const tickets = await this.db.query('SELECT t.id,t.code,t.status FROM tickets t JOIN booking_items i ON i.id=t.booking_item_id WHERE i.booking_id=$1 ORDER BY t.id', [id]);
    return { ...booking, items, tickets };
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
      return { ticketTypeId: value.ticketTypeId, quantity: value.quantity as number };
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
        const events = await manager.query("SELECT currency FROM events WHERE id=$1 AND status='published' AND starts_at>now()", [eventId]);
        if (!events[0]) throw new NotFoundException('Event is unavailable');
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
      if ((error as { code?: string }).code === '23505') {
        const previous = await existing();
        if (previous) return previous;
      }
      throw error;
    }
  }
  async pay(actor: Actor, id: string) {
    if (!uuid.test(id)) throw new BadRequestException('Invalid booking ID');
    await this.db.transaction(async (manager) => {
      const rows = await manager.query('SELECT * FROM bookings WHERE id=$1 FOR UPDATE', [id]);
      const booking = rows[0];
      if (!booking) throw new NotFoundException('Booking not found');
      if (booking.buyer_id !== actor.id) throw new ForbiddenException();
      if (booking.status === 'confirmed') return;
      if (booking.status !== 'held' || new Date(booking.expires_at) <= new Date()) throw new ConflictException('Booking expired or cancelled');
      const items = await manager.query('SELECT * FROM booking_items WHERE booking_id=$1 ORDER BY ticket_type_id', [id]);
      for (const item of items) {
        await manager.query('UPDATE ticket_types SET held_count=held_count-$2,sold_count=sold_count+$2,updated_at=now() WHERE id=$1', [item.ticket_type_id, item.quantity]);
      }
      await manager.query("INSERT INTO payments(booking_id,provider,provider_reference,amount,status,paid_at) VALUES ($1,'simulated',$2,$3,'succeeded',now())", [id, `sim-${id}`, booking.total_amount]);
      for (const item of items) for (let sequence = 1; sequence <= item.quantity; sequence++) {
        await manager.query('INSERT INTO tickets(booking_item_id,sequence_no,code) VALUES ($1,$2,$3)', [item.id, sequence, randomUUID()]);
      }
      await manager.query("UPDATE bookings SET status='confirmed',confirmed_at=now(),updated_at=now() WHERE id=$1", [id]);
    });
    return this.get(actor, id);
  }
  async expire() {
    await this.db.transaction(async (manager) => {
      const due = await manager.query("SELECT id FROM bookings WHERE status='held' AND expires_at<=now() ORDER BY expires_at FOR UPDATE SKIP LOCKED LIMIT 100");
      for (const booking of due) {
        const items = await manager.query('SELECT ticket_type_id,quantity FROM booking_items WHERE booking_id=$1 ORDER BY ticket_type_id', [booking.id]);
        for (const item of items) await manager.query('UPDATE ticket_types SET held_count=held_count-$2,updated_at=now() WHERE id=$1', [item.ticket_type_id, item.quantity]);
        await manager.query("UPDATE bookings SET status='expired',updated_at=now() WHERE id=$1", [booking.id]);
      }
    });
  }
}

@Controller('api/bookings') @UseGuards(AuthGuard)
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}
  @Get() list(@Req() request: AuthRequest) { return this.bookings.list(request.actor); }
  @Get(':id') get(@Req() request: AuthRequest, @Param('id') id: string) { return this.bookings.get(request.actor, id); }
  @Post() reserve(@Req() request: AuthRequest, @Body() body: unknown) { return this.bookings.reserve(request.actor, body); }
  @Post(':id/pay-simulated') pay(@Req() request: AuthRequest, @Param('id') id: string) { return this.bookings.pay(request.actor, id); }
}
