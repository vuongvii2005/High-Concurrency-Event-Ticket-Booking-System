import { BadRequestException, Body, CanActivate, ConflictException, Controller, ExecutionContext, Injectable, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { DataSource } from 'typeorm';
import type { Request } from 'express';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
export type Actor = { id: string; role: 'CUSTOMER' | 'ORGANIZER' | 'ADMIN'; email: string };
export type AuthRequest = Request & { actor: Actor };
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid request body');
  return value as Record<string, unknown>;
}

export function stringField(value: unknown, name: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new BadRequestException(`Invalid ${name}`);
  return value.trim();
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DataSource, private readonly jwt: JwtService) {}

  async register(input: unknown) {
    const body = object(input);
    const email = stringField(body.email, 'email', 255).toLowerCase();
    const displayName = stringField(body.displayName, 'displayName', 120);
    const password = stringField(body.password, 'password', 1024);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10) throw new BadRequestException('Invalid email or password (minimum 10 characters)');
    const salt = randomBytes(16);
    const hash = (await scrypt(password, salt, 64)) as Buffer;
    const passwordHash = `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
    try {
      const rows: Actor[] = await this.db.query(
        "INSERT INTO users(email,display_name,role,password_hash) VALUES ($1,$2,'CUSTOMER',$3) RETURNING id,email,role",
        [email, displayName, passwordHash],
      );
      return { user: rows[0], accessToken: await this.jwt.signAsync({ sub: rows[0].id }) };
    } catch (error) {
      if ((error as { code?: string }).code === '23505') throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async login(input: unknown) {
    const body = object(input);
    const email = stringField(body.email, 'email', 255).toLowerCase();
    const password = stringField(body.password, 'password', 1024);
    const rows: Array<Actor & { password_hash: string }> = await this.db.query('SELECT id,email,role,password_hash FROM users WHERE lower(email)=$1', [email]);
    const user = rows[0];
    if (!user) throw new UnauthorizedException('Invalid credentials');
    const [algorithm, saltHex, hashHex] = user.password_hash.split('$');
    if (algorithm !== 'scrypt' || !saltHex || !hashHex) throw new UnauthorizedException('Invalid credentials');
    const expected = Buffer.from(hashHex, 'hex');
    const actual = (await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length)) as Buffer;
    if (expected.length === 0 || !timingSafeEqual(actual, expected)) throw new UnauthorizedException('Invalid credentials');
    return { user: { id: user.id, email: user.email, role: user.role }, accessToken: await this.jwt.signAsync({ sub: user.id }) };
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly db: DataSource, private readonly jwt: JwtService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) throw new UnauthorizedException();
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      const rows: Actor[] = await this.db.query('SELECT id,email,role FROM users WHERE id=$1', [payload.sub]);
      if (!rows[0]) throw new UnauthorizedException();
      request.actor = rows[0];
      return true;
    } catch { throw new UnauthorizedException(); }
  }
}

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('register') register(@Body() body: unknown) { return this.auth.register(body); }
  @Post('login') login(@Body() body: unknown) { return this.auth.login(body); }
}
