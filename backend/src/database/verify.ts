import { randomUUID } from 'node:crypto';
import dataSource from './data-source.js';

await dataSource.initialize();
const runner = dataSource.createQueryRunner();
await runner.connect();
try {
  const expectedTables = ['users', 'events', 'event_updates', 'ticket_types', 'bookings', 'booking_items', 'payments', 'tickets'];
  for (const table of expectedTables) {
    const rows: Array<{ name: string | null }> = await runner.query('SELECT to_regclass($1)::text AS name', [`public.${table}`]);
    if (rows[0]?.name !== table) throw new Error(`Missing table: ${table}`);
  }
  const privilegeRows: Array<{ role: string; superuser: boolean; schema_create: boolean; migration_access: boolean }> = await runner.query(
    "SELECT current_user AS role, rolsuper AS superuser, has_schema_privilege(current_user,'public','CREATE') AS schema_create, has_table_privilege(current_user,'migrations','SELECT, INSERT, UPDATE, DELETE') AS migration_access FROM pg_roles WHERE rolname=current_user",
  );
  const privileges = privilegeRows[0];
  if (privileges?.role !== 'eventhub_app' || privileges.superuser || privileges.schema_create || privileges.migration_access) {
    throw new Error('eventhub_app has unexpected database privileges');
  }
  for (const index of ['users_email_ci_unique', 'bookings_expiry_idx', 'bookings_event_created_idx', 'payments_provider_reference_unique', 'payments_one_success_per_booking', 'tickets_item_sequence_unique']) {
    const rows: Array<{ name: string | null }> = await runner.query('SELECT to_regclass($1)::text AS name', [`public.${index}`]);
    if (rows[0]?.name !== index) throw new Error(`Missing index: ${index}`);
  }

  await runner.startTransaction();
  const buyer = randomUUID();
  const organizer = randomUUID();
  const event = randomUUID();
  const otherEvent = randomUUID();
  const type = randomUUID();
  const booking = randomUUID();
  const otherBooking = randomUUID();
  const item = randomUUID();
  const key = randomUUID();
  const reference = randomUUID();
  const hash = 'a'.repeat(64);
  await runner.query("INSERT INTO users (id,email,display_name,role,password_hash) VALUES ($1,$2,'Test Buyer','CUSTOMER','test'),($3,$4,'Test Organizer','ORGANIZER','test')", [buyer, `${buyer}@example.invalid`, organizer, `${organizer}@example.invalid`]);
  await runner.query("INSERT INTO events (id,organizer_id,slug,title,venue_name,starts_at,ends_at) VALUES ($1,$3,$4,'Test','Test',now()+interval '1 day',now()+interval '2 days'),($2,$3,$5,'Test','Test',now()+interval '1 day',now()+interval '2 days')", [event, otherEvent, organizer, event, otherEvent]);
  await runner.query("INSERT INTO ticket_types (id,event_id,name,price,capacity,sale_starts_at,sale_ends_at) VALUES ($1,$2,'Test',100,1,now()-interval '1 day',now()+interval '1 day')", [type, event]);
  await runner.query('INSERT INTO bookings (id,event_id,buyer_id,idempotency_key,request_hash,expires_at,total_amount) VALUES ($1,$2,$3,$4,$5,now()+interval \'10 minutes\',100)', [booking, event, buyer, key, hash]);
  await runner.query('INSERT INTO bookings (id,event_id,buyer_id,idempotency_key,request_hash,expires_at,total_amount) VALUES ($1,$2,$3,$4,$5,now()+interval \'10 minutes\',100)', [otherBooking, otherEvent, buyer, randomUUID(), hash]);
  await runner.query("INSERT INTO booking_items (id,booking_id,event_id,ticket_type_id,quantity,unit_price,ticket_type_name) VALUES ($1,$2,$3,$4,1,100,'Test')", [item, booking, event, type]);
  await runner.query("INSERT INTO payments (booking_id,provider,provider_reference,amount,status) VALUES ($1,'simulated',$2,100,'succeeded')", [booking, reference]);
  await runner.query("INSERT INTO tickets (booking_item_id,sequence_no,code) VALUES ($1,1,$2)", [item, randomUUID()]);

  async function rejects(sql: string, params: unknown[], code: string, label: string): Promise<void> {
    await runner.query('SAVEPOINT integrity_check');
    try {
      await runner.query(sql, params);
      throw new Error(`${label}: invalid operation was accepted`);
    } catch (error) {
      if ((error as { code?: string }).code !== code) throw error;
      console.log(`PASS ${label}`);
    } finally {
      await runner.query('ROLLBACK TO SAVEPOINT integrity_check');
      await runner.query('RELEASE SAVEPOINT integrity_check');
    }
  }

  await rejects("INSERT INTO users (email,display_name,role,password_hash) VALUES ($1,'Test','OWNER','test')", [`${randomUUID()}@example.invalid`], '23514', 'role CHECK');
  await rejects("INSERT INTO events (organizer_id,slug,title,venue_name,starts_at,ends_at) VALUES ($1,$2,'Test','Test',now(),now()+interval '1 day')", [randomUUID(), randomUUID()], '23503', 'organizer FK');
  await rejects("INSERT INTO booking_items (booking_id,event_id,ticket_type_id,quantity,unit_price,ticket_type_name) VALUES ($1,$2,$3,1,100,'Test')", [otherBooking, otherEvent, type], '23503', 'same-event FK');
  await rejects('UPDATE ticket_types SET held_count=2 WHERE id=$1', [type], '23514', 'capacity CHECK');
  await rejects('INSERT INTO bookings (event_id,buyer_id,idempotency_key,request_hash,expires_at,total_amount) VALUES ($1,$2,$3,$4,now(),100)', [event, buyer, key, hash], '23505', 'booking idempotency');
  await rejects("INSERT INTO payments (booking_id,provider,provider_reference,amount,status) VALUES ($1,'simulated',$2,100,'succeeded')", [booking, randomUUID()], '23505', 'one successful payment');
  await rejects("INSERT INTO payments (booking_id,provider,provider_reference,amount,status) VALUES ($1,'simulated',$2,100,'failed')", [booking, reference], '23505', 'duplicate callback reference');
  await rejects('INSERT INTO tickets (booking_item_id,sequence_no,code) VALUES ($1,1,$2)', [item, randomUUID()], '23505', 'ticket issuance idempotency');
  await rejects("UPDATE tickets SET status='used',used_at=now(),used_by=$2 WHERE booking_item_id=$1", [item, randomUUID()], '23503', 'check-in operator FK');
  await runner.query("INSERT INTO event_updates(event_id,author_id,kind,message) VALUES ($1,$2,'cancelled','Test')", [event, organizer]);
  await rejects("INSERT INTO event_updates(event_id,author_id,kind,message) VALUES ($1,$2,'cancelled','Test')", [event, organizer], '23505', 'single cancellation per event');
  console.log('All eight tables and ten integrity checks passed. Test rows will be rolled back.');
} finally {
  if (runner.isTransactionActive) await runner.rollbackTransaction();
  await runner.release();
  await dataSource.destroy();
}
