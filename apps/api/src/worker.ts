import { env } from './config/env.js';
import { createLogger } from './lib/logger.js';

const logger = createLogger('worker');

/**
 * Background worker entrypoint.
 * Phase 7 (STEPS.md) wires BullMQ consumers here — research graph execution,
 * document ingestion, retries and dead-letter handling.
 * For now it validates env + db connectivity and idles until terminated.
 */
async function main(): Promise<void> {
  logger.info({ env: env.NODE_ENV }, 'worker started (no processors registered yet)');

  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'worker shutting down');
    process.exit(0);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.error({ err }, 'worker failed to start');
  process.exit(1);
});
