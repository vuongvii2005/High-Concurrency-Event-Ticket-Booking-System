import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { databaseOptions } from './config.js';

config({ path: '.env.migration' });
const username = process.env.DB_MIGRATION_USER;
const password = process.env.DB_MIGRATION_PASSWORD;
if (!username || !password) throw new Error('DB_MIGRATION_USER and DB_MIGRATION_PASSWORD are required in backend/.env.migration');

export default new DataSource({ ...databaseOptions(), username, password });
