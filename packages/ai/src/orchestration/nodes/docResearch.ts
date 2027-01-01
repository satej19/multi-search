import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';

/**
 * Document-research node. Phase 6 (RAG) is not built yet — this stub keeps
 * the graph topology complete and returns a clear skipped marker so the
 * analyst knows doc evidence is absent. Replace the body in Phase 6.
 */
export function createDocResearchNode(_ctx: GraphContext) {
  return async (state: ResearchGraphStateType) => {
    if (state.documentIds.length === 0) return {};
    return {
      errors: [
        {
          node: 'docResearch',
          message: `skipped: ${state.documentIds.length} document(s) attached but RAG pipeline is not implemented yet (Phase 6)`,
          at: new Date().toISOString(),
        },
      ],
    };
  };
}
