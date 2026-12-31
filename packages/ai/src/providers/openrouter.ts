import { ChatOpenAI } from '@langchain/openai';
import type { LLMProvider, GenerateTextOptions, GenerateTextResult, GenerateStructuredOptions, GenerateStructuredResult } from '../types.js';
import { toLangChainMessages, extractUsage } from './shared.js';
import { aiEnv } from '../config.js';

/**
 * OpenRouter provider — OpenAI-compatible API at a custom baseURL.
 * One API key unlocks many models; pick via OPENROUTER_MODEL (e.g. "openai/gpt-4o-mini").
 */
export class OpenRouterProvider implements LLMProvider {
  readonly name = 'openrouter';
  readonly model: string;

  private readonly apiKey: string;
  private readonly baseURL: string;
  private readonly defaultTemperature: number;

  constructor(apiKey: string, model = aiEnv.OPENROUTER_MODEL, baseURL = aiEnv.OPENROUTER_BASE_URL, defaultTemperature = 0.2) {
    this.apiKey = apiKey;
    this.model = model;
    this.baseURL = baseURL;
    this.defaultTemperature = defaultTemperature;
  }

  /** Sampling params are constructor fields; build per call so overrides apply cleanly. */
  private chat(temperature?: number, maxTokens?: number): ChatOpenAI {
    return new ChatOpenAI({
      model: this.model,
      apiKey: this.apiKey,
      configuration: { baseURL: this.baseURL },
      temperature: temperature ?? this.defaultTemperature,
      ...(maxTokens !== undefined ? { maxTokens } : {}),
      maxRetries: 0,
    });
  }

  async generateText(opts: GenerateTextOptions): Promise<GenerateTextResult> {
    const started = Date.now();
    const message = await this.chat(opts.temperature, opts.maxTokens).invoke(toLangChainMessages(opts.messages));
    const latencyMs = Date.now() - started;
    const usage = extractUsage(message, this.name, this.model, latencyMs, opts.purpose);
    return { text: message.text, usage };
  }

  async generateStructured<T>(opts: GenerateStructuredOptions<T>): Promise<GenerateStructuredResult<T>> {
    const started = Date.now();
    const runnable = this.chat(opts.temperature, opts.maxTokens).withStructuredOutput(opts.schema, { includeRaw: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result = (await runnable.invoke(toLangChainMessages(opts.messages) as any)) as {
      raw: { usage_metadata?: unknown };
      parsed: T;
    };

    const latencyMs = Date.now() - started;
    const usage = extractUsage(result.raw, this.name, this.model, latencyMs, opts.purpose);
    return { data: result.parsed, usage };
  }
}
