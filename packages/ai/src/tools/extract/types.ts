export interface ExtractOptions {
  url: string;
  /** Why the page is being fetched — forwarded to providers that accept it. */
  purpose?: string | undefined;
}

export interface ExtractedPage {
  /** Requested URL. */
  url: string;
  /** URL after redirects, when the provider reports it. */
  finalUrl?: string | undefined;
  title?: string | undefined;
  description?: string | undefined;
  /** Extracted main content as clean markdown. */
  text: string;
  /** Truncated for storage/LLM context — full text may be longer upstream. */
  truncated: boolean;
}

export interface ExtractProvider {
  readonly name: string;
  extract(opts: ExtractOptions): Promise<ExtractedPage>;
}
