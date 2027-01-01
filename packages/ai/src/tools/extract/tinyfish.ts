import { aiEnv } from '../../config.js';
import { ToolError } from '../errors.js';
import { assertPublicHttpUrl } from './ssrf.js';
import type { ExtractOptions, ExtractProvider, ExtractedPage } from './types.js';

interface TinyFetchResult {
  url?: string;
  final_url?: string;
  title?: string | null;
  description?: string | null;
  text?: string | null;
  published_date?: string | null;
}

interface TinyFetchResponse {
  results?: TinyFetchResult[];
  errors?: { url?: string; code?: string; message?: string }[];
}

/** TinyFish TinyFetch — POST https://api.fetch.tinyfish.ai, markdown output. */
export class TinyFishExtractProvider implements ExtractProvider {
  readonly name = 'tinyfish';
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly timeoutMs: number;
  private readonly maxChars: number;

  constructor(opts: { apiKey?: string | undefined; endpoint?: string | undefined; timeoutMs?: number | undefined; maxChars?: number | undefined } = {}) {
    this.apiKey = opts.apiKey ?? aiEnv.TINYFISH_API_KEY;
    this.endpoint = opts.endpoint ?? aiEnv.TINYFISH_FETCH_URL;
    this.timeoutMs = opts.timeoutMs ?? aiEnv.TOOL_REQUEST_TIMEOUT_MS;
    this.maxChars = opts.maxChars ?? aiEnv.EXTRACT_MAX_CHARS;
    if (!this.apiKey) throw new ToolError('AUTH_FAILED', 'TINYFISH_API_KEY is not configured');
  }

  async extract(opts: ExtractOptions): Promise<ExtractedPage> {
    // Cheap pre-check; TinyFetch enforces SSRF server-side as well.
    await assertPublicHttpUrl(opts.url);

    let res: Response;
    try {
      res = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'X-API-Key': this.apiKey, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          urls: [opts.url],
          format: 'markdown',
          purpose: opts.purpose,
          per_url_timeout_ms: Math.min(this.timeoutMs, 60_000),
        }),
        signal: AbortSignal.timeout(this.timeoutMs + 5_000),
      });
    } catch (err) {
      throw new ToolError('FETCH_FAILED', `tinyfish fetch request failed: ${err instanceof Error ? err.message : String(err)}`, { retryable: true, cause: err });
    }

    if (res.status === 401 || res.status === 403) throw new ToolError('AUTH_FAILED', `tinyfish auth failed (${res.status})`);
    if (res.status === 429) throw new ToolError('RATE_LIMITED', 'tinyfish rate limited', { retryable: true });
    if (!res.ok) throw new ToolError('FETCH_FAILED', `tinyfish fetch failed (${res.status})`, { retryable: res.status >= 500 });

    const body = (await res.json()) as TinyFetchResponse;
    const result = body.results?.[0];
    const urlError = body.errors?.find((e) => !e.url || e.url === opts.url) ?? body.errors?.[0];

    if (!result || !result.text) {
      throw new ToolError('FETCH_FAILED', `tinyfish could not extract ${opts.url}: ${urlError?.message ?? urlError?.code ?? 'no content'}`, { retryable: false });
    }

    const truncated = result.text.length > this.maxChars;
    return {
      url: result.url ?? opts.url,
      finalUrl: result.final_url,
      title: result.title ?? undefined,
      description: result.description ?? undefined,
      text: truncated ? result.text.slice(0, this.maxChars) : result.text,
      truncated,
    };
  }
}
