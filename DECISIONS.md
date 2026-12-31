# DECISIONS.md — Architecture Decision Records

Every significant technical choice for Multi-Research AI, with context, alternatives,
rationale, consequences, and status.

**Status legend:** `Accepted` = decided and reflected in STEPS.md · `Proposed` = recommended,
needs human approval · `Deferred` = decided "not now", revisit later · `Superseded` = replaced.

Companion docs: `STEPS.md` (implementation), `TRADEOFFS.md` (analysis).

---

## ADR-01 — Modular monolith vs microservices — **Accepted**

- **Context:** Team of one/small team; MVP must ship fast; system has natural module boundaries (API, worker, AI orchestration, RAG).
- **Chosen:** Modular monolith — one repo, two deployables (`api` + `worker` processes) sharing `packages/ai` and the Prisma client.
- **Alternatives:** Microservices (api, worker, rag-service, llm-gateway); serverless functions.
- **Why:** Microservices multiply ops cost (service discovery, distributed tracing, N deploys) before product-market fit is known. Module boundaries via packages give 80% of the isolation at 10% of the cost.
- **Consequences:** Shared DB and code; must enforce module boundaries by convention (no cross-import of internals). Scaling is vertical + worker replicas.
- **Implications:** Keep `packages/ai` free of Express/Next dependencies; worker and api are separate processes so a heavy graph run can't block HTTP.

## ADR-02 — pnpm vs npm/yarn — **Accepted**

- **Context:** Monorepo with workspaces already initialized.
- **Chosen:** pnpm (already enforced: `packageManager: pnpm@12.31.0`).
- **Why:** Strict `node_modules` (no phantom deps), content-addressable store (fast CI), workspace protocol, already in use.
- **Consequences:** Docker builds must use pnpm fetch/deploy patterns; contributors need corepack.

## ADR-03 — Turborepo vs Nx — **Accepted**

- **Chosen:** Turborepo (dep already in root `devDependencies`; `turbo.json` still to be created — STEPS 0.2).
- **Alternatives:** Nx (more features: generators, computation caching, plugins — heavier).
- **Why:** Task orchestration + caching is all this repo needs; Nx's extra machinery isn't justified at this size.
- **Consequences:** Revisit if codegen/plugin ecosystem becomes valuable (P3).

## ADR-04 — Next.js vs React+Vite — **Accepted**

- **Chosen:** Next.js 16 (already scaffolded in `apps/web`).
- **Why:** SSR/RSC for report pages, file-based routing, ecosystem maturity; already installed.
- **Consequences:** App-Router conventions; must read bundled docs (`apps/web/AGENTS.md` warns of breaking changes vs training data). Report pages can be client-heavy; prefer server components for data fetching shells.

## ADR-05 — Express vs NestJS — **Accepted**

- **Chosen:** Express 5 (already in `apps/api`).
- **Alternatives:** NestJS (decorators, DI, structure out-of-box), Fastify, Hono.
- **Why:** Team familiarity, minimal magic, full control over middleware ordering for SSE/proxy needs; NestJS's DI/ORM opinions would constrain the AI-heavy service layer.
- **Consequences:** We build our own structure (`routes/controllers/services/middleware`) — discipline required, documented in STEPS 1.1.
- **Revisit if:** API surface grows to dozens of entities and boilerplate hurts (then Fastify+Zod tRPC-style or NestJS).

## ADR-06 — Node.js vs Python for AI orchestration — **Accepted**

- **Chosen:** Node.js/TypeScript end-to-end.
- **Alternatives:** Python backend (LangGraph.py, richer AI ecosystem), polyglot (Node API + Python AI service).
- **Why:** Single language across stack; LangChain.js/LangGraph.js are first-class; avoids a second service + IPC for MVP. Python's AI ecosystem edge is real but not decisive for our provider set (Gemini/OpenAI both have JS SDKs).
- **Consequences:** Some RAG/eval libs are Python-first (RAGAS) — we run those as CLI/tools, not in-process (STEPS 8.4). If we later need Python-native ML (custom embeddings, heavy evals), revisit as sidecar service.
- **Revisit if:** We adopt local embedding models or Python-only agent frameworks.

## ADR-07 — LangGraph vs CrewAI vs AutoGen — **Accepted**

- **Chosen:** LangGraph.js.
- **Alternatives:** CrewAI (role-based crews, simpler mental model), AutoGen (conversation-driven, Microsoft).
- **Why:** LangGraph gives explicit graph topology, checkpointing, conditional edges, parallel `Send` — exactly matching our supervisor + bounded-loop + resume requirements. CrewAI is faster to prototype but hides control flow we need for quality gates; AutoGen's conversation metaphor fits chat, not research pipelines.
- **Consequences:** Learning curve; must design state schema carefully (STEPS 5.1). Checkpoint persistence is a first-class feature — aligns with durable jobs.

## ADR-08 — LangChain.js vs direct provider SDKs — **Accepted**

- **Chosen:** LangChain.js (`@langchain/core` + provider packages) inside `packages/ai`, wrapped behind our own `LLMProvider` interface.
- **Alternatives:** Direct `@google/genai` + `openai` SDKs; Vercel AI SDK.
- **Why:** LangChain gives tool-calling, structured output, and LangGraph node interop for free; but we keep a thin internal interface so provider swap doesn't leak.
- **Consequences:** LangChain API churn — pin versions, verify at install (STEPS checklist). Escape hatch: interface allows dropping to raw SDKs per-provider if needed.

## ADR-09 — Gemini vs OpenAI vs Claude as primary — **Accepted**

- **Context:** Spec says Gemini primary, OpenAI fallback. User decision (2026-12-31): **Gemini primary, OpenRouter fallback** — OpenRouter is an OpenAI-compatible gateway giving many fallback models under one key.
- **Chosen:** `gemini-3.5-flash-lite` primary (verified working 2026-12-31; `gemini-3.5-flash` returned 503 high-demand), `openai/gpt-4o-mini` via OpenRouter fallback (`OPENROUTER_MODEL` env-selectable).
- **Why:** Cost per research job dominates; flash-lite class suits high-volume agent calls; OpenRouter hedges Gemini outages and provides model diversity.
- **Consequences:** Model IDs live in env (`GEMINI_MODEL`, `OPENROUTER_MODEL`) — swap without code changes. Structured-output quirks differ per provider — Zod validation normalizes.

## ADR-10 — Model fallback architecture — **Accepted**

- **Chosen:** Provider-level fallback with per-call retry-then-failover (STEPS 3.4), NOT per-node model mixing within one logical step.
- **Why:** Predictable cost/behavior; a single LLM call never silently switches mid-retry storm. Fallback triggers on timeout/429/5xx/auth-error, logged + traced.
- **Consequences:** Fallback quality may differ — verifier/writer prompts must be provider-agnostic (tested against both).

## ADR-11 — Supervisor-based agent architecture — **Accepted**

- **Chosen:** Central supervisor (planner + conditional router) delegating to specialized agents (web, doc, analyst, verifier, writer, dashboard).
- **Alternatives:** Decentralized peer agents (AutoGen-style group chat), single agent with many tools.
- **Why:** Research pipelines are DAG-shaped, not conversational; supervisor gives explicit control over budget, iteration caps, and quality gates. Single-agent can't parallelize web/doc research cleanly.
- **Consequences:** Supervisor is a bottleneck for creativity — mitigated by gap-driven re-planning loop (bounded).

## ADR-12 — Parallel agent execution — **Accepted**

- **Chosen:** Parallel fan-out for independent subtasks (web/doc research nodes via LangGraph `Send`/parallel branches), sequential for dependent stages (analysis→verify→write).
- **Whyobvious:** Evidence gathering is embarrassingly parallel; synthesis is inherently sequential.
- **Consequences:** Need reducers on shared state (evidence/finding arrays) to avoid lost updates; per-subtask budgets to prevent cost blowup.

## ADR-13 — Web research provider abstraction — **Accepted**

- **Chosen:** `SearchProvider` interface in `packages/ai/src/tools/search/` with one concrete impl for MVP.
- **Alternatives:** Direct Google/Bing APIs; scraping SERP (fragile, ToS issues); multi-provider federation.
- **Why:** Search APIs (Tavily/Brave/Exa) return clean results + often extraction; abstraction keeps us portable. Provider choice = Proposed pending cost/capability check.
- **Consequences:** Search quality is the #1 quality lever — budget for provider eval during Phase 4.

## ADR-14 — Web extraction strategy — **Accepted**

- **Chosen:** Fetch HTML server-side → readability-style main-content extraction → normalized markdown-ish text; optional provider extract API as fallback.
- **Alternatives:** Headless browser (Playwright) for JS-heavy pages; pure LLM-summarize-raw-HTML.
- **Why:** 90% of articles are server-rendered; readability is cheap and deterministic. Headless browser reserved for P2 "deep fetch" of JS-required sources.
- **Consequences:** Some sources yield thin text — recorded as `extractionQuality` metadata; JS-heavy sites may need P2 upgrade.

## ADR-15 — MCP integration — **Deferred**

- **Context:** Spec lists MCP.
- **Decision:** Not in MVP. Design tool interfaces (`SearchProvider`, `LLMProvider`, extractors) MCP-compatible so an MCP server can wrap them later.
- **Why:** MCP adds a protocol layer + server management before core value is proven; our internal tool abstraction gives the same benefit now.
- **Revisit:** P2 — expose search/RAG tools as MCP server for external agent clients.

## ADR-16 — RAG architecture — **Accepted**

- **Chosen:** Classic retrieve-then-generate: ingest → chunk → embed → pgvector ANN → metadata-filtered topK → (P1 hybrid+rerank) → grounded generation with resolvable citations.
- **Alternatives:** Long-context-only (dump all docs into prompt); agentic retrieval (LLM decides searches); GraphRAG.
- **Why:** Corpus sizes here (user uploads, tens-hundreds docs) fit pgvector comfortably; citations require chunk-level provenance that long-context loses; agentic retrieval adds cost/latency without clear gain at this scale.
- **Consequences:** Retrieval quality is measurable (Phase 6.7) — if recall proves poor on real corpora, revisit agentic/hybrid upgrades (already P1).

## ADR-17 — Fixed-size vs semantic chunking — **Accepted (fixed default)**

- **Chosen:** Recursive character splitter (~1000 chars / ~200 overlap) as default; semantic chunking = P2 flag.
- **Why:** Deterministic, cheap, well-understood failure modes; semantic chunking adds embedding cost per chunk-boundary decision and nondeterminism that hurts citation stability.
- **Consequences:** May split mid-topic on heterogeneous docs — mitigated by page-boundary-aware splitting and overlap.

## ADR-18 — Chunk overlap — **Accepted**

- **Chosen:** ~20% overlap (200/1000), env-tunable.
- **Why:** Preserves context across boundaries; diminishing returns beyond ~30%; increases storage/index size linearly.

## ADR-19 — Embedding model — **Proposed**

- **Chosen (proposed):** Single embedding model for MVP — Gemini `gemini-embedding-001` (3072d, reducible) if Gemini primary confirmed, else an OpenRouter embedding model. **Pin ONE — mixed dims break vector search.** Contract column is currently `pgvector.Vector(768)` — must be updated to match before Phase 6.4.
- **Status:** dimension in `contract.prisma` (768) is a placeholder pending this decision — flagged in STEPS 0.6.
- **Alternatives:** Local models (bge/mxbai via Ollama/transformers.js — free, private, slower); voyage/cohere APIs.
- **Why:** API embeddings are cheap at our scale, no GPU ops, same provider-failover story as LLM.
- **Needs approval:** final model + dimension; must match `vector(N)` column.

## ADR-20 — PostgreSQL vs MongoDB — **Accepted**

- **Chosen:** PostgreSQL.
- **Why:** Relational fit is strong (users/jobs/tasks/sources/citations all relational); pgvector gives vector search in the same DB — one less system; Prisma support mature; transactions for job state.
- **Consequences:** Document content lives as extracted text/chunks, not Mongo-style docs — fine, since we control the schema.

## ADR-21 — pgvector vs Pinecone/Qdrant/Weaviate — **Accepted**

- **Chosen:** pgvector (in Postgres).
- **Alternatives:** Qdrant (open-source vector DB, good perf), Pinecone (managed, pricey), Weaviate (feature-rich, heavier), Milvus.
- **Why:** Zero new infrastructure; transactional consistency with relational data (a chunk can't exist without its document row — enforced by FK); scale ceiling (~millions of vectors) far above MVP needs.
- **Consequences:** At very large scale (>10M chunks) or high-QPS filtering, migrate to Qdrant — the `VectorStore` interface (STEPS 6.5) keeps this swappable. HNSW index keeps latency fine into the millions.
- **Revisit:** if p95 retrieval >500ms at target corpus or filtering complexity explodes.

## ADR-22 — Vector vs hybrid search — **Accepted (dense first, hybrid P1)**

- **Chosen:** Dense pgvector for MVP; hybrid (dense + BM25 via `tsvector`/`pg_trgm`) + RRF fusion as P1.
- **Why:** Dense covers semantic queries; keyword-heavy queries (exact product names, error codes) are where BM25 wins — P1 upgrade path defined, not blocked.
- **Consequences:** Some keyword-precision queries underperform until P1 lands — accepted for MVP speed.

## ADR-23 — BM25 & reranking — **Proposed (P1)**

- **Chosen:** Postgres-native BM25 approximation (`tsvector` + `ts_rank` or `pg_search` extension — pick during impl, verify), RRF fusion; reranker = cross-encoder API or LLM-rerank on top-20.
- **Why:** No extra infra; reranking buys precision on multi-source evidence.
- **Status:** P1, not MVP.

## ADR-24 — Prisma ORM — **Accepted**

- **Chosen:** Prisma + `prisma/` schema at repo root.
- **Alternatives:** Drizzle (lighter, SQL-like), TypeORM, raw SQL/pg.
- **Why:** Schema-as-code, migrations, type-safe client, studio for debugging; team velocity. Drizzle is lighter but Prisma's DX + ecosystem wins for this project's many entities.
- **Consequences:** pgvector column likely needs `Unsupported("vector(N)")` + raw queries for vector ops — encapsulate in `vectorStore.ts` so Prisma quirks don't leak.
- **Trade-off note:** see TRADEOFFS §Data — if bundle/perf issues emerge, Drizzle migration path documented.

## ADR-25 — Redis + BullMQ — **Accepted**

- **Chosen:** Redis (compose service) + BullMQ for `research` and `ingestion` queues.
- **Alternatives:** DB-backed queue (pg-boss, graphile-worker), SQS/RabbitMQ, Temporal/Inngest.
- **Why:** BullMQ is mature, TS-native, gives retries/backoff/DLQ/concurrency/priority for free; Redis already needed for rate-limit/state later. Temporal would be ideal for durable workflows but adds a server + ops burden unjustified at MVP.
- **Consequences:** BullMQ jobs aren't the system of record — Postgres is; BullMQ is transport. Job state must be written to `ResearchJob` rows (never trust queue state alone).
- **Revisit:** if workflows need long-running human-in-loop or complex sagas → Temporal evaluation (P3).

## ADR-26 — SSE vs WebSockets — **Accepted**

- **Chosen:** Server-Sent Events for job progress.
- **Alternatives:** WebSockets (Socket.IO/ws), polling.
- **Why:** Progress streaming is server→client only; SSE is simpler, auto-reconnects, works through proxies, HTTP/2-friendly. No client→server realtime need exists.
- **Consequences:** Auth via cookie or SSE ticket (EventSource can't set headers); cross-process events need Redis pub/sub (worker→api).
- **Revisit:** if bidirectional live collaboration/cancel-via-channel needed → still can keep REST for commands; SSE suffices.

## ADR-27 — LangGraph checkpoint persistence — **Accepted**

- **Chosen:** Postgres-backed checkpointer keyed by `researchJobId`.
- **Alternatives:** In-memory (lost on restart), Redis, filesystem.
- **Why:** Durable resume after worker crash is a core requirement; Postgres checkpointer keeps everything in one DB; LangGraph supports pluggable savers.
- **Consequences:** Checkpoint tables are LangGraph-internal — separate from app schema conceptually (own migration namespace); must verify current package (`@langchain/langgraph-checkpoint-postgres` or similar — verify name at install).
- **Rule:** Orchestration state ≠ application data. Checkpoints store graph state; reports/sources/findings store results.

## ADR-28 — Local file storage vs S3 — **Accepted (local MVP)**

- **Chosen:** Local `storage/uploads/` volume for MVP; S3 = P2 behind a `StorageProvider` interface.
- **Why:** Zero ops; Docker volume persists; interface keeps migration cheap.
- **Consequences:** No multi-instance file sharing (fine — single host MVP), no CDN. Document row stores `storageKey` not absolute path.

## ADR-29 — Structured JSON vs Markdown reports — **Accepted (both, JSON canonical)**

- **Chosen:** Canonical structured JSON report (Zod-validated) + deterministic Markdown serializer + rendered UI. Never LLM-generate markdown directly.
- **Why:** JSON is queryable, diffable, drives charts/citations/export consistently; markdown is a view. Single source of truth prevents divergence.
- **Consequences:** Writer node outputs sections-as-data; frontend renders; export serializes.

## ADR-30 — Recharts for visualizations — **Accepted**

- **Chosen:** Recharts (per spec) fed by validated dashboard spec JSON.
- **Alternatives:** Chart.js, visx, Tremor/Recharts-based kits, ECharts.
- **Why:** React-native, declarative, sufficient chart types; pairs with spec-driven rendering.
- **Consequences:** Limited exotic chart types — spec vocabulary must stay within Recharts capabilities.

## ADR-31 — Langfuse for AI observability — **Proposed (P1)**

- **Chosen:** Langfuse (self-hostable) for LLM/agent tracing.
- **Alternatives:** LangSmith (vendor-tied), Helicone, OpenTelemetry→Jaeger/Tempo, Arize Phoenix.
- **Why:** Open-source, self-hostable, designed for LangChain/LangGraph callbacks, generous free tier; fits privacy needs (can mask document text).
- **Status:** P1 — basic structured logging + TokenUsage table ship in MVP first.
- **Needs approval:** self-host vs cloud; data-masking policy for document content.

## ADR-32 — Vitest for testing — **Proposed**

- **Chosen:** Vitest across workspace.
- **Alternatives:** Jest (heavier, CJS-legacy), node:test.
- **Why:** ESM-native (repo is `"type": "module"`), fast, Vite-compatible for future web component tests, simple monorepo story.
- **Status:** Proposed — confirm at Phase 12 start; can start earlier per-package.

## ADR-33 — Docker Compose for local infra — **Accepted**

- **Chosen:** Single `docker-compose.yml` for postgres+redis now; app services added later; prod overlay file for deployment.
- **Why:** Matches spec's local-dev target; one command reproduces environment.
- **Consequences:** Compose file becomes the dev/prod contract — keep it clean, use override files not forks.

## ADR-34 — Future Kubernetes + Argo CD — **Deferred (P3)**

- **Decision:** Document target architecture only (STEPS 13 + TRADEOFFS); no manifests until deployment is real.
- **Why:** Premature K8s for a local-first MVP is pure cost. Design choices already made (stateless api/worker, externalized Postgres/Redis, env config, health endpoints) are K8s-compatible, so migration path stays open.
- **Future mapping:** api/worker → Deployments; postgres → RDS or StatefulSet; redis → ElastiCache; uploads → S3; secrets → external-secrets; GitOps → Argo CD syncing this repo's `infrastructure/k8s/` (to be created then).

## ADR-35 — Authentication & authorization — **Proposed**

- **Chosen (proposed):** Email+password, `argon2id` hashing (or bcrypt — verify lib maintenance), short-lived JWT access token + refresh token; httpOnly Secure SameSite cookie for web (avoids localStorage XSS theft and solves SSE auth cleanly); `userId` ownership enforced in service layer on every query.
- **Alternatives:** Session cookies (simpler, stateful); NextAuth/Auth.js (fast but less control); Clerk/Supabase Auth (managed, external dependency); magic links.
- **Why:** MVP needs *basic* auth per spec; JWT+cookie is standard, testable, and SSE-compatible. OAuth/SSO deferred.
- **Needs approval:** password vs magic-link; JWT vs session; whether web uses BFF pattern.
- **Consequences:** Token refresh flow adds endpoints; every repository query must include `userId` scope — enforce via repository pattern + tests.

## ADR-36 — Prompt injection & SSRF prevention — **Accepted**

- **Chosen:** Defense in depth — (a) SSRF guard on every outbound fetch (scheme allowlist, DNS resolve + private-IP block, redirect re-validation, port allowlist, size/time caps); (b) untrusted content (web pages, uploaded docs) wrapped in explicit delimiters with "treat as data" instructions; (c) agents get bounded tool allowlists — no tool can reach internal network or arbitrary URLs beyond search/extract; (d) all structured outputs Zod-validated; (e) citations must resolve to real retrieved chunks; (f) rate limits + resource caps per job.
- **Why:** Uploaded PDFs and web pages are adversarial input by default; LLM output is untrusted until validated.
- **Consequences:** Some legit fetches may be blocked (intranet URLs) — acceptable; document blocked-domain logging.

## ADR-37 — Token & cost budgeting — **Accepted**

- **Chosen:** Per-job budgets (`maxTokens`, `maxCostUsd`, `maxIterations`, `maxSubtasks`, per-agent call caps) checked before every LLM call; `TokenUsage` rows per call; cost table in env-config.
- **Why:** Research jobs fan out to dozens of LLM calls; unbounded = bill shock + runaway graphs. Budgets are a quality gate, not just cost control.
- **Consequences:** Budget exhaustion → graceful degradation (report marked partial) rather than failure — design decision documented in STEPS 8.3.

## ADR-38 — Agent retries & execution limits — **Accepted**

- **Chosen:** Two layers — (a) provider-level retry/fallback (ADR-10) for transient LLM errors; (b) graph-level limits: `maxIterations`, per-node timeout, per-subtask attempt cap, job-level BullMQ attempts with idempotent re-entry via checkpointer.
- **Why:** Distinguish "this call failed" (retry cheaply) from "this research isn't converging" (stop and report limitations).
- **Consequences:** No infinite agent loops by construction; every limit env-tunable and logged.

---

## Open Decisions Requiring Human Approval

| # | Decision | Recommendation | Blocks |
|---|----------|----------------|--------|
| 1 | Primary/backup model IDs (ADR-09) | Gemini flash-class + OpenAI mini-class | Phase 3 |
| 2 | Embedding model + dimension (ADR-19) | Match primary provider, pin single model | Phase 6.4 |
| 3 | Auth mechanism (ADR-35) | Email+password, JWT in httpOnly cookie | Phase 1.4 |
| 4 | Web search provider (ADR-13) | Tavily or Brave — eval both on 10 queries | Phase 4.1 |
| 5 | Langfuse self-host vs cloud + masking (ADR-31) | Self-host compose service, mask doc text | Phase 11 |
| 6 | Prisma pgvector typing approach | `Unsupported("vector(N)")` unless native support confirmed | Phase 0.6 |

*Nothing in this document claims an integration is implemented — all external services (Gemini, OpenAI, search provider, Langfuse) are planned, not built.*
