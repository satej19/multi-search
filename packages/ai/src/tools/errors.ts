export type ToolErrorCode =
  | 'SEARCH_UNAVAILABLE'
  | 'FETCH_FAILED'
  | 'URL_BLOCKED'
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'AUTH_FAILED'
  | 'BAD_REQUEST';

export class ToolError extends Error {
  readonly code: ToolErrorCode;
  readonly retryable: boolean;
  readonly cause: unknown;

  constructor(code: ToolErrorCode, message: string, opts: { retryable?: boolean; cause?: unknown } = {}) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
    this.retryable = opts.retryable ?? false;
    this.cause = opts.cause;
  }
}
