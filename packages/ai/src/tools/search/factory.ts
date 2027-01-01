import { aiEnv } from '../../config.js';
import type { SearchProvider } from './types.js';
import { TinyFishSearchProvider } from './tinyfish.js';

export type SearchProviderName = 'tinyfish';

export interface CreateSearchProviderOptions {
  provider?: SearchProviderName;
  apiKey?: string;
  timeoutMs?: number;
}

/**
 * Builds the configured search provider. Currently TinyFish only —
 * the interface keeps the door open for a second provider/fallback later.
 */
export function createSearchProvider(opts: CreateSearchProviderOptions = {}): SearchProvider {
  const name = opts.provider ?? aiEnv.SEARCH_PROVIDER;
  switch (name) {
    case 'tinyfish':
      return new TinyFishSearchProvider({ apiKey: opts.apiKey, timeoutMs: opts.timeoutMs });
    default:
      throw new Error(`Unknown search provider: ${name}`);
  }
}
