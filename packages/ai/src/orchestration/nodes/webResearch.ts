import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';
import { normalizeUrl, type ResearchSource } from '../../schemas/evidence.js';
import { aiEnv } from '../../config.js';
import { ToolError } from '../../tools/errors.js';

const MAX_FETCHES_PER_SUBTASK = 3;
const EXCERPT_CHARS = 6_000;

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…[truncated]` : text;
}

/**
 * Executes one web_research subtask (Send-dispatched):
 * search → fetch top results → collect sources + page excerpts into state.
 * Respects shared budgets via state counters.
 */
export function createWebResearchNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    const sub = state.activeSubtask;
    if (!sub) return {};

    const sources: ResearchSource[] = [];
    const pageExcerpts: { url: string; text: string }[] = [];
    const errors: { node: string; message: string; at: string }[] = [];
    let searchesUsed = 0;
    let fetchesUsed = 0;

    const budgetLeft = (kind: 'searches' | 'fetches') => {
      const used = kind === 'searches' ? state.searchesUsed + searchesUsed : state.fetchesUsed + fetchesUsed;
      const cap = kind === 'searches' ? state.budgets.maxSearches : state.budgets.maxFetches;
      return used < cap;
    };

    // 1–2 searches: the subtask instructions are the primary query.
    const queries = [sub.instructions];
    for (const q of queries) {
      if (!budgetLeft('searches')) break;
      searchesUsed++;
      try {
        const res = await ctx.search.search({ query: q, purpose: sub.title, maxResults: aiEnv.SEARCH_MAX_RESULTS });
        for (const r of res.results) {
          sources.push({
            url: r.url,
            normalizedUrl: normalizeUrl(r.url),
            title: r.title,
            snippet: r.snippet,
            siteName: r.siteName,
            publishedAt: r.publishedAt,
            extracted: false,
          });
        }
        // Fetch top results while budget remains.
        for (const r of res.results.slice(0, MAX_FETCHES_PER_SUBTASK)) {
          if (!budgetLeft('fetches')) break;
          fetchesUsed++;
          try {
            const page = await ctx.extract.extract({ url: r.url, purpose: sub.title });
            const normalized = normalizeUrl(page.finalUrl ?? page.url);
            const existing = sources.find((s) => s.normalizedUrl === normalized);
            if (existing) {
              existing.extracted = true;
              existing.title = page.title ?? existing.title;
            } else {
              sources.push({
                url: page.url,
                normalizedUrl: normalized,
                title: page.title,
                snippet: page.description,
                extracted: true,
              });
            }
            pageExcerpts.push({ url: normalized, text: truncate(page.text, EXCERPT_CHARS) });
          } catch (err) {
            errors.push({
              node: 'webResearch',
              message: `fetch ${r.url}: ${err instanceof ToolError ? `${err.code} ${err.message}` : String(err)}`,
              at: new Date().toISOString(),
            });
          }
        }
      } catch (err) {
        errors.push({
          node: 'webResearch',
          message: `search "${q}": ${err instanceof Error ? err.message : String(err)}`,
          at: new Date().toISOString(),
        });
      }
    }

    return { sources, pageExcerpts, searchesUsed, fetchesUsed, errors };
  };
}
