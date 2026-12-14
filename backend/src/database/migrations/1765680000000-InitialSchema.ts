import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1765680000000 implements MigrationInterface {
  name = 'InitialSchema1765680000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(255) NOT NULL,
        display_name varchar(120) NOT NULL,
        role varchar(16) NOT NULL DEFAULT 'CUSTOMER',
        password_hash text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT users_role_check CHECK (role IN ('CUSTOMER', 'ORGANIZER', 'ADMIN'))
      );
      CREATE UNIQUE INDEX users_email_ci_unique ON users (lower(email));

      CREATE TABLE events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        organizer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        slug varchar(220) NOT NULL UNIQUE,
        title varchar(200) NOT NULL,
        description text,
        venue_name varchar(200) NOT NULL,
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'draft',
        currency char(3) NOT NULL DEFAULT 'VND',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT events_time_check CHECK (ends_at > starts_at),
        CONSTRAINT events_status_check CHECK (status IN ('draft', 'published', 'cancelled'))
      );
      CREATE INDEX events_organizer_idx ON events (organizer_id);
      CREATE INDEX events_status_start_idx ON events (status, starts_at);

      CREATE TABLE ticket_types (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
        name varchar(100) NOT NULL,
        price numeric(12,2) NOT NULL,
        capacity integer NOT NULL,
        held_count integer NOT NULL DEFAULT 0,
        sold_count integer NOT NULL DEFAULT 0,
        sale_starts_at timestamptz NOT NULL,
        sale_ends_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT ticket_types_name_unique UNIQUE (event_id, name),
        CONSTRAINT ticket_types_id_event_unique UNIQUE (id, event_id),
        CONSTRAINT ticket_types_price_check CHECK (price >= 0),
        CONSTRAINT ticket_types_capacity_check CHECK (capacity >= 0 AND held_count >= 0 AND sold_count >= 0 AND held_count + sold_count <= capacity),
        CONSTRAINT ticket_types_sale_time_check CHECK (sale_ends_at > sale_starts_at)
      );

      CREATE TABLE bookings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
        buyer_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        idempotency_key uuid NOT NULL,
        request_hash char(64) NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'held',
        expires_at timestamptz NOT NULL,
        total_amount numeric(12,2) NOT NULL,
        currency char(3) NOT NULL DEFAULT 'VND',
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        confirmed_at timestamptz,
        CONSTRAINT bookings_id_event_unique UNIQUE (id, event_id),
        CONSTRAINT bookings_buyer_key_unique UNIQUE (buyer_id, idempotency_key),
        CONSTRAINT bookings_status_check CHECK (status IN ('held', 'confirmed', 'expired', 'cancelled')),
        CONSTRAINT bookings_amount_check CHECK (total_amount >= 0),
        CONSTRAINT bookings_hash_check CHECK (request_hash ~ '^[0-9a-f]{64}$')
      );
      CREATE INDEX bookings_event_idx ON bookings (event_id);
      CREATE INDEX bookings_buyer_created_idx ON bookings (buyer_id, created_at DESC);
      CREATE INDEX bookings_expiry_idx ON bookings (expires_at) WHERE status = 'held';

      CREATE TABLE booking_items (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL,
        event_id uuid NOT NULL,
        ticket_type_id uuid NOT NULL,
        quantity integer NOT NULL,
        unit_price numeric(12,2) NOT NULL,
        ticket_type_name varchar(100) NOT NULL,
        CONSTRAINT booking_items_booking_fk FOREIGN KEY (booking_id, event_id) REFERENCES bookings(id, event_id) ON DELETE RESTRICT,
        CONSTRAINT booking_items_type_fk FOREIGN KEY (ticket_type_id, event_id) REFERENCES ticket_types(id, event_id) ON DELETE RESTRICT,
        CONSTRAINT booking_items_booking_type_unique UNIQUE (booking_id, ticket_type_id),
        CONSTRAINT booking_items_quantity_check CHECK (quantity > 0),
        CONSTRAINT booking_items_price_check CHECK (unit_price >= 0)
      );
      CREATE INDEX booking_items_type_idx ON booking_items (ticket_type_id);

      CREATE TABLE payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_id uuid NOT NULL REFERENCES bookings(id) ON DELETE RESTRICT,
        provider varchar(40) NOT NULL,
        provider_reference varchar(160),
        amount numeric(12,2) NOT NULL,
        status varchar(16) NOT NULL DEFAULT 'pending',
        created_at timestamptz NOT NULL DEFAULT now(),
        paid_at timestamptz,
        CONSTRAINT payments_amount_check CHECK (amount >= 0),
        CONSTRAINT payments_status_check CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded'))
      );
      CREATE INDEX payments_booking_idx ON payments (booking_id);
      CREATE UNIQUE INDEX payments_provider_reference_unique ON payments (provider, provider_reference) WHERE provider_reference IS NOT NULL;
      CREATE UNIQUE INDEX payments_one_success_per_booking ON payments (booking_id) WHERE status IN ('succeeded', 'refunded');

      CREATE TABLE tickets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        booking_item_id uuid NOT NULL REFERENCES booking_items(id) ON DELETE RESTRICT,
        sequence_no integer NOT NULL,
        code uuid NOT NULL UNIQUE,
        status varchar(16) NOT NULL DEFAULT 'valid',
        issued_at timestamptz NOT NULL DEFAULT now(),
        used_at timestamptz,
        CONSTRAINT tickets_item_sequence_unique UNIQUE (booking_item_id, sequence_no),
        CONSTRAINT tickets_sequence_check CHECK (sequence_no > 0),
        CONSTRAINT tickets_status_check CHECK (status IN ('valid', 'used', 'void'))
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE tickets, payments, booking_items, bookings, ticket_types, events, users');
  }
}
