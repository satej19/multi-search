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
