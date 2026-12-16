import type { MigrationInterface, QueryRunner } from 'typeorm';

export class TicketCheckIn1797465600000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE tickets ADD COLUMN used_by uuid REFERENCES users(id) ON DELETE RESTRICT');
    await runner.query('CREATE INDEX bookings_event_created_idx ON bookings (event_id, created_at DESC, id DESC)');
  }

  async down(runner: QueryRunner) {
    await runner.query('LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE');
    const [checkIn] = await runner.query('SELECT 1 FROM tickets WHERE used_by IS NOT NULL LIMIT 1');
    if (checkIn) throw new Error('Cannot remove recorded ticket check-ins');
    await runner.query('DROP INDEX bookings_event_created_idx');
    await runner.query('ALTER TABLE tickets DROP COLUMN used_by');
  }
}
