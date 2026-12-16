import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'varchar', length: 255 }) email!: string;
  @Column({ type: 'varchar', length: 120 }) display_name!: string;
  @Column({ type: 'varchar', length: 16 }) role!: 'CUSTOMER' | 'ORGANIZER' | 'ADMIN';
  @Column({ type: 'text' }) password_hash!: string;
  @Column({ type: 'timestamptz', default: () => 'now()' }) created_at!: Date;
}

@Entity('events')
export class Event {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) organizer_id!: string;
  @Column({ type: 'varchar', length: 220 }) slug!: string;
  @Column({ type: 'varchar', length: 200 }) title!: string;
  @Column({ type: 'text', nullable: true }) description!: string | null;
  @Column({ type: 'varchar', length: 200 }) venue_name!: string;
  @Column({ type: 'timestamptz' }) starts_at!: Date;
  @Column({ type: 'timestamptz' }) ends_at!: Date;
  @Column({ type: 'varchar', length: 16, default: 'draft' }) status!: 'draft' | 'published' | 'cancelled';
  @Column({ type: 'boolean', default: false }) sales_paused!: boolean;
  @Column({ type: 'char', length: 3, default: 'VND' }) currency!: string;
  @Column({ type: 'timestamptz', default: () => 'now()' }) created_at!: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updated_at!: Date;
}

@Entity('event_updates')
export class EventUpdate {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) event_id!: string;
  @Column({ type: 'uuid' }) author_id!: string;
  @Column({ type: 'varchar', length: 16 }) kind!: 'notice' | 'cancelled';
  @Column({ type: 'varchar', length: 1000 }) message!: string;
  @Column({ type: 'timestamptz', default: () => 'clock_timestamp()' }) created_at!: Date;
}

@Entity('ticket_types')
export class TicketType {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) event_id!: string;
  @Column({ type: 'varchar', length: 100 }) name!: string;
  @Column({ type: 'numeric', precision: 12, scale: 2 }) price!: string;
  @Column({ type: 'integer' }) capacity!: number;
  @Column({ type: 'integer', default: 0 }) held_count!: number;
  @Column({ type: 'integer', default: 0 }) sold_count!: number;
  @Column({ type: 'timestamptz' }) sale_starts_at!: Date;
  @Column({ type: 'timestamptz' }) sale_ends_at!: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) created_at!: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updated_at!: Date;
}

@Entity('bookings')
export class Booking {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) event_id!: string;
  @Column({ type: 'uuid' }) buyer_id!: string;
  @Column({ type: 'uuid' }) idempotency_key!: string;
  @Column({ type: 'char', length: 64 }) request_hash!: string;
  @Column({ type: 'varchar', length: 16, default: 'held' }) status!: 'held' | 'confirmed' | 'expired' | 'cancelled';
  @Column({ type: 'timestamptz' }) expires_at!: Date;
  @Column({ type: 'numeric', precision: 12, scale: 2 }) total_amount!: string;
  @Column({ type: 'char', length: 3, default: 'VND' }) currency!: string;
  @Column({ type: 'timestamptz', default: () => 'now()' }) created_at!: Date;
  @Column({ type: 'timestamptz', default: () => 'now()' }) updated_at!: Date;
  @Column({ type: 'timestamptz', nullable: true }) confirmed_at!: Date | null;
}

@Entity('booking_items')
export class BookingItem {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) booking_id!: string;
  @Column({ type: 'uuid' }) event_id!: string;
  @Column({ type: 'uuid' }) ticket_type_id!: string;
  @Column({ type: 'integer' }) quantity!: number;
  @Column({ type: 'numeric', precision: 12, scale: 2 }) unit_price!: string;
  @Column({ type: 'varchar', length: 100 }) ticket_type_name!: string;
}

@Entity('payments')
export class Payment {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) booking_id!: string;
  @Column({ type: 'varchar', length: 40 }) provider!: string;
  @Column({ type: 'varchar', length: 160, nullable: true }) provider_reference!: string | null;
  @Column({ type: 'numeric', precision: 12, scale: 2 }) amount!: string;
  @Column({ type: 'varchar', length: 16, default: 'pending' }) status!: 'pending' | 'succeeded' | 'failed' | 'refunded';
  @Column({ type: 'timestamptz', default: () => 'now()' }) created_at!: Date;
  @Column({ type: 'timestamptz', nullable: true }) paid_at!: Date | null;
}

@Entity('tickets')
export class Ticket {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({ type: 'uuid' }) booking_item_id!: string;
  @Column({ type: 'integer' }) sequence_no!: number;
  @Column({ type: 'uuid', unique: true }) code!: string;
  @Column({ type: 'varchar', length: 16, default: 'valid' }) status!: 'valid' | 'used' | 'void';
  @Column({ type: 'timestamptz', default: () => 'now()' }) issued_at!: Date;
  @Column({ type: 'timestamptz', nullable: true }) used_at!: Date | null;
  @Column({ type: 'uuid', nullable: true }) used_by!: string | null;
}
