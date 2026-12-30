import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { verifyAccessToken } from '../lib/jwt.js';
import { Errors } from '../lib/errors.js';
import { ACCESS_COOKIE } from '../lib/cookies.js';
import type { AuthUser } from '../types/express.js';

export function getAuthUser(req: Request): AuthUser {
  if (!req.user) throw new Error('getAuthUser called on unauthenticated request');
  return req.user;
}

export const requireAuth: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (!token) throw Errors.unauthorized();

    const payload = await verifyAccessToken(token);
    req.user = { userId: Number(payload.sub), email: payload.email };
    next();
  } catch (err) {
    next(err);
  }
};

/** Optional auth — attaches req.user when a valid token is present, never rejects. */
export const optionalAuth: RequestHandler = async (
  req: Request,
  _res: Response,
  next: NextFunction,
) => {
  try {
    const token = req.cookies?.[ACCESS_COOKIE];
    if (token) {
      const payload = await verifyAccessToken(token);
      req.user = { userId: Number(payload.sub), email: payload.email };
    }
  } catch {
    // invalid/expired token on an optional route is not an error
  }
  next();
};
