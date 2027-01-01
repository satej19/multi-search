import type { GraphContext } from '../context.js';
import type { ResearchGraphStateType } from '../state.js';
import { createPlannerNode } from './planner.js';
import { createWebResearchNode } from './webResearch.js';
import { createDocResearchNode } from './docResearch.js';
import { createAnalystNode } from './analyst.js';
import { createVerifierNode } from './verifier.js';
import { createWriterNode } from './writer.js';
import { createDashboardNode } from './dashboard.js';

export interface GraphNodes {
  planner: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  webResearch: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  docResearch: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  analyst: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  verifier: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  writer: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
  dashboard: (state: ResearchGraphStateType) => Promise<Record<string, unknown>>;
}

export function buildNodes(ctx: GraphContext): GraphNodes {
  return {
    planner: createPlannerNode(ctx) as GraphNodes['planner'],
    webResearch: createWebResearchNode(ctx) as GraphNodes['webResearch'],
    docResearch: createDocResearchNode(ctx) as GraphNodes['docResearch'],
    analyst: createAnalystNode(ctx) as GraphNodes['analyst'],
    verifier: createVerifierNode(ctx) as GraphNodes['verifier'],
    writer: createWriterNode(ctx) as GraphNodes['writer'],
    dashboard: createDashboardNode(ctx) as GraphNodes['dashboard'],
  };
}
