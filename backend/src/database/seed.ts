import { randomBytes, scryptSync } from 'node:crypto';
import dataSource from './data-source.js';

if (process.env.NODE_ENV === 'production') throw new Error('Seed is disabled in production');

const ids = {
  organizer: '00000000-0000-4000-8000-000000001001',
  customer: '00000000-0000-4000-8000-000000001002',
  admin: '00000000-0000-4000-8000-000000001003',
  event: '00000000-0000-4000-8000-000000002001',
  draftEvent: '00000000-0000-4000-8000-000000002002',
  standard: '00000000-0000-4000-8000-000000003001',
  vip: '00000000-0000-4000-8000-000000003002',
  heldBooking: '00000000-0000-4000-8000-000000004001',
  paidBooking: '00000000-0000-4000-8000-000000004002',
  expiredBooking: '00000000-0000-4000-8000-000000004003',
  heldItem: '00000000-0000-4000-8000-000000005001',
  paidItem: '00000000-0000-4000-8000-000000005002',
  expiredItem: '00000000-0000-4000-8000-000000005003',
  payment: '00000000-0000-4000-8000-000000006001',
  ticket1: '00000000-0000-4000-8000-000000007001',
  ticket2: '00000000-0000-4000-8000-000000007002',
};

function unavailablePasswordHash(): string {
  const salt = randomBytes(16);
  const secret = randomBytes(32);
  return `scrypt$${salt.toString('hex')}$${scryptSync(secret, salt, 64).toString('hex')}`;
}

await dataSource.initialize();
try {
  await dataSource.transaction(async (manager) => {
    for (const [id, email, name, role] of [
      [ids.organizer, 'organizer@eventhub.example.invalid', 'Demo Organizer', 'ORGANIZER'],
      [ids.customer, 'customer@eventhub.example.invalid', 'Demo Customer', 'CUSTOMER'],
      [ids.admin, 'admin@eventhub.example.invalid', 'Demo Admin', 'ADMIN'],
    ]) {
      await manager.query(
        'INSERT INTO users (id, email, display_name, role, password_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
        [id, email, name, role, unavailablePasswordHash()],
      );
    }
    await manager.query(
      `INSERT INTO events (id, organizer_id, slug, title, venue_name, starts_at, ends_at, status)
       VALUES ($1,$2,'eventhub-demo-live','EventHub Demo Live','Demo Hall',now() + interval '30 days',now() + interval '30 days 3 hours','published'),
              ($3,$2,'eventhub-demo-draft','EventHub Demo Draft','Demo Hall',now() + interval '60 days',now() + interval '60 days 3 hours','draft')
       ON CONFLICT DO NOTHING`,
      [ids.event, ids.organizer, ids.draftEvent],
    );
    await manager.query(
      `INSERT INTO ticket_types (id,event_id,name,price,capacity,held_count,sold_count,sale_starts_at,sale_ends_at)
       VALUES ($1,$3,'Standard',200000,100,1,0,now() - interval '1 day',now() + interval '25 days'),
              ($2,$3,'VIP',500000,20,0,2,now() - interval '1 day',now() + interval '25 days')
       ON CONFLICT DO NOTHING`,
      [ids.standard, ids.vip, ids.event],
    );
    await manager.query(
      `INSERT INTO bookings (id,event_id,buyer_id,idempotency_key,request_hash,status,expires_at,total_amount)
       VALUES ($1,$4,$5,'00000000-0000-4000-8000-000000008001',repeat('a',64),'held',now() + interval '10 minutes',200000),
              ($2,$4,$5,'00000000-0000-4000-8000-000000008002',repeat('b',64),'confirmed',now() - interval '1 hour',1000000),
              ($3,$4,$5,'00000000-0000-4000-8000-000000008003',repeat('c',64),'expired',now() - interval '1 hour',200000)
       ON CONFLICT DO NOTHING`,
      [ids.heldBooking, ids.paidBooking, ids.expiredBooking, ids.event, ids.customer],
    );
    await manager.query(
      `INSERT INTO booking_items (id,booking_id,event_id,ticket_type_id,quantity,unit_price,ticket_type_name)
       VALUES ($1,$4,$7,$8,1,200000,'Standard'),($2,$5,$7,$9,2,500000,'VIP'),($3,$6,$7,$8,1,200000,'Standard')
       ON CONFLICT DO NOTHING`,
      [ids.heldItem, ids.paidItem, ids.expiredItem, ids.heldBooking, ids.paidBooking, ids.expiredBooking, ids.event, ids.standard, ids.vip],
    );
    await manager.query(
      `INSERT INTO payments (id,booking_id,provider,provider_reference,amount,status,paid_at)
       VALUES ($1,$2,'simulated','demo-payment-001',1000000,'succeeded',now()) ON CONFLICT DO NOTHING`,
      [ids.payment, ids.paidBooking],
    );
    await manager.query(
      `INSERT INTO tickets (id,booking_item_id,sequence_no,code)
       VALUES ($1,$3,1,'00000000-0000-4000-8000-000000009001'),($2,$3,2,'00000000-0000-4000-8000-000000009002')
       ON CONFLICT DO NOTHING`,
      [ids.ticket1, ids.ticket2, ids.paidItem],
    );
  });
  console.log('Seed complete (safe to run again).');
} finally {
  await dataSource.destroy();
}
