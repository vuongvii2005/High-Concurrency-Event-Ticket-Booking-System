import 'dotenv/config';
import type { DataSourceOptions } from 'typeorm';
import { Booking, BookingItem, Event, EventUpdate, Payment, Ticket, TicketType, User } from './entities.js';
import { InitialSchema1765680000000 } from './migrations/1765680000000-InitialSchema.js';
import { TicketCheckIn1797465600000 } from './migrations/1797465600000-TicketCheckIn.js';
import { EventSales1797465601000 } from './migrations/1797465601000-EventSales.js';
import { EventUpdates1797465602000 } from './migrations/1797465602000-EventUpdates.js';

export function databaseOptions(): Extract<DataSourceOptions, { type: 'postgres' }> {
  const password = process.env.DB_PASSWORD;
  const port = Number(process.env.DB_PORT ?? 5432);
  if (!password) throw new Error('DB_PASSWORD is required in the environment or backend/.env');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('DB_PORT must be a valid port');

  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port,
    database: process.env.DB_NAME ?? 'eventhub',
    username: process.env.DB_USER ?? 'eventhub_app',
    password,
    entities: [User, Event, EventUpdate, TicketType, Booking, BookingItem, Payment, Ticket],
    migrations: [InitialSchema1765680000000, TicketCheckIn1797465600000, EventSales1797465601000, EventUpdates1797465602000],
    synchronize: false,
    migrationsRun: false,
  };
}
