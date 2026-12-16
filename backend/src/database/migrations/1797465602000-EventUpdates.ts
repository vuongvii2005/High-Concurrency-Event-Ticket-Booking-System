import type { MigrationInterface, QueryRunner } from 'typeorm';

export class EventUpdates1797465602000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(`
      CREATE TABLE event_updates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        event_id uuid NOT NULL REFERENCES events(id) ON DELETE RESTRICT,
        author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
        kind varchar(16) NOT NULL CHECK (kind IN ('notice', 'cancelled')),
        message varchar(1000) NOT NULL CHECK (length(trim(message)) > 0),
        created_at timestamptz NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX event_updates_recent_idx ON event_updates (event_id, created_at DESC, id DESC);
      CREATE UNIQUE INDEX event_updates_cancelled_idx ON event_updates (event_id) WHERE kind='cancelled';
      GRANT SELECT, INSERT ON event_updates TO eventhub_app;
      REVOKE UPDATE, DELETE ON event_updates FROM eventhub_app;
    `);
  }

  async down(runner: QueryRunner) {
    await runner.query('LOCK TABLE event_updates IN ACCESS EXCLUSIVE MODE');
    const [entry] = await runner.query('SELECT 1 FROM event_updates LIMIT 1');
    if (entry) throw new Error('Cannot remove event update history');
    await runner.query('DROP TABLE event_updates');
  }
}
