import { z } from 'zod';

/** Params that never change page identity — stripped during normalization. */
const TRACKING_PARAM = /^(utm_|fbclid|gclid|dclid|msclkid|mc_|igshid|ref$|ref_|spm|_ga|_gl)/i;

/**
 * Canonical URL normalization for dedup and citation stability:
 * lowercase scheme/host, strip `www.`, drop tracking params, sort the rest,
 * drop fragment, drop default ports, ensure trailing-slash consistency.
 */
export function normalizeUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.trim();
  }
  url.protocol = url.protocol.toLowerCase();
  url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
  url.hash = '';
  if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) {
    url.port = '';
  }
  const params = [...url.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAM.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  url.search = '';
  for (const [k, v] of params) url.searchParams.append(k, v);
  // Normalize empty path to '/'; strip trailing slash except root.
  if (url.pathname !== '/' && url.pathname.endsWith('/')) url.pathname = url.pathname.slice(0, -1);
  return url.toString();
}

export const EvidenceSchema = z.object({
  /** The claim this evidence supports. */
  claim: z.string().min(1),
  /** Exact quote/snippet from the source backing the claim. */
  quote: z.string().min(1),
  /** Source URL the quote came from. */
  sourceUrl: z.string().url(),
  retrievedAt: z.string().datetime().optional(),
  confidence: z.number().min(0).max(1).optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export const FindingSchema = z.object({
  category: z.enum(['comparison_point', 'fact', 'trend', 'risk', 'definition', 'statistic', 'other']),
  statement: z.string().min(1),
  detail: z.string().optional(),
  confidence: z.number().min(0).max(1).optional(),
  /** supported | partial | unsupported | contradicted — set by verifier later. */
  status: z.enum(['unverified', 'supported', 'partial', 'unsupported', 'contradicted']).default('unverified'),
  evidence: z.array(EvidenceSchema).min(1),
});
export type Finding = z.infer<typeof FindingSchema>;

export const ResearchSourceSchema = z.object({
  url: z.string().url(),
  normalizedUrl: z.string(),
  title: z.string().optional(),
  snippet: z.string().optional(),
  siteName: z.string().optional(),
  publishedAt: z.string().optional(),
  /** True when full page text was extracted. */
  extracted: z.boolean().default(false),
});
export type ResearchSource = z.infer<typeof ResearchSourceSchema>;

export const ResearchResultSchema = z.object({
  query: z.string().min(1),
  summary: z.string().min(1),
  findings: z.array(FindingSchema),
  sources: z.array(ResearchSourceSchema),
  /** Open questions / things the agent could not verify. */
  gaps: z.array(z.string()).default([]),
});
export type ResearchResult = z.infer<typeof ResearchResultSchema>;
