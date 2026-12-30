import type { Response } from 'express';
import type { ErrorCode } from './errors.js';

export interface ApiMeta {
  requestId?: string;
  timestamp?: string;
  [key: string]: unknown;
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiFailure {
  success: false;
  error: {
    code: ErrorCode | string;
    message: string;
    details?: unknown;
  };
  meta?: ApiMeta;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export function sendOk<T>(res: Response, data: T, meta?: ApiMeta, status = 200): void {
  const body: ApiSuccess<T> = { success: true, data };
  if (meta) body.meta = meta;
  res.status(status).json(body);
}

export function sendCreated<T>(res: Response, data: T, meta?: ApiMeta): void {
  sendOk(res, data, meta, 201);
}

export function sendNoContent(res: Response): void {
  res.status(204).end();
}

export function buildMeta(req: { id?: unknown }): ApiMeta {
  const meta: ApiMeta = { timestamp: new Date().toISOString() };
  if (req.id !== undefined) meta.requestId = String(req.id);
  return meta;
}
