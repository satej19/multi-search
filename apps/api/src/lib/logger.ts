import { pino, type Logger } from 'pino';
import { env } from '../config/env.js';

const redact = {
  paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.passwordHash', '*.token'],
  censor: '[REDACTED]',
};

export function createLogger(service: string): Logger {
  return pino({ level: env.LOG_LEVEL, base: { service }, redact });
}

export const logger = createLogger('api');
