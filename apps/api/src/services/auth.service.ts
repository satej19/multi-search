import bcrypt from 'bcryptjs';
import { db } from '@multi-research/db';
import { env } from '../config/env.js';
import { Errors } from '../lib/errors.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../lib/jwt.js';
import type { RegisterInput, LoginInput } from '../schemas/auth.js';

export interface PublicUser {
  id: number;
  email: string;
  name: string | null;
  createdAt: Date;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

function toPublicUser(row: { id: number; email: string; name: string | null; createdAt: Date }): PublicUser {
  return { id: row.id, email: row.email, name: row.name, createdAt: row.createdAt };
}

export async function register(input: RegisterInput): Promise<PublicUser> {
  const existing = await db.orm.public.User
    .where((u) => u.email.eq(input.email))
    .first();
  if (existing) throw Errors.conflict('An account with this email already exists');

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  const user = await db.orm.public.User.create({
    email: input.email,
    passwordHash,
    ...(input.name !== undefined ? { name: input.name } : {}),
  });

  return toPublicUser(user);
}

export async function login(input: LoginInput): Promise<PublicUser> {
  const user = await db.orm.public.User
    .where((u) => u.email.eq(input.email))
    .first();

  // Always run a hash comparison to reduce user-enumeration timing signal.
  const hash = user?.passwordHash ?? '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const matches = await bcrypt.compare(input.password, hash);

  if (!user || !matches) throw Errors.unauthorized('Invalid email or password');

  return toPublicUser(user);
}

export async function getUserById(userId: number): Promise<PublicUser | null> {
  const user = await db.orm.public.User.first({ id: userId });
  return user ? toPublicUser(user) : null;
}

export async function issueTokenPair(user: PublicUser): Promise<TokenPair> {
  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken(user.id, user.email),
    signRefreshToken(user.id),
  ]);
  return { accessToken, refreshToken };
}

export async function refreshTokens(refreshToken: string): Promise<{ user: PublicUser; tokens: TokenPair }> {
  const payload = await verifyRefreshToken(refreshToken);
  const userId = Number(payload.sub);

  const user = await getUserById(userId);
  if (!user) throw Errors.unauthorized('Account no longer exists');

  const tokens = await issueTokenPair(user);
  return { user, tokens };
}
