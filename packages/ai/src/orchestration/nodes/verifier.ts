import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType, IdentifiedFinding } from '../state.js';
import { VerifyOutputSchema } from '../schemas.js';

const SYSTEM = `You are the verifier node. Check each finding against the gathered evidence.

For every finding, decide:
- supported: evidence quote plausibly supports the statement
- partial: evidence supports part of it or is indirect
- unsupported: no evidence actually backs the statement
- contradicted: evidence conflicts with the statement

Be strict — a quote that doesn't actually back the claim = unsupported.
List every unsupported/contradicted claim verbatim in unsupportedClaims so researchers can fill the gap.`;

function evidenceDigest(state: ResearchGraphStateType): string {
  return state.findings
    .map((f) => {
      const ev = f.evidence.map((e) => `  - "${e.quote.slice(0, 200)}" (${e.sourceUrl})`).join('\n');
      return `Finding ${f.id}: ${f.statement}\nEvidence:\n${ev}`;
    })
    .join('\n\n');
}

export function createVerifierNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    if (state.findings.length === 0) {
      return { verifiedFindings: [], unsupportedClaims: ['No findings were produced by the analyst.'], iteration: state.iteration + 1 };
    }

    const res = await ctx.llm.generateStructured({
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Query: ${state.query}\n\nFindings to verify:\n\n${evidenceDigest(state)}` },
      ],
      schema: VerifyOutputSchema,
      schemaName: 'verification',
      temperature: 0.1,
      maxTokens: 4096,
      purpose: 'graph_verifier',
    });

    const verdictById = new Map(res.data.verdicts.map((v) => [v.findingId, v]));
    // Fallback: models sometimes echo ids loosely ("1" vs "f1") — match by
    // normalized id, then by position in the verdicts array.
    const norm = (s: string) => s.toLowerCase().replace(/^f/, '');
    const verifiedFindings: IdentifiedFinding[] = state.findings.map((f, i) => {
      const v =
        verdictById.get(f.id) ??
        res.data.verdicts.find((x) => norm(x.findingId) === norm(f.id)) ??
        res.data.verdicts[i];
      return { ...f, status: v?.status ?? 'unverified' };
    });

    return {
      verifiedFindings,
      unsupportedClaims: res.data.unsupportedClaims,
      iteration: state.iteration + 1,
      tokensUsed: res.usage.totalTokens,
      costUsd: res.usage.costUsd ?? 0,
    };
  };
}
