import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import type { LLMProvider, GenerateTextOptions, GenerateTextResult, GenerateStructuredOptions, GenerateStructuredResult } from '../types.js';
import { toLangChainMessages, extractUsage } from './shared.js';
import { aiEnv } from '../config.js';

export class GeminiProvider implements LLMProvider {
  readonly name = 'gemini';
  readonly model: string;

  private readonly apiKey: string;
  private readonly defaultTemperature: number;

  constructor(apiKey: string, model = aiEnv.GEMINI_MODEL, defaultTemperature = 0.2) {
    this.apiKey = apiKey;
    this.model = model;
    this.defaultTemperature = defaultTemperature;
  }

  /** Gemini exposes sampling params as model fields, not call options — build per call. */
  private chat(temperature?: number, maxTokens?: number): ChatGoogleGenerativeAI {
    return new ChatGoogleGenerativeAI({
      model: this.model,
      apiKey: this.apiKey,
      temperature: temperature ?? this.defaultTemperature,
      ...(maxTokens !== undefined ? { maxOutputTokens: maxTokens } : {}),
      maxRetries: 0, // retries/fallback handled by the client layer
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
