export interface SearchOptions {
  /** The search query string. */
  query: string;
  /** Why the search is being run — improves ranking on providers that support it. */
  purpose?: string | undefined;
  /** Max results to return (providers may return fewer). */
  maxResults?: number;
}

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  /** Provider-reported publish date, when available. */
  publishedAt?: string | undefined;
  /** Provider domain attribution, when available. */
  siteName?: string | undefined;
}

export interface SearchResponse {
  results: SearchResultItem[];
}

export interface SearchProvider {
  readonly name: string;
  search(opts: SearchOptions): Promise<SearchResponse>;
}
