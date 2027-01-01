export {
  createLLMClient,
  GeminiProvider,
  OpenRouterProvider,
} from './providers/factory.js';
export type { CreateLLMClientOptions, ProviderName } from './providers/factory.js';
export { LLMClient } from './providers/client.js';
export { LLMError } from './errors.js';
export type { LLMErrorCode } from './errors.js';
export type {
  ChatMessage,
  GenerateTextOptions,
  GenerateTextResult,
  GenerateStructuredOptions,
  GenerateStructuredResult,
  LLMProvider,
  TokenUsage,
  UsageRecorder,
} from './types.js';
export { aiEnv } from './config.js';
export type { AiEnv } from './config.js';

// Phase 4 — research tools
export { ToolError } from './tools/errors.js';
export type { ToolErrorCode } from './tools/errors.js';
export { createSearchProvider } from './tools/search/factory.js';
export type { SearchProviderName, CreateSearchProviderOptions } from './tools/search/factory.js';
export type {
  SearchOptions,
  SearchProvider,
  SearchResponse,
  SearchResultItem,
} from './tools/search/types.js';
export { TinyFishSearchProvider } from './tools/search/tinyfish.js';
export { createExtractProvider } from './tools/extract/factory.js';
export type { ExtractProviderName, CreateExtractProviderOptions } from './tools/extract/factory.js';
export type { ExtractOptions, ExtractProvider, ExtractedPage } from './tools/extract/types.js';
export { TinyFishExtractProvider } from './tools/extract/tinyfish.js';
export { assertPublicHttpUrl } from './tools/extract/ssrf.js';

// Phase 4 — evidence schemas + baseline research agent
export {
  normalizeUrl,
  EvidenceSchema,
  FindingSchema,
  ResearchSourceSchema,
  ResearchResultSchema,
} from './schemas/evidence.js';
export type { Evidence, Finding, ResearchSource, ResearchResult } from './schemas/evidence.js';
export { runResearch } from './agents/researchAgent.js';
export type { ResearchBudgets, ResearchOptions } from './agents/researchAgent.js';
export { AgentRoleSchema } from './agents/schemas.js';
export type { AgentRole, AgentStep, AgentAnswer } from './agents/schemas.js';

// Phase 5 — LangGraph orchestration
export { createResearchGraph } from './orchestration/graph.js';
export type { ResearchGraph } from './orchestration/graph.js';
export { ResearchGraphState } from './orchestration/state.js';
export type {
  ResearchGraphStateType,
  Subtask,
  Plan,
  ReportDraft,
  DashboardSpec,
  GraphBudgets,
  IdentifiedFinding,
} from './orchestration/state.js';
export type { GraphContext } from './orchestration/context.js';
