import { z } from 'zod';
import { AgentRoleSchema } from '../agents/schemas.js';

const nonEmpty = z.string().min(1);
const urlString = z.string().min(1).refine((s) => URL.canParse(s), { message: 'Invalid URL' });

/**
 * Provider note: structured-output backends (Gemini response_schema,
 * OpenRouter/Azure strict mode) require EVERY object key in `required`.
 * Optional fields are therefore `.nullable()` (required key, null value)
 * — never `.optional()`.
 */

/** planner node output. */
export const PlanSchema = z.object({
  objective: nonEmpty,
  subtasks: z
    .array(
      z.object({
        id: nonEmpty,
        title: nonEmpty,
        agentRole: AgentRoleSchema,
        instructions: nonEmpty,
      }),
    )
    .min(1)
    .max(8),
});
export type PlanOutput = z.infer<typeof PlanSchema>;

/** analyst node output — findings without status (set by verifier). */
export const AnalystOutputSchema = z.object({
  findings: z.array(
    z.object({
      id: nonEmpty,
      category: z.enum(['comparison_point', 'fact', 'trend', 'risk', 'definition', 'statistic', 'other']),
      statement: nonEmpty,
      detail: z.string().nullable(),
      confidence: z.number().min(0).max(1).nullable(),
      evidence: z
        .array(
          z.object({
            claim: nonEmpty,
            quote: nonEmpty,
            sourceUrl: urlString,
            confidence: z.number().min(0).max(1).nullable(),
          }),
        )
        .min(1),
    }),
  ),
});
export type AnalystOutput = z.infer<typeof AnalystOutputSchema>;

/** verifier node output — per-finding verdict + list of unsupported claims. */
export const VerifyOutputSchema = z.object({
  verdicts: z.array(
    z.object({
      findingId: nonEmpty,
      status: z.enum(['supported', 'partial', 'unsupported', 'contradicted']),
      note: z.string().nullable(),
    }),
  ),
  unsupportedClaims: z.array(nonEmpty),
});
export type VerifyOutput = z.infer<typeof VerifyOutputSchema>;

/** writer node output — structured report draft. Table cells are strings (numbers stringified). */
export const ReportDraftSchema = z.object({
  title: nonEmpty,
  summary: nonEmpty,
  sections: z
    .array(
      z.object({
        heading: nonEmpty,
        body: nonEmpty,
        findingIds: z.array(nonEmpty).nullable(),
      }),
    )
    .min(1),
  tables: z
    .array(
      z.object({
        caption: z.string().nullable(),
        columns: z.array(nonEmpty).min(1),
        rows: z.array(z.array(z.string())),
      }),
    )
    .nullable(),
});
export type ReportDraftOutput = z.infer<typeof ReportDraftSchema>;

/** Chart-ready payload — free-form records are rejected by provider schemas. */
export const ChartDataSchema = z.object({
  labels: z.array(z.string()).nullable(),
  values: z.array(z.number()).nullable(),
  series: z.array(z.object({ name: z.string(), values: z.array(z.number()) })).nullable(),
  columns: z.array(z.string()).nullable(),
  rows: z.array(z.array(z.string())).nullable(),
});

/** dashboard node output — chart/table spec for the frontend. */
export const DashboardSpecSchema = z.object({
  charts: z.array(
    z.object({
      type: z.enum(['bar', 'line', 'pie', 'table']),
      title: nonEmpty,
      /** Populate the fields matching the chart type; others null. */
      data: ChartDataSchema,
    }),
  ),
});
export type DashboardSpecOutput = z.infer<typeof DashboardSpecSchema>;
