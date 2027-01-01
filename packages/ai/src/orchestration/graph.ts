import { StateGraph, START, END, MemorySaver, Send } from '@langchain/langgraph';
import { ResearchGraphState, type ResearchGraphStateType } from './state.js';
import { buildNodes } from './nodes/index.js';
import type { GraphContext } from './context.js';
import type { BaseCheckpointSaver } from '@langchain/langgraph-checkpoint';

/**
 * Research graph topology:
 *
 *   START → planner → [Send per subtask] ─┬→ webResearch ─┐
 *                                        └→ docResearch ─┴→ analyst
 *   analyst → verifier → (unsupported & iter<max ? planner : writer)
 *   writer → dashboard → END
 *
 * Parallelism: each subtask becomes a Send branch; reducers merge results.
 * Loop bound: verifier returns iteration+1; router caps at budgets.maxIterations.
 */
export function createResearchGraph(ctx: GraphContext, checkpointer?: BaseCheckpointSaver) {
  const nodes = buildNodes(ctx);

  const graph = new StateGraph(ResearchGraphState)
    .addNode('planner', nodes.planner)
    .addNode('webResearch', nodes.webResearch)
    .addNode('docResearch', nodes.docResearch)
    .addNode('analyst', nodes.analyst)
    .addNode('verifier', nodes.verifier)
    .addNode('writer', nodes.writer)
    .addNode('dashboard', nodes.dashboard)

    .addEdge(START, 'planner')

    // Fan-out: one Send branch per subtask in the LATEST plan.
    .addConditionalEdges('planner', (state: ResearchGraphStateType) => {
      const subtasks = state.plan?.subtasks ?? [];
      if (subtasks.length === 0) return 'analyst';
      return subtasks.map((sub) =>
        new Send(sub.agentRole === 'doc_research' ? 'docResearch' : 'webResearch', {
          ...state,
          activeSubtask: sub,
        }),
      );
    })

    // Fan-in: all research branches converge on the analyst.
    .addEdge('webResearch', 'analyst')
    .addEdge('docResearch', 'analyst')
    .addEdge('analyst', 'verifier')

    // Bounded verification loop.
    .addConditionalEdges('verifier', (state: ResearchGraphStateType) => {
      const canLoop =
        state.iteration < state.budgets.maxIterations &&
        state.unsupportedClaims.length > 0 &&
        state.tokensUsed < state.budgets.maxTokens &&
        state.costUsd < state.budgets.maxCostUsd;
      return canLoop ? 'planner' : 'writer';
    })

    .addEdge('writer', 'dashboard')
    .addEdge('dashboard', END);

  return graph.compile({ checkpointer: checkpointer ?? new MemorySaver() });
}

export type ResearchGraph = ReturnType<typeof createResearchGraph>;
