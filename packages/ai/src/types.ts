import type { z } from 'zod';

/** Provider-agnostic chat message. */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TokenUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  /** Estimated USD cost; undefined when no price is configured for the model. */
  costUsd?: number;
  /** Call purpose tag (planner, web_research, ...) for cost attribution. */
  purpose?: string;
}

export interface GenerateTextOptions {
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  purpose?: string;
}

export interface GenerateTextResult {
  text: string;
  usage: TokenUsage;
}

export interface GenerateStructuredOptions<T> {
  messages: ChatMessage[];
  /** Zod schema the model output must satisfy. */
  schema: z.ZodType<T>;
  schemaName?: string;
  temperature?: number;
  maxTokens?: number;
  purpose?: string;
}

export interface GenerateStructuredResult<T> {
  data: T;
  usage: TokenUsage;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generateText(opts: GenerateTextOptions): Promise<GenerateTextResult>;
  generateStructured<T>(opts: GenerateStructuredOptions<T>): Promise<GenerateStructuredResult<T>>;
}

/** Receives one TokenUsage record per LLM call (success or failure-attempt). */
export type UsageRecorder = (usage: TokenUsage) => void | Promise<void>;
