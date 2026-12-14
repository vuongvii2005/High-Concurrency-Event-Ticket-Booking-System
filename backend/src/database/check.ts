import dataSource from './data-source.js';

await dataSource.initialize();
try {
  const result: Array<{ ok: number }> = await dataSource.query('SELECT 1 AS ok');
  if (result[0]?.ok !== 1) throw new Error('SELECT 1 failed');
  console.log('PostgreSQL connection OK: SELECT 1');
} finally {
  await dataSource.destroy();
}
