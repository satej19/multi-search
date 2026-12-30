import { SignJWT, jwtVerify, type JWTPayload } from 'jose';
import { env } from '../config/env.js';
import { Errors } from './errors.js';

export interface AccessTokenPayload extends JWTPayload {
  sub: string;
  email: string;
}

export interface RefreshTokenPayload extends JWTPayload {
  sub: string;
  type: 'refresh';
}

const accessKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const refreshKey = new TextEncoder().encode(env.JWT_REFRESH_SECRET);

export async function signAccessToken(userId: number, email: string): Promise<string> {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(env.ACCESS_TOKEN_TTL)
    .sign(accessKey);
}

export async function signRefreshToken(userId: number): Promise<string> {
  return new SignJWT({ type: 'refresh' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(env.REFRESH_TOKEN_TTL)
    .sign(refreshKey);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload> {
  try {
    const { payload } = await jwtVerify(token, accessKey, { algorithms: ['HS256'] });
    if (!payload.sub || !payload.email) throw new Error('missing claims');
    return payload as AccessTokenPayload;
  } catch {
    throw Errors.unauthorized('Invalid or expired access token');
  }
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
  try {
    const { payload } = await jwtVerify(token, refreshKey, { algorithms: ['HS256'] });
    if (!payload.sub || payload.type !== 'refresh') throw new Error('missing claims');
    return payload as RefreshTokenPayload;
  } catch {
    throw Errors.unauthorized('Invalid or expired refresh token');
  }
}
