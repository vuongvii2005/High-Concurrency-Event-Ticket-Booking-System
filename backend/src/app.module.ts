import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './database/config.js';
import { JwtModule } from '@nestjs/jwt';
import { AuthController, AuthGuard, AuthService } from './auth.js';
import { EventsController, EventsService } from './events.js';
import { BookingsController, BookingsService } from './bookings.js';

if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is required in backend/.env');

@Module({
  imports: [TypeOrmModule.forRoot(databaseOptions()), JwtModule.register({ secret: process.env.JWT_SECRET, signOptions: { expiresIn: '12h' } })],
  controllers: [AppController, AuthController, EventsController, BookingsController],
  providers: [AppService, AuthService, AuthGuard, EventsService, BookingsService],
})
export class AppModule {}
