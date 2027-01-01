import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';
import { PlanSchema } from '../schemas.js';
import { aiEnv } from '../../config.js';

const SYSTEM = `You are the planner node of a research system. Decompose the user's query into concrete subtasks for specialist agents.

Rules:
- Emit 2-5 subtasks. Each gets an id (s1, s2...), a title, an agentRole, and instructions.
- agentRole "web_research": for facts needing live web sources (news, comparisons, current data).
- agentRole "doc_research": ONLY when the query references the user's uploaded documents (state.documentIds non-empty).
- agentRole "analyst"/"verifier"/"writer"/"dashboard"/"planner" are NOT valid subtask roles — only web_research and doc_research execute subtasks.
- instructions must be self-contained: what to search for, what to extract, what evidence matters.
- On gap-fill iterations (state.iteration > 0), focus subtasks on the unsupported claims listed in state.unsupportedClaims.`;

export function createPlannerNode(ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    const gapNote =
      state.iteration > 0 && state.unsupportedClaims.length > 0
        ? `\nPrevious iteration left these claims unsupported — prioritize verifying them:\n${state.unsupportedClaims.map((c) => `- ${c}`).join('\n')}`
        : '';

    const res = await ctx.llm.generateStructured({
      messages: [
        { role: 'system', content: SYSTEM },
        {
          role: 'user',
          content: `Query: ${state.query}\nDocuments attached: ${state.documentIds.length}\nIteration: ${state.iteration}${gapNote}`,
        },
      ],
      schema: PlanSchema,
      schemaName: 'research_plan',
      temperature: 0.2,
      maxTokens: 2048,
      purpose: 'graph_planner',
    });

    const now = new Date().toISOString();
    const subtasks = res.data.subtasks.map((s, i) => ({
      ...s,
      id: s.id || `s${i + 1}`,
      // Gap-fill plans tag their origin.
      parentId: state.iteration > 0 ? `iter${state.iteration}` : undefined,
    }));

    return {
      plan: { objective: res.data.objective, subtasks, iteration: state.iteration },
      subtasks,
      tokensUsed: res.usage.totalTokens,
      costUsd: res.usage.costUsd ?? 0,
    };
  };
}
