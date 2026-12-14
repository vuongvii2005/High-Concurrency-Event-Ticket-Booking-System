import dataSource from './migration-data-source.js';

await dataSource.initialize();
try {
  await dataSource.query('REVOKE ALL PRIVILEGES ON TABLE migrations FROM eventhub_app');
  console.log('Migration history is restricted to the migration role.');
} finally {
  await dataSource.destroy();
}
