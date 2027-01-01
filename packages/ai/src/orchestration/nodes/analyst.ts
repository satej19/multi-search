import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType, IdentifiedFinding } from '../state.js';
import { AnalystOutputSchema } from '../schemas.js';
import { normalizeUrl } from '../../schemas/evidence.js';

const SYSTEM = `You are the analyst node. Synthesize gathered evidence into structured findings.

Rules:
- Only use evidence present in the provided sources and page excerpts — never invent facts or URLs.
- Every finding needs ≥1 evidence item: the claim it supports, an EXACT quote from the page text, and the source URL.
- Quotes must be verbatim from the provided excerpts/snippets.
- Categorize each finding: comparison_point | fact | trend | risk | definition | statistic | other.
- Set confidence 0-1 honestly — lower when evidence is thin or single-sourced.
- If evidence is insufficient for a claim, leave it out — the verifier will catch gaps.`;

function buildEvidenceContext(state: ResearchGraphStateType): string {
  const parts: string[] = [];
  parts.push('## Sources');
  for (const s of state.sources) {
    parts.push(`- ${s.title ?? s.url} | ${s.url} | ${s.extracted ? 'FULL TEXT' : 'snippet'}${s.snippet ? `\n  snippet: ${s.snippet.slice(0, 300)}` : ''}`);
  }
  parts.push('\n## Page excerpts');
  for (const p of state.pageExcerpts) {
    parts.push(`### ${p.url}\n${p.text.slice(0, 4_000)}`);
  }
  return parts.join('\n');
}

export function createAnalystNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    const res = await ctx.llm.generateStructured({
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Research query: ${state.query}\nObjective: ${state.plan?.objective ?? state.query}\n\n${buildEvidenceContext(state)}`,
        },
      ],
      schema: AnalystOutputSchema,
      schemaName: 'analyst_findings',
      temperature: 0.2,
      maxTokens: 4096,
      purpose: 'graph_analyst',
    });

    const seenUrls = new Set(state.sources.map((s) => s.normalizedUrl));
    const findings: IdentifiedFinding[] = res.data.findings.map((f, i) => ({
      id: f.id || `f${i + 1}`,
      category: f.category,
      statement: f.statement,
      detail: f.detail ?? undefined,
      confidence: f.confidence ?? undefined,
      status: 'unverified',
      evidence: f.evidence.map((e) => ({
        claim: e.claim,
        quote: e.quote,
        sourceUrl: e.sourceUrl,
        retrievedAt: new Date().toISOString(),
        confidence: e.confidence ?? undefined,
      })),
    }));

    // Flag evidence citing URLs never gathered.
    const errors = findings.flatMap((f) =>
      f.evidence
        .filter((e) => !seenUrls.has(normalizeUrl(e.sourceUrl)))
        .map((e) => ({
          node: 'analyst',
          message: `finding ${f.id} cites unseen source ${e.sourceUrl}`,
          at: new Date().toISOString(),
        })),
    );

    return {
      findings,
      errors,
      tokensUsed: res.usage.totalTokens,
      costUsd: res.usage.costUsd ?? 0,
    };
  };
}
