import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// Load .env from the package dir first (cwd), then the monorepo root.
// dotenv does not override already-set vars, so the first hit wins.
for (const candidate of ['.env', fileURLToPath(new URL('../../../../.env', import.meta.url))]) {
  if (existsSync(candidate)) loadEnv({ path: candidate });
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),

  GEMINI_API_KEY: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),
  PRIMARY_LLM_PROVIDER: z.enum(['gemini', 'openai']).default('gemini'),
  FALLBACK_LLM_PROVIDER: z.enum(['gemini', 'openai']).default('openai'),
  EMBEDDING_MODEL: z.string().optional().default(''),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 chars'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 chars'),
  ACCESS_TOKEN_TTL: z.string().default('15m'),
  REFRESH_TOKEN_TTL: z.string().default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(10),

  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

  UPLOAD_DIR: z.string().default('./storage/uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(25),

  JOB_CONCURRENCY: z.coerce.number().int().positive().default(2),
  MAX_JOB_ITERATIONS: z.coerce.number().int().positive().default(3),
  MAX_JOB_TOKENS: z.coerce.number().int().positive().default(200_000),
  MAX_JOB_COST_USD: z.coerce.number().positive().default(2),
});

export type Env = z.infer<typeof envSchema>;

function parseTtlToMs(ttl: string): number {
  const match = /^(\d+)([smhd])$/.exec(ttl);
  if (!match) throw new Error(`Invalid TTL format: ${ttl} (expected e.g. 15m, 7d)`);
  const [, amount, unit] = match;
  const multipliers: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Number(amount) * multipliers[unit!]!;
}

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

export const env: Env & { ACCESS_TOKEN_TTL_MS: number; REFRESH_TOKEN_TTL_MS: number } = {
  ...parsed.data,
  ACCESS_TOKEN_TTL_MS: parseTtlToMs(parsed.data.ACCESS_TOKEN_TTL),
  REFRESH_TOKEN_TTL_MS: parseTtlToMs(parsed.data.REFRESH_TOKEN_TTL),
};
