import { aiEnv } from '../../config.js';
import { ToolError } from '../errors.js';
import type { SearchOptions, SearchProvider, SearchResponse, SearchResultItem } from './types.js';

interface TinyFishSearchResult {
  position?: number;
  title?: string;
  url?: string;
  snippet?: string;
  site_name?: string;
  date?: string;
}

interface TinyFishSearchResponse {
  query?: string;
  results?: TinyFishSearchResult[];
  total_results?: number;
  error?: { code?: string; message?: string };
}

function classifyStatus(status: number, provider: string): ToolError {
  if (status === 401 || status === 403) return new ToolError('AUTH_FAILED', `${provider} auth failed (${status})`);
  if (status === 429) return new ToolError('RATE_LIMITED', `${provider} rate limited`, { retryable: true });
  if (status >= 500) return new ToolError('SEARCH_UNAVAILABLE', `${provider} unavailable (${status})`, { retryable: true });
  return new ToolError('BAD_REQUEST', `${provider} bad request (${status})`);
}

/** TinyFish TinySearch — GET https://api.search.tinyfish.ai (X-API-Key). */
export class TinyFishSearchProvider implements SearchProvider {
  readonly name = 'tinyfish';
  private readonly apiKey: string;
  private readonly endpoint: string;
  private readonly timeoutMs: number;

  constructor(opts: { apiKey?: string | undefined; endpoint?: string | undefined; timeoutMs?: number | undefined } = {}) {
    this.apiKey = opts.apiKey ?? aiEnv.TINYFISH_API_KEY;
    this.endpoint = opts.endpoint ?? aiEnv.TINYFISH_SEARCH_URL;
    this.timeoutMs = opts.timeoutMs ?? aiEnv.TOOL_REQUEST_TIMEOUT_MS;
    if (!this.apiKey) throw new ToolError('AUTH_FAILED', 'TINYFISH_API_KEY is not configured');
  }

  async search(opts: SearchOptions): Promise<SearchResponse> {
    const url = new URL(this.endpoint);
    url.searchParams.set('query', opts.query);
    if (opts.purpose) url.searchParams.set('purpose', opts.purpose);

    let res: Response;
    try {
      res = await fetch(url, {
        headers: { 'X-API-Key': this.apiKey, accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new ToolError('SEARCH_UNAVAILABLE', `tinyfish search request failed: ${err instanceof Error ? err.message : String(err)}`, { retryable: true, cause: err });
    }

    if (!res.ok) throw classifyStatus(res.status, 'tinyfish');

    const body = (await res.json()) as TinyFishSearchResponse;
    if (body.error) {
      throw new ToolError('SEARCH_UNAVAILABLE', `tinyfish search error: ${body.error.message ?? body.error.code ?? 'unknown'}`, { retryable: true });
    }

    const max = opts.maxResults ?? aiEnv.SEARCH_MAX_RESULTS;
    const results: SearchResultItem[] = (body.results ?? [])
      .filter((r): r is TinyFishSearchResult & { url: string; title: string } => Boolean(r.url && r.title))
      .slice(0, max)
      .map((r) => ({
        title: r.title,
        url: r.url,
        snippet: r.snippet ?? '',
        publishedAt: r.date,
        siteName: r.site_name,
      }));

    return { results };
  }
}
