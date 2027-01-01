import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// packages/ai/src/config.ts → repo root is three levels up.
// cwd .env wins first (dotenv never overrides already-set vars).
for (const candidate of [
  '.env',
  fileURLToPath(new URL('../../../apps/api/.env', import.meta.url)),
  fileURLToPath(new URL('../../../.env', import.meta.url)),
]) {
  if (existsSync(candidate)) loadEnv({ path: candidate });
}

const aiEnvSchema = z.object({
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_BASE_URL: z.string().url().default('https://openrouter.ai/api/v1'),
  OPENROUTER_MODEL: z.string().default('openai/gpt-4o-mini'),
  PRIMARY_LLM_PROVIDER: z.enum(['gemini', 'openrouter']).default('gemini'),
  FALLBACK_LLM_PROVIDER: z.enum(['gemini', 'openrouter']).default('openrouter'),
  LLM_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
  LLM_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  // Phase 4 — web research tools
  TINYFISH_API_KEY: z.string().optional().default(''),
  TINYFISH_SEARCH_URL: z.string().url().default('https://api.search.tinyfish.ai'),
  TINYFISH_FETCH_URL: z.string().url().default('https://api.fetch.tinyfish.ai'),
  SEARCH_PROVIDER: z.enum(['tinyfish']).default('tinyfish'),
  EXTRACT_PROVIDER: z.enum(['tinyfish']).default('tinyfish'),
  TOOL_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(45_000),
  SEARCH_MAX_RESULTS: z.coerce.number().int().min(1).max(20).default(8),
  EXTRACT_MAX_CHARS: z.coerce.number().int().positive().default(30_000),
  EXTRACT_CONTEXT_CHARS: z.coerce.number().int().positive().default(6_000),

  // Phase 4 — research agent budgets
  RESEARCH_MAX_SEARCHES: z.coerce.number().int().min(0).default(6),
  RESEARCH_MAX_FETCHES: z.coerce.number().int().min(0).default(6),
  RESEARCH_MAX_ITERATIONS: z.coerce.number().int().min(1).default(8),
  RESEARCH_MAX_TOKENS: z.coerce.number().int().min(0).default(60_000),
});

export type AiEnv = z.infer<typeof aiEnvSchema>;

const parsed = aiEnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid AI package environment:', parsed.error.issues);
  process.exit(1);
}

export const aiEnv: AiEnv = parsed.data;
