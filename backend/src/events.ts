import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, Injectable, NotFoundException, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuthGuard, stringField, uuid } from './auth.js';
import type { Actor, AuthRequest } from './auth.js';
import { orderCsv, orderFilter, orderQuery } from './order-report.js';

function fields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid body');
  return value as Record<string, unknown>;
}
function date(value: unknown, name: string): Date {
  const parsed = new Date(stringField(value, name, 40));
  if (Number.isNaN(parsed.valueOf())) throw new BadRequestException(`Invalid ${name}`);
  return parsed;
}
function integer(value: unknown, name: string, max: number): number {
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > max) throw new BadRequestException(`Invalid ${name}`);
  return value as number;
}

@Injectable()
export class EventsService {
  constructor(private readonly db: DataSource) {}
  async list(query: Record<string, unknown>) {
    const { q, from, until, after, limit = '100', available } = query;
    if (typeof limit !== 'string' || !/^(?:[1-9]\d?|100)$/.test(limit)) throw new BadRequestException('Invalid limit');
    if (after !== undefined && (typeof after !== 'string' || !uuid.test(after))) throw new BadRequestException('Invalid event cursor');
    if (available !== undefined && available !== 'true' && available !== 'false') throw new BadRequestException('Invalid availability');
    const start = from === undefined ? null : date(from, 'from');
    const end = until === undefined ? null : date(until, 'until');
    if (start && end && start >= end) throw new BadRequestException('Invalid date range');
    const term = q === undefined || q === '' ? '' : stringField(q, 'q', 120);
    const search = term.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

    return this.db.query(
      `SELECT e.id,e.slug,e.title,e.venue_name,e.starts_at,e.ends_at,e.currency,e.sales_paused,
              s.price_from,
              CASE WHEN e.starts_at<=now() THEN 'started'
                   WHEN e.sales_paused THEN 'paused'
                   WHEN s.price_from IS NOT NULL THEN 'on_sale'
                   WHEN s.later THEN 'upcoming'
                   WHEN s.open THEN 'sold_out' ELSE 'closed' END AS sale_state
       FROM events e
       CROSS JOIN LATERAL (
         SELECT min(price) FILTER (WHERE sale_starts_at<=now() AND sale_ends_at>now()
                                   AND capacity>held_count+sold_count) AS price_from,
                bool_or(sale_starts_at>now()) AS later,
                bool_or(sale_starts_at<=now() AND sale_ends_at>now()) AS open
         FROM ticket_types WHERE event_id=e.id
       ) s
       WHERE e.status='published' AND e.ends_at>now()
         AND ($1::text='' OR strpos(lower(translate(regexp_replace(
           normalize(e.title || ' ' || e.venue_name, NFD),'[\u0300-\u036f]', '', 'g'),'đĐ','dd')), $1)>0)
         AND ($2::timestamptz IS NULL OR e.starts_at >= $2)
         AND ($3::timestamptz IS NULL OR e.starts_at < $3)
         AND ($4::uuid IS NULL OR (e.starts_at,e.id) > (SELECT starts_at,id FROM events WHERE id=$4 AND status='published'))
         AND (NOT $5::boolean OR (e.starts_at>now() AND NOT e.sales_paused AND s.price_from IS NOT NULL))
       ORDER BY e.starts_at,e.id LIMIT $6`,
      [search, start, end, after ?? null, available === 'true', Number(limit)],
    );
  }
  async get(id: string) {
    if (!uuid.test(id)) throw new BadRequestException('Invalid event ID');
    const rows = await this.db.query("SELECT id,slug,title,description,venue_name,starts_at,ends_at,currency,sales_paused,now() AS server_time FROM events WHERE id=$1 AND status='published'", [id]);
    if (!rows[0]) throw new NotFoundException('Event not found');
    const ticketTypes = await this.db.query('SELECT id,name,price,capacity-held_count-sold_count AS available,sale_starts_at,sale_ends_at FROM ticket_types WHERE event_id=$1 ORDER BY price', [id]);
    return { ...rows[0], ticketTypes, updates: await this.updates(this.db.manager, id) };
  }
  async mine(actor: Actor) {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    return this.db.query('SELECT id,title,status,starts_at,venue_name,sales_paused FROM events WHERE organizer_id=$1 OR $2=$3 ORDER BY created_at DESC', [actor.id, actor.role, 'ADMIN']);
  }

  async draft(actor: Actor, id: string) {
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const event = await this.owned(actor, id, manager);
      if (event.status !== 'draft') throw new BadRequestException('Event is not a draft');
      const ticketTypes = await manager.query(
        'SELECT id,name,price,capacity,sale_starts_at,sale_ends_at FROM ticket_types WHERE event_id=$1 ORDER BY price,name',
        [id],
      );
      return { ...event, ticketTypes };
    });
  }

  async saveDraft(actor: Actor, input: unknown, eventId?: string) {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    const body = fields(input);
    const tickets = body.ticketTypes === undefined ? [] : body.ticketTypes;
    if (!Array.isArray(tickets) || (body.publish !== undefined && typeof body.publish !== 'boolean')) {
      throw new BadRequestException('Invalid draft');
    }
    const title = stringField(body.title, 'title', 200);
    const venue = stringField(body.venueName, 'venueName', 200);
    const starts = date(body.startsAt, 'startsAt');
    const ends = date(body.endsAt, 'endsAt');
    if (starts <= new Date() || ends <= starts) throw new BadRequestException('Invalid event time');
    const description = typeof body.description === 'string' ? body.description.slice(0, 10000) : null;
    return this.db.transaction(async (manager) => {
      const remaining = new Set<string>();
      if (eventId) {
        const current = await this.owned(actor, eventId, manager, 'FOR UPDATE');
        if (current.status !== 'draft') throw new BadRequestException('Event is not a draft');
        if (current.version !== body.version) {
          throw new ConflictException('Bản nháp đã thay đổi. Mở lại sự kiện để xem phiên bản mới nhất.');
        }
        const saved = await manager.query('SELECT id FROM ticket_types WHERE event_id=$1', [eventId]);
        for (const ticket of saved) remaining.add(ticket.id);
      }
      const [event] = eventId
        ? await manager.query(
          `WITH edited AS (
             UPDATE events SET title=$2,description=$3,venue_name=$4,starts_at=$5,ends_at=$6,updated_at=clock_timestamp()
             WHERE id=$1 RETURNING *
           ) SELECT * FROM edited`,
          [eventId, title, description, venue, starts, ends],
        )
        : await manager.query(
          `INSERT INTO events(organizer_id,slug,title,description,venue_name,starts_at,ends_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
          [actor.id, 'event-' + randomUUID(), title, description, venue, starts, ends],
        );
      // Existing tiers must be supplied exactly once. Omitting one never deletes it.
      for (const ticket of tickets) {
        const { id } = fields(ticket);
        if (id !== undefined && (typeof id !== 'string' || !remaining.delete(id))) {
          throw new BadRequestException('Invalid ticket ID');
        }
        await this.saveType(manager, event.id, starts, ticket, id);
      }
      if (remaining.size) throw new BadRequestException('Bản nháp còn hạng vé chưa được gửi.');
      return body.publish ? this.publishDraft(manager, event.id) : event;
    });
  }

  async publish(actor: Actor, id: string) {
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, id, manager, 'FOR UPDATE');
      if (event.status !== 'draft') throw new BadRequestException('Event is not a draft');
      return this.publishDraft(manager, id);
    });
  }

  private async publishDraft(manager: EntityManager, id: string) {
    const [updated] = await manager.query(
      `WITH published AS (
         UPDATE events SET status='published',updated_at=now()
         WHERE id=$1 AND starts_at>now() AND EXISTS(
           SELECT 1 FROM ticket_types WHERE event_id=$1 AND sale_ends_at>now())
         RETURNING *
       ) SELECT * FROM published`, [id],
    );
    if (!updated) throw new BadRequestException('Sự kiện cần có hạng vé còn thời gian mở bán và chưa bắt đầu.');
    return updated;
  }

  async addType(actor: Actor, eventId: string, input: unknown) {
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, eventId, manager, 'FOR UPDATE');
      if (event.status !== 'draft') throw new BadRequestException('Ticket classes can only be added to draft events');
      await manager.query('UPDATE events SET updated_at=clock_timestamp() WHERE id=$1', [eventId]);
      return this.saveType(manager, eventId, event.starts_at, input);
    });
  }

  private async saveType(manager: EntityManager, eventId: string, eventStart: Date, input: unknown, ticketId?: string) {
    const body = fields(input);
    const name = stringField(body.name, 'name', 100);
    const price = integer(body.price, 'price', 1_000_000_000);
    const capacity = integer(body.capacity, 'capacity', 1_000_000);
    const starts = date(body.saleStartsAt, 'saleStartsAt');
    const ends = date(body.saleEndsAt, 'saleEndsAt');
    if (capacity === 0 || ends <= starts) throw new BadRequestException('Invalid ticket sale');
    if (starts >= eventStart) throw new BadRequestException('Cần mở bán trước giờ diễn ra sự kiện.');
    if (ticketId) {
      try {
        await manager.query(
          `UPDATE ticket_types SET name=$3,price=$4,capacity=$5,sale_starts_at=$6,sale_ends_at=$7,updated_at=now()
           WHERE event_id=$1 AND id=$2`, [eventId, ticketId, name, price, capacity, starts, ends],
        );
      } catch (error) {
        if ((error as { code?: string }).code === '23505') throw new ConflictException('Hạng vé này đã tồn tại.');
        throw error;
      }
      return;
    }
    const [ticket] = await manager.query(
      `INSERT INTO ticket_types(event_id,name,price,capacity,sale_starts_at,sale_ends_at)
       VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (event_id,name) DO NOTHING RETURNING *`,
      [eventId, name, price, capacity, starts, ends],
    );
    if (!ticket) throw new ConflictException('Hạng vé này đã tồn tại.');
    return ticket;
  }

  async sales(actor: Actor, id: string, input: unknown) {
    const { paused } = fields(input);
    if (typeof paused !== 'boolean') throw new BadRequestException('Invalid sales state');
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, id, manager, 'FOR UPDATE');
      if (event.status !== 'published') throw new ConflictException('Chỉ thay đổi mở bán cho sự kiện đã công bố.');
      await manager.query('UPDATE events SET sales_paused=$2, updated_at=now() WHERE id=$1', [id, paused]);
      return { sales_paused: paused };
    });
  }

  private updates(manager: EntityManager, id: string) {
    return manager.query(
      `SELECT id,kind,message,created_at FROM event_updates WHERE event_id=$1
       ORDER BY created_at DESC,id DESC LIMIT 5`, [id],
    );
  }

  async announce(actor: Actor, id: string, input: unknown) {
    const { message, description } = fields(input);
    const text = stringField(message, 'message', 1000);
    if (description !== undefined && (typeof description !== 'string' || description.length > 10000)) {
      throw new BadRequestException('Invalid description');
    }
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, id, manager, 'FOR UPDATE');
      if (event.status !== 'published') throw new ConflictException('Sự kiện không còn mở cho cập nhật.');
      const [last] = await this.updates(manager, id);
      if (last?.message === text && (description === undefined || description === event.description)) return last;
      if (description !== undefined) {
        await manager.query('UPDATE events SET description=$2,updated_at=now() WHERE id=$1', [id, description]);
      }
      const [entry] = await manager.query(
        `INSERT INTO event_updates(event_id,author_id,kind,message) VALUES ($1,$2,'notice',$3)
         RETURNING id,kind,message,created_at`, [id, actor.id, text],
      );
      return entry;
    });
  }

  async cancel(actor: Actor, id: string, input: unknown) {
    const { confirmTitle, reason } = fields(input);
    const message = stringField(reason, 'reason', 1000);
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, id, manager, 'FOR UPDATE');
      if (confirmTitle !== event.title) throw new BadRequestException('Tên sự kiện chưa khớp.');
      if (event.status === 'cancelled') return { status: 'cancelled' };
      if (event.status !== 'published') throw new ConflictException('Chỉ hủy sự kiện đã công bố.');

      // The event lock blocks admissions and new holds. Wait for in-flight payments and expirations first.
      await manager.query(
        "SELECT id FROM bookings WHERE event_id=$1 AND status IN ('held','confirmed') ORDER BY id FOR UPDATE", [id],
      );
      const [blocked] = await manager.query(
        `SELECT starts_at<=clock_timestamp() OR
           EXISTS (SELECT 1 FROM booking_items i JOIN tickets t ON t.booking_item_id=i.id
                   WHERE i.event_id=$1 AND t.status='used') AS started,
           EXISTS (SELECT 1 FROM bookings b LEFT JOIN payments p ON p.booking_id=b.id
                   AND p.status='succeeded' AND p.provider='simulated'
                   WHERE b.event_id=$1 AND b.status='confirmed' AND p.id IS NULL)
           OR EXISTS (SELECT 1 FROM payments p JOIN bookings b ON b.id=p.booking_id
                      WHERE b.event_id=$1 AND (p.provider<>'simulated' OR p.status='pending')) AS unsupported
         FROM events WHERE id=$1`, [id],
      );
      if (blocked.started) throw new ConflictException('Sự kiện đã bắt đầu hoặc đã có khách vào cửa.');
      if (blocked.unsupported) throw new ConflictException('Cần đối soát thanh toán trước khi hủy.');

      await manager.query(
        `UPDATE ticket_types tt SET held_count=held_count-s.held, sold_count=sold_count-s.sold,updated_at=now()
         FROM (SELECT i.ticket_type_id,
                 sum(CASE WHEN b.status='held' THEN i.quantity ELSE 0 END)::int AS held,
                 sum(CASE WHEN b.status='confirmed' THEN i.quantity ELSE 0 END)::int AS sold
               FROM bookings b JOIN booking_items i ON i.booking_id=b.id
               WHERE b.event_id=$1 GROUP BY i.ticket_type_id) s WHERE tt.id=s.ticket_type_id`, [id],
      );
      await manager.query(
        `UPDATE tickets t SET status='void' FROM booking_items i
         WHERE i.event_id=$1 AND t.booking_item_id=i.id AND t.status='valid'`, [id],
      );
      await manager.query(
        `UPDATE payments p SET status='refunded' FROM bookings b
         WHERE b.event_id=$1 AND p.booking_id=b.id AND p.status='succeeded' AND p.provider='simulated'`, [id],
      );
      await manager.query(
        `UPDATE bookings SET status=CASE WHEN status='held' AND expires_at<=now() THEN 'expired' ELSE 'cancelled' END,
         updated_at=now() WHERE event_id=$1 AND status IN ('held','confirmed')`, [id],
      );
      await manager.query("UPDATE events SET status='cancelled',sales_paused=false,updated_at=now() WHERE id=$1", [id]);
      await manager.query("INSERT INTO event_updates(event_id,author_id,kind,message) VALUES ($1,$2,'cancelled',$3)", [id, actor.id, message]);
      return { status: 'cancelled' };
    });
  }

  async checkIn(actor: Actor, id: string, input: unknown) {
    return this.db.transaction(async (manager) => {
      const event = await this.owned(actor, id, manager, 'FOR SHARE');
      const code = stringField(fields(input).code, 'code', 64);
      if (event.status !== 'published' || !uuid.test(code)) return { result: 'invalid' };

      const [ticket] = await manager.query(
        `SELECT t.id, t.status, t.used_at, i.event_id = $2 AS same_event,
                i.ticket_type_name, b.status AS booking_status
         FROM tickets t JOIN booking_items i ON i.id = t.booking_item_id
         JOIN bookings b ON b.id = i.booking_id
         WHERE t.code = $1 FOR UPDATE OF t FOR SHARE OF b`, [code, id],
      );
      if (!ticket) return { result: 'invalid' };
      if (!ticket.same_event) return { result: 'wrong_event' };
      if (ticket.status === 'void') return { result: 'invalid' };
      if (ticket.booking_status !== 'confirmed') return { result: 'unconfirmed' };
      if (ticket.status === 'used') return { result: 'already_used', used_at: ticket.used_at };

      const [admission] = await manager.query(
        `WITH admitted AS (
           UPDATE tickets SET status = 'used', used_at = clock_timestamp(), used_by = $2
           WHERE id = $1 AND status = 'valid' RETURNING used_at
         ) SELECT used_at FROM admitted`, [ticket.id, actor.id],
      );
      return { result: 'accepted', ticket_type_name: ticket.ticket_type_name, used_at: admission.used_at };
    });
  }

  async operations(actor: Actor, id: string, status?: string, page = '1') {
    if (typeof page !== 'string' || !/^[1-9]\d{0,6}$/.test(page)) throw new BadRequestException('Invalid page');
    const pageSize = 20;
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const event = await this.owned(actor, id, manager);
      const ticketTypes = await manager.query(
        `SELECT tt.id, tt.name, tt.capacity, tt.held_count, tt.sold_count,
                tt.capacity - tt.held_count - tt.sold_count AS available,
                (SELECT count(*)::int FROM booking_items i JOIN tickets t ON t.booking_item_id = i.id
                 WHERE i.ticket_type_id = tt.id AND t.status = 'used') AS used_count
         FROM ticket_types tt WHERE tt.event_id = $1 ORDER BY tt.price, tt.name`, [id],
      );
      const orders = await manager.query(orderQuery + ' LIMIT $3 OFFSET $4', [
        ...orderFilter(id, status), pageSize + 1, (Number(page) - 1) * pageSize,
      ]);
      return {
        status: event.status, description: event.description, updates: await this.updates(manager, id),
        sales_paused: event.sales_paused, ticketTypes, orders: orders.slice(0, pageSize), hasNext: orders.length > pageSize,
      };
    });
  }

  async exportOrders(actor: Actor, id: string, status?: string) {
    await this.owned(actor, id, this.db.manager);
    return orderCsv(this.db, id, status);
  }

  private async owned(actor: Actor, id: string, manager: EntityManager, lock: 'FOR SHARE' | 'FOR UPDATE' | '' = ''):
    Promise<{ version: string; ends_at: Date; venue_name: string; title: string; description: string | null; status: string; starts_at: Date; sales_paused: boolean }> {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    if (!uuid.test(id)) throw new BadRequestException('Invalid event ID');
    const rows = await manager.query(
      `SELECT updated_at::text AS version,organizer_id,title,description,status,starts_at,ends_at,venue_name,sales_paused FROM events WHERE id=$1 ${lock}`, [id],
    );
    if (!rows[0]) throw new NotFoundException('Event not found');
    if (actor.role !== 'ADMIN' && rows[0].organizer_id !== actor.id) throw new ForbiddenException();
    return rows[0];
  }
}

@Controller('api/events')
export class EventsController {
  constructor(private readonly events: EventsService) {}
  @Get() list(@Query() query: Record<string, unknown>) { return this.events.list(query); }
  @Get('mine') @UseGuards(AuthGuard) mine(@Req() request: AuthRequest) { return this.events.mine(request.actor); }
  @Get(':id/orders.csv') @UseGuards(AuthGuard)
  @Header('Cache-Control', 'private, no-store')
  exportOrders(@Req() request: AuthRequest, @Param('id') id: string, @Query('status') status?: string) {
    return this.events.exportOrders(request.actor, id, status);
  }
  @Get(':id/operations') @UseGuards(AuthGuard)
  operations(@Req() request: AuthRequest, @Param('id') id: string, @Query('status') status?: string, @Query('page') page?: string) {
    return this.events.operations(request.actor, id, status, page);
  }
  @Post(':id/sales') @HttpCode(200) @UseGuards(AuthGuard)
  sales(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.events.sales(request.actor, id, body);
  }
  @Post(':id/updates') @UseGuards(AuthGuard)
  announce(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.events.announce(request.actor, id, body);
  }
  @Post(':id/cancel') @HttpCode(200) @UseGuards(AuthGuard)
  cancel(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.events.cancel(request.actor, id, body);
  }
  @Post(':id/check-in') @HttpCode(200) @UseGuards(AuthGuard)
  checkIn(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.events.checkIn(request.actor, id, body);
  }
  @Get(':id') get(@Param('id') id: string) { return this.events.get(id); }
  @Post() @UseGuards(AuthGuard) create(@Req() request: AuthRequest, @Body() body: unknown) { return this.events.saveDraft(request.actor, body); }
  @Get(':id/draft') @UseGuards(AuthGuard)
  draft(@Req() request: AuthRequest, @Param('id') id: string) { return this.events.draft(request.actor, id); }
  @Post(':id/draft') @UseGuards(AuthGuard)
  saveDraft(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.events.saveDraft(request.actor, body, id);
  }
  @Post(':id/ticket-types') @UseGuards(AuthGuard) addType(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) { return this.events.addType(request.actor, id, body); }
  @Post(':id/publish') @UseGuards(AuthGuard) publish(@Req() request: AuthRequest, @Param('id') id: string) { return this.events.publish(request.actor, id); }
}
