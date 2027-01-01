import type { LLMClient } from '../providers/client.js';
import type { SearchProvider } from '../tools/search/types.js';
import type { ExtractProvider } from '../tools/extract/types.js';
import type { ChatMessage } from '../types.js';
import { AgentStepSchema, AgentAnswerSchema, type AgentStep, type AgentAnswer } from './schemas.js';
import { normalizeUrl, ResearchResultSchema, type ResearchResult, type ResearchSource } from '../schemas/evidence.js';
import { aiEnv } from '../config.js';
import { ToolError } from '../tools/errors.js';

export interface ResearchBudgets {
  /** Max search tool calls. */
  maxSearches: number;
  /** Max page extractions. */
  maxFetches: number;
  /** Max agent steps (search/fetch/done decisions). */
  maxIterations: number;
  /** Max total LLM tokens across the run; 0 = unlimited. */
  maxTokens: number;
}

export interface ResearchOptions {
  query: string;
  llm: LLMClient;
  search: SearchProvider;
  extract: ExtractProvider;
  budgets?: Partial<ResearchBudgets>;
  /** Page text cap fed back into the LLM context per fetch. */
  contextCharsPerPage?: number;
  onProgress?: (event: { type: string; detail?: string }) => void;
}

const SYSTEM_PROMPT = `You are a research agent. You answer questions by searching the web and reading pages.

Rules:
- Use "search" to find relevant pages, "fetch" to read specific URLs (prefer fetching pages that look authoritative).
- You MUST "fetch" at least one page and read its content before "done" — search snippets alone are not sufficient evidence.
- Every finding MUST include evidence: an exact quote from a fetched page plus its URL.
- Only cite URLs you have actually seen in tool results. Never invent sources.
- When you have enough evidence, respond with action "done" — a separate step will write the final answer.
- Prefer 1-2 searches + 2-4 fetches of the most authoritative sources over many shallow searches.
- Be honest about gaps — list what you could not verify in "gaps".
- Keep searches focused; prefer fewer, better queries.`;

function defaultBudgets(): ResearchBudgets {
  return {
    maxSearches: aiEnv.RESEARCH_MAX_SEARCHES,
    maxFetches: aiEnv.RESEARCH_MAX_FETCHES,
    maxIterations: aiEnv.RESEARCH_MAX_ITERATIONS,
    maxTokens: aiEnv.RESEARCH_MAX_TOKENS,
  };
}

interface RunState {
  searchesUsed: number;
  fetchesUsed: number;
  tokensUsed: number;
  sources: Map<string, ResearchSource>;
  /** url → extracted text snippet kept for the answer step. */
  pageTexts: Map<string, string>;
}

function fmtSearchResults(results: { title: string; url: string; snippet: string }[]): string {
  return results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}\n   ${r.snippet}`).join('\n\n');
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n…[truncated]` : text;
}

async function runToolStep(
  step: AgentStep,
  opts: ResearchOptions,
  state: RunState,
): Promise<string> {
  if (step.action === 'search') {
    if (!step.query) return 'Tool error: search step missing "query"';
    state.searchesUsed++;
    const res = await opts.search.search({ query: step.query, purpose: step.purpose ?? undefined, maxResults: aiEnv.SEARCH_MAX_RESULTS });
    for (const r of res.results) {
      const normalized = normalizeUrl(r.url);
      if (!state.sources.has(normalized)) {
        state.sources.set(normalized, {
          url: r.url,
          normalizedUrl: normalized,
          title: r.title,
          snippet: r.snippet,
          siteName: r.siteName,
          publishedAt: r.publishedAt,
          extracted: false,
        });
      }
    }
    return res.results.length === 0
      ? 'No results found. Try a different query.'
      : `Search results:\n\n${fmtSearchResults(res.results)}`;
  }

  if (step.action === 'fetch') {
    const urls = step.urls;
    if (!urls?.length) return 'Tool error: fetch step missing "urls"';
    const pages: string[] = [];
    for (const url of urls) {
      if (state.fetchesUsed >= (opts.budgets ? budgetsOf(opts).maxFetches : aiEnv.RESEARCH_MAX_FETCHES)) break;
      state.fetchesUsed++;
      try {
        const page = await opts.extract.extract({ url, purpose: step.purpose ?? opts.query });
        const normalized = normalizeUrl(page.finalUrl ?? page.url);
        const existing = state.sources.get(normalized);
        state.sources.set(normalized, {
          url: page.url,
          normalizedUrl: normalized,
          title: page.title ?? existing?.title,
          snippet: page.description ?? existing?.snippet,
          siteName: existing?.siteName,
          publishedAt: existing?.publishedAt,
          extracted: true,
        });
        state.pageTexts.set(normalized, truncate(page.text, opts.contextCharsPerPage ?? aiEnv.EXTRACT_CONTEXT_CHARS));
        pages.push(`--- ${page.title ?? page.url} (${page.finalUrl ?? page.url}) ---\n${truncate(page.text, opts.contextCharsPerPage ?? aiEnv.EXTRACT_CONTEXT_CHARS)}`);
      } catch (err) {
        pages.push(`--- ${url} ---\nFAILED: ${err instanceof ToolError ? `${err.code}: ${err.message}` : String(err)}`);
      }
    }
    return pages.join('\n\n');
  }

  throw new ToolError('BAD_REQUEST', `Unknown agent action: ${(step as { action: string }).action}`);
}

function budgetsOf(opts: ResearchOptions): ResearchBudgets {
  return { ...defaultBudgets(), ...opts.budgets };
}

/**
 * Baseline single-agent research loop (Phase 4.4).
 * Bounded ReAct-style: the LLM picks search/fetch/done steps until it
 * signals done or budgets run out; a dedicated structured call then
 * synthesizes the final answer from gathered evidence.
 */
export async function runResearch(opts: ResearchOptions): Promise<ResearchResult> {
  const budgets = budgetsOf(opts);
  const state: RunState = { searchesUsed: 0, fetchesUsed: 0, tokensUsed: 0, sources: new Map(), pageTexts: new Map() };
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: `Research question: ${opts.query}` },
  ];

  const budgetLeft = () =>
    state.searchesUsed < budgets.maxSearches &&
    state.fetchesUsed < budgets.maxFetches &&
    (budgets.maxTokens === 0 || state.tokensUsed < budgets.maxTokens);

  const synthesize = async (forceNote?: string): Promise<ResearchResult> => {
    const synthMessages = [...messages];
    if (forceNote) synthMessages.push({ role: 'user', content: forceNote });
    const res = await opts.llm.generateStructured<AgentAnswer>({
      messages: synthMessages,
      schema: AgentAnswerSchema,
      schemaName: 'research_answer',
      temperature: 0.2,
      maxTokens: 4096,
      purpose: 'research_agent_answer',
    });
    state.tokensUsed += res.usage.totalTokens;
    return finalize(opts.query, res.data, state);
  };

  for (let i = 0; i < budgets.maxIterations; i++) {
    if (!budgetLeft()) break;

    const stepRes = await opts.llm.generateStructured<AgentStep>({
      messages,
      schema: AgentStepSchema,
      schemaName: 'agent_step',
      temperature: 0.2,
      maxTokens: 2048,
      purpose: 'research_agent_step',
    });
    state.tokensUsed += stepRes.usage.totalTokens;

    const step = stepRes.data;
    opts.onProgress?.({ type: 'step', detail: `step ${i + 1}: ${step.action}` });

    if (step.action === 'done') {
      // Require at least one successful page extraction before allowing done,
      // unless fetches are disabled or the fetch budget is already spent.
      const fetchRequired = budgets.maxFetches > 0 && state.pageTexts.size === 0 && state.fetchesUsed < budgets.maxFetches;
      if (fetchRequired) {
        messages.push(
          { role: 'assistant', content: JSON.stringify(step) },
          { role: 'user', content: 'Cannot finish yet: you must "fetch" at least one URL and read its content before "done". Search snippets are not sufficient evidence. Fetch the most relevant URL now.' },
        );
        continue;
      }
      opts.onProgress?.({ type: 'synthesize' });
      return synthesize();
    }

    let toolOutput: string;
    try {
      toolOutput = await runToolStep(step, opts, state);
    } catch (err) {
      toolOutput = `Tool error: ${err instanceof Error ? err.message : String(err)}`;
    }
    messages.push(
      { role: 'assistant', content: JSON.stringify(step) },
      { role: 'user', content: toolOutput },
    );
    opts.onProgress?.({ type: 'tool_result', detail: step.action });
  }

  // Budgets exhausted or iteration cap hit — synthesize from gathered evidence.
  opts.onProgress?.({ type: 'forced_answer', detail: 'budget/iteration cap reached' });
  return synthesize(
    'Research budget reached. Produce your best answer now using ONLY the evidence gathered so far. List everything unverified in "gaps".',
  );
}

function finalize(query: string, answer: AgentAnswer, state: RunState): ResearchResult {
  const parsed = ResearchResultSchema.parse({
    query,
    summary: answer.summary,
    findings: answer.findings.map((f) => ({
      ...f,
      detail: f.detail ?? undefined,
      confidence: f.confidence ?? undefined,
      evidence: f.evidence.map((e) => ({ ...e, confidence: e.confidence ?? undefined })),
    })),
    sources: [...state.sources.values()],
    gaps: answer.gaps,
  });

  // Soft validation: flag findings whose evidence URLs were never seen.
  const known = new Set([...state.sources.keys(), ...[...state.sources.values()].map((s) => s.url)]);
  for (const f of parsed.findings) {
    for (const e of f.evidence) {
      const n = normalizeUrl(e.sourceUrl);
      if (!known.has(n) && !known.has(e.sourceUrl)) {
        parsed.gaps.push(`Finding "${f.statement.slice(0, 80)}" cites unseen source ${e.sourceUrl}`);
      }
    }
  }
  return parsed;
}
