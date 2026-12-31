import { HumanMessage, SystemMessage, AIMessage } from '@langchain/core/messages';
import type { BaseMessage } from '@langchain/core/messages';
import type { ChatMessage, TokenUsage } from '../types.js';

export function toLangChainMessages(messages: ChatMessage[]): BaseMessage[] {
  return messages.map((m) => {
    switch (m.role) {
      case 'system':
        return new SystemMessage(m.content);
      case 'assistant':
        return new AIMessage(m.content);
      default:
        return new HumanMessage(m.content);
    }
  });
}

interface UsageMetadata {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
}

/** Extract token usage from a LangChain AIMessage (or its chunk). */
export function extractUsage(
  message: { usage_metadata?: unknown } | undefined,
  provider: string,
  model: string,
  latencyMs: number,
  purpose?: string,
): TokenUsage {
  const meta = (message?.usage_metadata ?? {}) as UsageMetadata;
  const inputTokens = meta.input_tokens ?? 0;
  const outputTokens = meta.output_tokens ?? 0;
  const totalTokens = meta.total_tokens ?? inputTokens + outputTokens;
  const costUsd = estimateCostUsd(provider, model, inputTokens, outputTokens);
  return {
    provider,
    model,
    inputTokens,
    outputTokens,
    totalTokens,
    latencyMs,
    ...(costUsd !== undefined ? { costUsd } : {}),
    ...(purpose !== undefined ? { purpose } : {}),
  };
}

/** USD per 1M tokens [input, output]. Unknown models → undefined cost. */
const PRICE_PER_MILLION: Record<string, readonly [number, number]> = {
  'gemini-3.5-flash-lite': [0.1, 0.4], // verify against current Google pricing
  'gemini-3.5-flash': [0.3, 2.5],
  'gemini-2.5-pro': [1.25, 10],
  'openai/gpt-4o-mini': [0.15, 0.6],
  'openai/gpt-4o': [2.5, 10],
  'openai/gpt-5-mini': [0.25, 2],
  'google/gemini-2.0-flash-001': [0.1, 0.4],
  'google/gemini-2.5-flash': [0.3, 2.5],
};

export function estimateCostUsd(provider: string, model: string, inputTokens: number, outputTokens: number): number | undefined {
  const prices = PRICE_PER_MILLION[model] ?? PRICE_PER_MILLION[`${provider}/${model}`];
  if (!prices) return undefined;
  const [inPrice, outPrice] = prices;
  return (inputTokens * inPrice + outputTokens * outPrice) / 1_000_000;
}
