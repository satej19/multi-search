import { z } from 'zod';

const nonEmpty = z.string().min(1);

/** URL check that doesn't emit JSON-schema `format: uri` (rejected by some providers). */
const urlString = z.string().min(1).refine((s) => URL.canParse(s), { message: 'Invalid URL' });

const FindingDraftSchema = z.object({
  category: z.enum(['comparison_point', 'fact', 'trend', 'risk', 'definition', 'statistic', 'other']),
  statement: nonEmpty,
  detail: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  evidence: z
    .array(
      z.object({
        claim: nonEmpty,
        quote: nonEmpty,
        sourceUrl: urlString,
        confidence: z.number().min(0).max(1).optional(),
      }),
    )
    .min(1),
});

/**
 * One step of the bounded research loop.
 * Flat shape (not a discriminated union) because provider structured-output
 * backends reject `const` literals and `format: uri` in JSON schemas.
 * The loop only gathers evidence; synthesis is a separate structured call.
 */
export const AgentStepSchema = z.object({
  action: z.enum(['search', 'fetch', 'done']),
  /** Short reasoning for the step (logged, not shown to user). */
  thought: nonEmpty.optional(),
  /** Required when action=search. */
  query: nonEmpty.optional(),
  /** Required when action=fetch — up to 5 URLs. */
  urls: z.array(urlString).min(1).max(5).optional(),
  /** Why this step is being taken — forwarded to search/fetch providers. */
  purpose: nonEmpty.optional(),
});
export type AgentStep = z.infer<typeof AgentStepSchema>;

/** Final synthesis output — produced by a dedicated structured call. */
export const AgentAnswerSchema = z.object({
  summary: nonEmpty,
  findings: z.array(FindingDraftSchema),
  gaps: z.array(z.string()).default([]),
});
export type AgentAnswer = z.infer<typeof AgentAnswerSchema>;
