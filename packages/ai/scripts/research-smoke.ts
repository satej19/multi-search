/**
 * Phase 4 smoke test — runs the baseline research agent end-to-end
 * with real Gemini/OpenRouter + TinyFish credentials.
 *
 * Usage: pnpm --filter @multi-research/ai smoke:research -- "your query"
 */
import { createLLMClient, createSearchProvider, createExtractProvider, runResearch } from '../src/index.js';

const query = process.argv.slice(2).filter((a) => a !== '--').join(' ') || 'top 5 vector databases for production AI apps';

const usages: { purpose?: string; provider: string; model: string; totalTokens: number; costUsd?: number }[] = [];

const llm = createLLMClient({
  recordUsage: (u) => {
    usages.push({ purpose: u.purpose, provider: u.provider, model: u.model, totalTokens: u.totalTokens, costUsd: u.costUsd });
  },
});

console.log(`Query: ${query}\n`);

const result = await runResearch({
  query,
  llm,
  search: createSearchProvider(),
  extract: createExtractProvider(),
  onProgress: (e) => console.log(`[${e.type}] ${e.detail ?? ''}`),
});

console.log('\n=== SUMMARY ===');
console.log(result.summary);

console.log('\n=== FINDINGS ===');
for (const [i, f] of result.findings.entries()) {
  console.log(`\n${i + 1}. [${f.category}] ${f.statement}`);
  if (f.detail) console.log(`   ${f.detail}`);
  for (const e of f.evidence) console.log(`   ↳ "${e.quote.slice(0, 120)}…" — ${e.sourceUrl}`);
}

console.log('\n=== SOURCES ===');
for (const s of result.sources) console.log(`- ${s.title ?? s.url} (${s.extracted ? 'extracted' : 'snippet'}) — ${s.normalizedUrl}`);

if (result.gaps.length) {
  console.log('\n=== GAPS ===');
  for (const g of result.gaps) console.log(`- ${g}`);
}

const totalTokens = usages.reduce((a, u) => a + u.totalTokens, 0);
const totalCost = usages.reduce((a, u) => a + (u.costUsd ?? 0), 0);
console.log(`\n=== USAGE ===`);
console.log(`${usages.length} LLM calls · ${totalTokens} tokens · ~$${totalCost.toFixed(4)}`);
for (const u of usages) console.log(`  ${u.provider}/${u.model} ${u.purpose ?? '-'}: ${u.totalTokens} tok $${(u.costUsd ?? 0).toFixed(4)}`);
