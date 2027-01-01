/**
 * Phase 5 smoke test — runs the full LangGraph research graph end-to-end.
 *
 * Usage: pnpm --filter @multi-research/ai smoke:graph -- "your query"
 */
import {
  createLLMClient,
  createSearchProvider,
  createExtractProvider,
  createResearchGraph,
} from '../src/index.js';

const query = process.argv.slice(2).filter((a) => a !== '--').join(' ') || 'compare pgvector vs pinecone for a startup';

const usages: { purpose?: string; provider: string; model: string; totalTokens: number; costUsd?: number }[] = [];

const llm = createLLMClient({
  recordUsage: (u) => usages.push({ purpose: u.purpose, provider: u.provider, model: u.model, totalTokens: u.totalTokens, costUsd: u.costUsd }),
});

const graph = createResearchGraph({
  llm,
  search: createSearchProvider(),
  extract: createExtractProvider(),
});

console.log(`Query: ${query}\n`);

const result = await graph.invoke(
  { query, userId: 0, documentIds: [], budgets: { maxIterations: 2, maxSearches: 12, maxFetches: 8, maxTokens: 80_000, maxCostUsd: 0.5 } },
  { configurable: { thread_id: `smoke-${Date.now()}` }, recursionLimit: 50 },
);

console.log('\n=== PLAN ===');
console.log(result.plan?.objective);
for (const s of result.plan?.subtasks ?? []) console.log(`  [${s.agentRole}] ${s.title} — ${s.instructions}`);

console.log('\n=== FINDINGS (verified) ===');
for (const f of result.verifiedFindings) {
  console.log(`\n[${f.status}] ${f.statement}`);
  for (const e of f.evidence) console.log(`   ↳ "${e.quote.slice(0, 110)}…" — ${e.sourceUrl}`);
}

if (result.unsupportedClaims.length) {
  console.log('\n=== UNSUPPORTED CLAIMS ===');
  for (const c of result.unsupportedClaims) console.log(`- ${c}`);
}

console.log('\n=== REPORT ===');
console.log(result.report?.title);
console.log(result.report?.summary);
for (const s of result.report?.sections ?? []) {
  console.log(`\n## ${s.heading}\n${s.body}`);
}
for (const t of result.report?.tables ?? []) {
  console.log(`\nTable: ${t.caption ?? ''} | ${t.columns.join(' | ')}`);
  for (const r of t.rows) console.log(`  ${r.join(' | ')}`);
}

console.log('\n=== DASHBOARD SPEC ===');
console.log(JSON.stringify(result.dashboardSpec, null, 2));

console.log('\n=== SOURCES ===');
for (const s of result.sources) console.log(`- ${s.title ?? s.url} (${s.extracted ? 'extracted' : 'snippet'})`);

if (result.errors.length) {
  console.log('\n=== ERRORS ===');
  for (const e of result.errors) console.log(`- [${e.node}] ${e.message}`);
}

const totalTokens = usages.reduce((a, u) => a + u.totalTokens, 0);
const totalCost = usages.reduce((a, u) => a + (u.costUsd ?? 0), 0);
console.log(`\n=== USAGE ===`);
console.log(`${usages.length} LLM calls · ${totalTokens} tokens · ~$${totalCost.toFixed(4)} · iteration ${result.iteration}`);
