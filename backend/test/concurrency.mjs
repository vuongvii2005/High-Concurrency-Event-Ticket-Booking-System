// Run manually against a local backend. Creates a dedicated event in the development database.
import { randomUUID } from 'node:crypto';
import dataSource from '../dist/database/data-source.js';

if (process.env.NODE_ENV === 'production') throw new Error('Development database only');
const api = process.env.API_BASE ?? 'http://localhost:3001/api';
await dataSource.initialize();
try {
  const organizerRows = await dataSource.query("SELECT id FROM users WHERE role='ORGANIZER' ORDER BY created_at LIMIT 1");
  if (!organizerRows[0]) throw new Error('Run db:seed first');
  const eventId = randomUUID();
  const typeId = randomUUID();
  await dataSource.query("INSERT INTO events(id,organizer_id,slug,title,venue_name,starts_at,ends_at,status) VALUES ($1,$2,$3,'Concurrency test','Local test',now()+interval '2 days',now()+interval '2 days 2 hours','published')", [eventId, organizerRows[0].id, `load-${eventId}`]);
  await dataSource.query("INSERT INTO ticket_types(id,event_id,name,price,capacity,sale_starts_at,sale_ends_at) VALUES ($1,$2,'Standard',100000,100,now()-interval '1 day',now()+interval '1 day')", [typeId, eventId]);
  const email = `load-${randomUUID()}@example.invalid`;
  const password = `${randomUUID()}!Aa`;
  const register = await fetch(`${api}/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, displayName: 'Load Test', password }) });
  if (!register.ok) throw new Error(`Registration failed: ${register.status}`);
  const { accessToken } = await register.json();
  const responses = await Promise.all(Array.from({ length: 1000 }, () => fetch(`${api}/bookings`, {
    method: 'POST',
    headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ eventId, idempotencyKey: randomUUID(), items: [{ ticketTypeId: typeId, quantity: 1 }] }),
    signal: AbortSignal.timeout(120_000),
  }).then((response) => response.status)));
  const success = responses.filter((status) => status === 201).length;
  const conflict = responses.filter((status) => status === 409).length;
  const stockRows = await dataSource.query('SELECT capacity,held_count,sold_count FROM ticket_types WHERE id=$1', [typeId]);
  const stock = stockRows[0];
  console.log(JSON.stringify({ attempts: responses.length, success, conflict, stock, eventId }));
  if (success !== 100 || conflict !== 900 || stock.held_count !== 100 || stock.sold_count !== 0) throw new Error('Concurrency invariant failed');
} finally {
  await dataSource.destroy();
}
