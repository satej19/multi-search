import type { LLMClient } from '../providers/client.js';
import type { SearchProvider } from '../tools/search/types.js';
import type { ExtractProvider } from '../tools/extract/types.js';

/** Dependencies injected into every orchestration node. */
export interface GraphContext {
  llm: LLMClient;
  search: SearchProvider;
  extract: ExtractProvider;
}
