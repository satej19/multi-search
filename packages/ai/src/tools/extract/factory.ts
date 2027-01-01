import { aiEnv } from '../../config.js';
import type { ExtractProvider } from './types.js';
import { TinyFishExtractProvider } from './tinyfish.js';

export type ExtractProviderName = 'tinyfish';

export interface CreateExtractProviderOptions {
  provider?: ExtractProviderName;
  apiKey?: string;
  timeoutMs?: number;
  maxChars?: number;
}

export function createExtractProvider(opts: CreateExtractProviderOptions = {}): ExtractProvider {
  const name = opts.provider ?? aiEnv.EXTRACT_PROVIDER;
  switch (name) {
    case 'tinyfish':
      return new TinyFishExtractProvider({ apiKey: opts.apiKey, timeoutMs: opts.timeoutMs, maxChars: opts.maxChars });
    default:
      throw new Error(`Unknown extract provider: ${name}`);
  }
}
