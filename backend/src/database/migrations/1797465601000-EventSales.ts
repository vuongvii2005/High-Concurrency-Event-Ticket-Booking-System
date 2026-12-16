import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EventSales1797465601000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE events ADD COLUMN sales_paused boolean NOT NULL DEFAULT false');
    await runner.query("CREATE INDEX events_discovery_idx ON events (starts_at, id) WHERE status='published'");
  }

  async down(runner: QueryRunner) {
    await runner.query('LOCK TABLE events IN ACCESS EXCLUSIVE MODE');
    const [paused] = await runner.query('SELECT 1 FROM events WHERE sales_paused LIMIT 1');
    if (paused) throw new Error('Cannot remove active sales pauses');
    await runner.query('DROP INDEX events_discovery_idx');
    await runner.query('ALTER TABLE events DROP COLUMN sales_paused');
  }
}
