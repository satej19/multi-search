import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';
import { ReportDraftSchema } from '../schemas.js';

const SYSTEM = `You are the writer node. Produce a structured research report from verified findings.

Rules:
- Write for a general audience — clear, direct, no jargon unless necessary.
- summary: 2-4 sentences answering the query directly.
- sections: logical groupings (e.g. Overview, Key Comparisons, Risks, Recommendations). Each section body may reference finding ids in findingIds.
- tables: include one when the findings contain comparable data points (specs, prices, scores).
- Only state what verifiedFindings support — mark uncertainty honestly.
- Do NOT include raw URLs in body text; citations are attached separately.`;

export function createWriterNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    const findingsDigest = state.verifiedFindings.length
      ? state.verifiedFindings
          .map((f) => `[${f.id}] (${f.status}) ${f.statement}${f.detail ? ` — ${f.detail}` : ''}`)
          .join('\n')
      : state.findings.map((f) => `[${f.id}] (${f.status}) ${f.statement}`).join('\n');

    const res = await ctx.llm.generateStructured({
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Query: ${state.query}\nObjective: ${state.plan?.objective ?? ''}\n\nVerified findings:\n${findingsDigest}\n\nGaps/unsupported: ${state.unsupportedClaims.join('; ') || 'none'}`,
        },
      ],
      schema: ReportDraftSchema,
      schemaName: 'report_draft',
      temperature: 0.3,
      maxTokens: 4096,
      purpose: 'graph_writer',
    });

    return {
      report: res.data,
      tokensUsed: res.usage.totalTokens,
      costUsd: res.usage.costUsd ?? 0,
    };
  };
}
