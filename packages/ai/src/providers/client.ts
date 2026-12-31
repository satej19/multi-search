import type {
  LLMProvider,
  GenerateTextOptions,
  GenerateTextResult,
  GenerateStructuredOptions,
  GenerateStructuredResult,
  UsageRecorder,
} from '../types.js';
import { LLMError } from '../errors.js';
import { aiEnv } from '../config.js';

function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
}

function classifyError(err: unknown, provider: string): LLMError {
  if (err instanceof LLMError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const status = (err as { status?: number; statusCode?: number })?.status
    ?? (err as { statusCode?: number })?.statusCode;

  if (isAbortError(err)) return new LLMError('TIMEOUT', `${provider} request timed out`, { provider, retryable: true, cause: err });
  if (status === 429) return new LLMError('RATE_LIMITED', `${provider} rate limited`, { provider, retryable: true, cause: err });
  if (status === 401 || status === 403) return new LLMError('AUTH_FAILED', `${provider} auth failed`, { provider, retryable: false, cause: err });
  if (typeof status === 'number' && status >= 500) return new LLMError('PROVIDER_UNAVAILABLE', `${provider} unavailable (${status})`, { provider, retryable: true, cause: err });
  if (/parse|json|schema|validation/i.test(message)) return new LLMError('PARSE_FAILED', `${provider} output parse failed: ${message}`, { provider, retryable: true, cause: err });
  return new LLMError('PROVIDER_UNAVAILABLE', `${provider} call failed: ${message}`, { provider, retryable: true, cause: err });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export interface LLMClientOptions {
  providers: LLMProvider[];
  timeoutMs?: number;
  maxRetries?: number;
  recordUsage?: UsageRecorder;
}

/**
 * Provider-chain client: tries each provider in order per call.
 * Per attempt: timeout → retries with backoff → next provider.
 * Every attempt (incl. failures that produced usage) is recorded.
 */
export class LLMClient {
  private readonly providers: LLMProvider[];
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly recordUsage: UsageRecorder | undefined;

  constructor(opts: LLMClientOptions) {
    if (opts.providers.length === 0) throw new Error('LLMClient requires at least one provider');
    this.providers = opts.providers;
    this.timeoutMs = opts.timeoutMs ?? aiEnv.LLM_REQUEST_TIMEOUT_MS;
    this.maxRetries = opts.maxRetries ?? aiEnv.LLM_MAX_RETRIES;
    this.recordUsage = opts.recordUsage;
  }

  private async withTimeout<T>(fn: () => Promise<T>, provider: string): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new LLMError('TIMEOUT', `${provider} request timed out after ${this.timeoutMs}ms`, { provider, retryable: true })), this.timeoutMs);
    });
    try {
      return await Promise.race([fn(), timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async attempt<T>(
    provider: LLMProvider,
    fn: (p: LLMProvider) => Promise<{ data: T; usage: import('../types.js').TokenUsage }>,
  ): Promise<{ data: T; usage: import('../types.js').TokenUsage }> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await this.withTimeout(() => fn(provider), provider.name);
      } catch (err) {
        lastError = err;
        const llmErr = classifyError(err, provider.name);
        const isLast = attempt === this.maxRetries;
        if (isLast || !llmErr.retryable) throw llmErr;
        await sleep(500 * 2 ** attempt); // 500ms, 1s, 2s...
      }
    }
    throw classifyError(lastError, provider.name);
  }

  private async call<T>(
    invoke: (p: LLMProvider) => Promise<{ data: T; usage: import('../types.js').TokenUsage }>,
  ): Promise<{ data: T; usage: import('../types.js').TokenUsage }> {
    const errors: LLMError[] = [];
    for (const provider of this.providers) {
      try {
        const result = await this.attempt(provider, invoke);
        if (this.recordUsage) await this.recordUsage(result.usage);
        return result;
      } catch (err) {
        errors.push(err instanceof LLMError ? err : classifyError(err, provider.name));
      }
    }
    throw new LLMError('ALL_PROVIDERS_FAILED', `All providers failed: ${errors.map((e) => `${e.provider}:${e.code}`).join(', ')}`, {
      retryable: false,
      cause: errors,
    });
  }

  generateText(opts: GenerateTextOptions): Promise<GenerateTextResult> {
    return this.call<GenerateTextResult>((p) =>
      p.generateText(opts).then((r) => ({ data: r, usage: r.usage })),
    ).then((r) => r.data);
  }

  generateStructured<T>(opts: GenerateStructuredOptions<T>): Promise<GenerateStructuredResult<T>> {
    return this.call<GenerateStructuredResult<T>>((p) =>
      p.generateStructured(opts).then((r) => ({ data: r, usage: r.usage })),
    ).then((r) => r.data);
  }
}
