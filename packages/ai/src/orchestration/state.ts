import { Annotation } from '@langchain/langgraph';
import type { AgentRole } from '../agents/schemas.js';
import type { ResearchSource, Finding, Evidence } from '../schemas/evidence.js';

/** A Finding with a graph-local id so the verifier can reference verdicts. */
export type IdentifiedFinding = Finding & { id: string };

/** A unit of work produced by the planner. */
export interface Subtask {
  id: string;
  title: string;
  /** Which agent role should execute this subtask. */
  agentRole: AgentRole;
  /** Search queries / doc filters / focus hints for the assigned agent. */
  instructions: string;
  /** Parent subtask id when this is a gap-fill follow-up. */
  parentId?: string;
}

/** Planner output persisted on state. */
export interface Plan {
  objective: string;
  subtasks: Subtask[];
  /** Iteration this plan belongs to (0 = initial). */
  iteration: number;
}

/** Report draft produced by the writer node (nullable fields mirror provider-safe schemas). */
export interface ReportDraft {
  title: string;
  summary: string;
  sections: { heading: string; body: string; findingIds: string[] | null }[];
  tables: { caption: string | null; columns: string[]; rows: string[][] }[] | null;
}

/** Dashboard spec emitted by the dashboard node. */
export interface DashboardSpec {
  charts: {
    type: 'bar' | 'line' | 'pie' | 'table';
    title: string;
    data: {
      labels: string[] | null;
      values: number[] | null;
      series: { name: string; values: number[] }[] | null;
      columns: string[] | null;
      rows: string[][] | null;
    };
  }[];
}

export interface GraphBudgets {
  maxIterations: number;
  maxSearches: number;
  maxFetches: number;
  maxTokens: number;
  maxCostUsd: number;
}

export interface GraphErrors {
  node: string;
  message: string;
  at: string;
}

/**
 * Serializable LangGraph state — the contract every orchestration node
 * reads and writes. Reducers make parallel branches safe:
 * append-only arrays merge instead of overwriting.
 */
export const ResearchGraphState = Annotation.Root({
  // --- inputs (set once at invoke) ---
  query: Annotation<string>,
  userId: Annotation<number>,
  documentIds: Annotation<number[]>({
    reducer: (_a, b) => b,
    default: () => [],
  }),

  // --- planner output ---
  plan: Annotation<Plan | undefined>({
    reducer: (_a, b) => b ?? _a,
    default: () => undefined,
  }),
  subtasks: Annotation<Subtask[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  /** The single subtask a Send-dispatched research branch is executing. */
  activeSubtask: Annotation<Subtask | undefined>({
    reducer: (_a, b) => b ?? _a,
    default: () => undefined,
  }),

  // --- research outputs (append-merged, deduped downstream) ---
  sources: Annotation<ResearchSource[]>({
    reducer: (a, b) => {
      const seen = new Set(a.map((s) => s.normalizedUrl));
      return [...a, ...b.filter((s) => !seen.has(s.normalizedUrl))];
    },
    default: () => [],
  }),
  evidence: Annotation<Evidence[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
  pageExcerpts: Annotation<{ url: string; text: string }[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),

  // --- analysis outputs ---
  findings: Annotation<IdentifiedFinding[]>({
    // Analyst is a single node — last write wins so gap-fill loops replace, not duplicate.
    reducer: (_a, b) => b ?? _a,
    default: () => [],
  }),
  verifiedFindings: Annotation<IdentifiedFinding[]>({
    reducer: (_a, b) => b ?? _a,
    default: () => [],
  }),
  unsupportedClaims: Annotation<string[]>({
    reducer: (_a, b) => b ?? _a,
    default: () => [],
  }),

  // --- final outputs ---
  report: Annotation<ReportDraft | undefined>({
    reducer: (_a, b) => b ?? _a,
    default: () => undefined,
  }),
  dashboardSpec: Annotation<DashboardSpec | undefined>({
    reducer: (_a, b) => b ?? _a,
    default: () => undefined,
  }),

  // --- control / observability ---
  iteration: Annotation<number>({
    reducer: (_a, b) => b ?? _a,
    default: () => 0,
  }),
  searchesUsed: Annotation<number>({
    reducer: (a, b) => a + b,
    default: () => 0,
  }),
  fetchesUsed: Annotation<number>({
    reducer: (a, b) => a + b,
    default: () => 0,
  }),
  tokensUsed: Annotation<number>({
    reducer: (a, b) => a + b,
    default: () => 0,
  }),
  costUsd: Annotation<number>({
    reducer: (a, b) => a + b,
    default: () => 0,
  }),
  budgets: Annotation<GraphBudgets>({
    reducer: (_a, b) => b ?? _a,
    default: () => ({ maxIterations: 2, maxSearches: 12, maxFetches: 8, maxTokens: 80_000, maxCostUsd: 0.5 }),
  }),
  errors: Annotation<GraphErrors[]>({
    reducer: (a, b) => [...a, ...b],
    default: () => [],
  }),
});

export type ResearchGraphStateType = typeof ResearchGraphState.State;
