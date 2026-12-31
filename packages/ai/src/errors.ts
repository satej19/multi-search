export type LLMErrorCode =
  | 'PROVIDER_UNAVAILABLE'
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'AUTH_FAILED'
  | 'BAD_REQUEST'
  | 'PARSE_FAILED'
  | 'ALL_PROVIDERS_FAILED';

export class LLMError extends Error {
  readonly code: LLMErrorCode;
  readonly provider: string | undefined;
  readonly retryable: boolean;
  readonly cause: unknown;

  constructor(code: LLMErrorCode, message: string, opts: { provider?: string; retryable?: boolean; cause?: unknown } = {}) {
    super(message);
    this.name = 'LLMError';
    this.code = code;
    this.provider = opts.provider;
    this.retryable = opts.retryable ?? false;
    this.cause = opts.cause;
  }
}
