import type { Request, Response, NextFunction } from 'express';
import { AppError, Errors } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      meta: { requestId: req.id, timestamp: new Date().toISOString() },
    });
    return;
  }

  logger.error({ err, requestId: req.id, method: req.method, path: req.path }, 'unhandled error');

  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    meta: { requestId: req.id, timestamp: new Date().toISOString() },
  });
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(Errors.notFound(`Route ${req.method} ${req.path} not found`));
}
