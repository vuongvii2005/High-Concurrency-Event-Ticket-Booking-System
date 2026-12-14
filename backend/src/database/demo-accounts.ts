import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import dataSource from './data-source.js';

if (process.env.NODE_ENV === 'production') throw new Error('Demo accounts are disabled in production');
const scrypt = promisify(scryptCallback);
const accounts = [
  { email: 'organizer-demo@eventhub.example.invalid', role: 'ORGANIZER' },
  { email: 'admin-demo@eventhub.example.invalid', role: 'ADMIN' },
];
await dataSource.initialize();
try {
  const exists = await dataSource.query('SELECT email FROM users WHERE email = ANY($1)', [accounts.map((account) => account.email)]);
  if (exists.length) throw new Error('Demo accounts already exist; credentials will not be reset automatically');
  const credentials: Array<{ email: string; password: string; role: string }> = [];
  await dataSource.transaction(async (manager) => {
    for (const account of accounts) {
      const password = randomBytes(24).toString('base64url');
      const salt = randomBytes(16);
      const hash = (await scrypt(password, salt, 64)) as Buffer;
      await manager.query('INSERT INTO users(email,display_name,role,password_hash) VALUES ($1,$2,$3,$4)', [account.email, account.role === 'ADMIN' ? 'Demo Admin' : 'Demo Organizer', account.role, `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`]);
      credentials.push({ ...account, password });
    }
  });
  await writeFile('.demo-credentials', credentials.map((entry) => `${entry.role} ${entry.email} ${entry.password}`).join('\n') + '\n', { flag: 'wx', mode: 0o600 });
  console.log('Demo accounts created. Credentials saved to ignored backend/.demo-credentials.');
} finally {
  await dataSource.destroy();
}
