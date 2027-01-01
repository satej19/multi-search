import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';
import { DashboardSpecSchema } from '../schemas.js';

const SYSTEM = `You are the dashboard node. Emit a chart/table spec JSON for the frontend to render.

Rules:
- charts: pick types that fit the data — bar/pie use data.labels + data.values; line uses data.labels + data.series [{name, values}]; table uses data.columns + data.rows (all cells strings).
- Populate only the fields the chart type needs; set the rest to null.
- Only chart data actually present in the findings — no invented numbers.
- 1-4 charts max. If nothing is chartable, emit a single table summarizing findings.`;

export function createDashboardNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    const findingsDigest = state.verifiedFindings.map((f) => `[${f.status}] ${f.statement}`).join('\n');

    const res = await ctx.llm.generateStructured({
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Query: ${state.query}\n\nFindings:\n${findingsDigest || 'none'}` },
      ],
      schema: DashboardSpecSchema,
      schemaName: 'dashboard_spec',
      temperature: 0.1,
      maxTokens: 2048,
      purpose: 'graph_dashboard',
    });

    return {
      dashboardSpec: res.data,
      tokensUsed: res.usage.totalTokens,
      costUsd: res.usage.costUsd ?? 0,
    };
  };
}
