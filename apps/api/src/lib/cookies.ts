import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const ACCESS_COOKIE = 'mrai_at';
export const REFRESH_COOKIE = 'mrai_rt';

function baseOptions(maxAgeMs: number): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie(ACCESS_COOKIE, accessToken, baseOptions(env.ACCESS_TOKEN_TTL_MS));
  res.cookie(REFRESH_COOKIE, refreshToken, baseOptions(env.REFRESH_TOKEN_TTL_MS));
}

export function clearAuthCookies(res: Response): void {
  const opts: CookieOptions = { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', path: '/' };
  res.clearCookie(ACCESS_COOKIE, opts);
  res.clearCookie(REFRESH_COOKIE, opts);
}
