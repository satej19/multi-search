import type { LLMProvider } from '../types.js';
import { aiEnv } from '../config.js';
import { GeminiProvider } from './gemini.js';
import { OpenRouterProvider } from './openrouter.js';
import { LLMClient } from './client.js';
import type { UsageRecorder } from '../types.js';

export type ProviderName = 'gemini' | 'openrouter';

function buildProvider(name: ProviderName): LLMProvider | null {
  switch (name) {
    case 'gemini':
      return aiEnv.GEMINI_API_KEY ? new GeminiProvider(aiEnv.GEMINI_API_KEY) : null;
    case 'openrouter':
      return aiEnv.OPENROUTER_API_KEY ? new OpenRouterProvider(aiEnv.OPENROUTER_API_KEY) : null;
  }
}

export interface CreateLLMClientOptions {
  /** Override provider order; defaults to [primary, fallback] from env. */
  order?: ProviderName[];
  recordUsage?: UsageRecorder;
  timeoutMs?: number;
  maxRetries?: number;
}

/**
 * Build the resilient LLM client: primary provider first, fallback second.
 * Providers without API keys are skipped; throws if none are configured.
 */
export function createLLMClient(opts: CreateLLMClientOptions = {}): LLMClient {
  const order = opts.order ?? [aiEnv.PRIMARY_LLM_PROVIDER, aiEnv.FALLBACK_LLM_PROVIDER];
  const providers = order
    .map(buildProvider)
    .filter((p): p is LLMProvider => p !== null);

  if (providers.length === 0) {
    throw new Error('No LLM provider configured — set GEMINI_API_KEY and/or OPENROUTER_API_KEY');
  }

  return new LLMClient({
    providers,
    ...(opts.recordUsage ? { recordUsage: opts.recordUsage } : {}),
    ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
    ...(opts.maxRetries !== undefined ? { maxRetries: opts.maxRetries } : {}),
  });
}

export { GeminiProvider, OpenRouterProvider };
export type { LLMProvider, UsageRecorder } from '../types.js';
export { LLMError } from '../errors.js';
export type { LLMErrorCode } from '../errors.js';
