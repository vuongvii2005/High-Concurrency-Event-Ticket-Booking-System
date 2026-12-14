import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, NotFoundException, Param, Post, Req, UseGuards } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { AuthGuard, stringField } from './auth.js';
import type { Actor, AuthRequest } from './auth.js';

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
  async list() {
    return this.db.query("SELECT id,slug,title,venue_name,starts_at,ends_at,currency FROM events WHERE status='published' AND ends_at>now() ORDER BY starts_at LIMIT 100");
  }
  async get(id: string) {
    const rows = await this.db.query("SELECT id,slug,title,description,venue_name,starts_at,ends_at,currency FROM events WHERE id=$1 AND status='published'", [id]);
    if (!rows[0]) throw new NotFoundException('Event not found');
    const ticketTypes = await this.db.query('SELECT id,name,price,capacity-held_count-sold_count AS available,sale_starts_at,sale_ends_at FROM ticket_types WHERE event_id=$1 ORDER BY price', [id]);
    return { ...rows[0], ticketTypes };
  }
  async mine(actor: Actor) {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    return this.db.query('SELECT id,title,status,starts_at,venue_name FROM events WHERE organizer_id=$1 OR $2=$3 ORDER BY created_at DESC', [actor.id, actor.role, 'ADMIN']);
  }
  async create(actor: Actor, input: unknown) {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    const body = fields(input);
    const title = stringField(body.title, 'title', 200);
    const venue = stringField(body.venueName, 'venueName', 200);
    const starts = date(body.startsAt, 'startsAt');
    const ends = date(body.endsAt, 'endsAt');
    if (starts <= new Date() || ends <= starts) throw new BadRequestException('Invalid event time');
    const description = typeof body.description === 'string' ? body.description.slice(0, 10000) : null;
    const slug = `event-${randomUUID()}`;
    const rows = await this.db.query('INSERT INTO events(organizer_id,slug,title,description,venue_name,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *', [actor.id, slug, title, description, venue, starts, ends]);
    return rows[0];
  }
  async addType(actor: Actor, eventId: string, input: unknown) {
    const body = fields(input);
    const name = stringField(body.name, 'name', 100);
    const price = integer(body.price, 'price', 1_000_000_000);
    const capacity = integer(body.capacity, 'capacity', 1_000_000);
    const starts = date(body.saleStartsAt, 'saleStartsAt');
    const ends = date(body.saleEndsAt, 'saleEndsAt');
    if (capacity === 0 || ends <= starts) throw new BadRequestException('Invalid ticket sale');
    const event = await this.owned(actor, eventId);
    if (event.status !== 'draft') throw new BadRequestException('Ticket classes can only be added to draft events');
    const rows = await this.db.query('INSERT INTO ticket_types(event_id,name,price,capacity,sale_starts_at,sale_ends_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *', [eventId, name, price, capacity, starts, ends]);
    return rows[0];
  }
  async publish(actor: Actor, id: string) {
    const event = await this.owned(actor, id);
    if (event.status !== 'draft') throw new BadRequestException('Event is not a draft');
    const rows = await this.db.query('UPDATE events SET status=$2,updated_at=now() WHERE id=$1 AND EXISTS(SELECT 1 FROM ticket_types WHERE event_id=$1) RETURNING *', [id, 'published']);
    const updated = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
    if (!updated) throw new BadRequestException('Add at least one ticket class');
    return updated;
  }
  private async owned(actor: Actor, id: string): Promise<{ status: string }> {
    if (actor.role === 'CUSTOMER') throw new ForbiddenException();
    const rows = await this.db.query('SELECT organizer_id,status FROM events WHERE id=$1', [id]);
    if (!rows[0]) throw new NotFoundException('Event not found');
    if (actor.role !== 'ADMIN' && rows[0].organizer_id !== actor.id) throw new ForbiddenException();
    return rows[0];
  }
}

@Controller('api/events')
export class EventsController {
  constructor(private readonly events: EventsService) {}
  @Get() list() { return this.events.list(); }
  @Get('mine') @UseGuards(AuthGuard) mine(@Req() request: AuthRequest) { return this.events.mine(request.actor); }
  @Get(':id') get(@Param('id') id: string) { return this.events.get(id); }
  @Post() @UseGuards(AuthGuard) create(@Req() request: AuthRequest, @Body() body: unknown) { return this.events.create(request.actor, body); }
  @Post(':id/ticket-types') @UseGuards(AuthGuard) addType(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) { return this.events.addType(request.actor, id, body); }
  @Post(':id/publish') @UseGuards(AuthGuard) publish(@Req() request: AuthRequest, @Param('id') id: string) { return this.events.publish(request.actor, id); }
}
