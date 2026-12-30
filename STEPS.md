# STEPS.md — Multi-Research AI Implementation Roadmap

Engineering blueprint for an autonomous multi-agent research platform. This document is the
source of truth for *what to build, in what order, and how to know it is done*.

Companion documents:

- `DECISIONS.md` — Architecture Decision Records (ADRs) for every major choice.
- `TRADEOFFS.md` — Technology and architecture trade-off analysis.

## 0. How to read this document

### Priority labels

| Label | Meaning |
|-------|---------|
| **P0** | Required for MVP. Do not skip. |
| **P1** | Important. Ship shortly after MVP if bandwidth allows. |
| **P2** | Advanced. Ship when the core loop is proven. |
| **P3** | Future enhancement. Not scheduled. |

### Task fields

Every task uses this template:

```
### [ID] Task title — P?
- Objective:      why this task exists
- Description:    what to build
- Dependencies:   task IDs that must be complete first
- Files:          files/folders created or modified
- Implementation: concrete engineering instructions
- Output:         observable artifact
- Acceptance:     acceptance criteria (checklist)
- Testing:        how to verify
- Failure cases:  known ways this breaks
- DoD:            definition of done
```

### Current repository state (verified 2026-12-30)

Already present:

- pnpm workspace (`pnpm-workspace.yaml`: `apps/*`, `packages/*`), pnpm 12.31.0, `type: module`
- `turbo` and `typescript` in root devDependencies — **`turbo.json` does not exist yet**
- `apps/api`: Express 5 + TypeScript skeleton with `/health`, `/health/live`, `/health/ready` endpoints (`apps/api/src/index.ts`)
- `apps/web`: Next.js 16.5.3, React 19.3.1, Tailwind CSS 4, ESLint — scaffold page only
- `.env` and `.gitignore` exist; **no `.env.example`, no `docker-compose.yml`, no `packages/ai`, no Prisma**

Gap: no `packages/ai`, no database, no queue, no LLM integration. All of Phase 0+ remains.

---

## Phase 0 — Architecture & Project Foundation

**Phase goal:** A reproducible dev environment where `pnpm dev` starts web + api, Postgres + Redis are reachable, and `turbo` orchestrates builds.

**Phase prerequisites:** repository cloned, pnpm 12.31.0 available (enforced by `packageManager` field).

**Phase completion criteria:** `docker compose up -d` yields healthy Postgres (with pgvector) and Redis; `pnpm dev` runs web on :3000 and api on :3001; `pnpm build` passes through Turborepo; `.env.example` documents every variable.

---

### 0.1 Repository hygiene — P0

- **Objective:** Clean, consistent repo conventions before more code lands.
- **Files:** `.gitignore`, `.env.example`, `README.md`, `.editorconfig`, `.nvmrc` (or `.node-version`).
- **Implementation:** Expand `.gitignore` for `node_modules`, `dist`, `.env`, `*.tsbuildinfo`, `storage/uploads/*` (keep `.gitkeep`), coverage output. Create `.env.example` mirroring every env var introduced in later phases (see §0.4). Write a minimal `README.md` (project name, dev commands, compose usage).
- **Acceptance:** `git status` clean after `pnpm install`; `.env` is gitignored; `.env.example` exists.
- **Testing:** `git check-ignore .env` exits 0.
- **Failure cases:** accidentally committing `.env`; ignoring `storage/uploads/.gitkeep`.
- **DoD:** Files committed; no secrets in repo.

### 0.2 pnpm workspace & Turbo wiring — P0

- **Objective:** Make the existing workspace actually orchestrated.
- **Files:** `turbo.json`, root `package.json` scripts.
- **Implementation:** Add `turbo.json` with tasks: `build` (dependsOn `^build`, outputs `dist/**`, `.next/**`), `dev` (`cache: false`, `persistent: true`), `lint`, `typecheck`, `test`. Add root scripts: `dev`, `build`, `lint`, `typecheck`, `test`, `db:up`, `db:down`.
- **Acceptance:** `pnpm turbo run build --dry=json` lists web and api; `pnpm build` succeeds from clean checkout.
- **Testing:** run `pnpm build`; confirm outputs exist.
- **Failure cases:** Next.js standalone output conflicting with turbo cache keys; missing `outputs` causing stale builds — fix via `outputs` field, don't disable cache.
- **DoD:** One command builds both apps.

### 0.3 Shared TypeScript base config — P0

- **Objective:** Consistent strict TS settings across packages.
- **Files:** `packages/tsconfig.base.json` (new package) or `tsconfig.base.json` at root.
- **Implementation:** Extract common strict options (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `module: nodenext`, `moduleResolution: nodenext`, `target: esnext`, `skipLibCheck`). Have `apps/api` and `packages/ai` extend it. **Do not** force web to extend it if Next.js types conflict — keep web's generated tsconfig.
- **Acceptance:** `pnpm typecheck` passes in all packages; no duplicated divergent configs.
- **Failure cases:** `verbatimModuleSyntax` breaking `import type` usage — fix imports, don't relax the flag.
- **DoD:** All packages share or intentionally diverge with a comment.

### 0.4 Environment management — P0

- **Objective:** Single source of truth for configuration.
- **Files:** `.env.example`, `apps/api/src/config/env.ts`, `packages/ai/src/config.ts`.
- **Implementation:** Use `zod` to parse `process.env` at startup into a typed `env` object. Required: `DATABASE_URL`, `REDIS_URL`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `PORT`, `NODE_ENV`, `UPLOAD_DIR`, `MAX_FILE_SIZE_MB`, `JOB_CONCURRENCY`, token/cost budget vars. Optional with defaults: `EMBEDDING_MODEL`, `PRIMARY_LLM_MODEL`, `FALLBACK_LLM_MODEL`, `LANGFUSE_*`. Fail fast on missing required vars.
- **Acceptance:** API refuses to boot with missing `DATABASE_URL`; `env` object is fully typed; `.env.example` covers every key.
- **Testing:** unit test env parser with missing/invalid vars.
- **Failure cases:** secrets leaking into client bundle — web reads only `NEXT_PUBLIC_API_URL`.
- **DoD:** Zod-validated env in both api and ai package.

### 0.5 Docker Compose infrastructure — P0

- **Objective:** Local Postgres + Redis with pgvector, reproducible on any Linux dev machine.
- **Files:** `docker-compose.yml` (root), `infrastructure/docker/` (override files, init SQL if needed).
- **Implementation:** Services: `postgres` (image `pgvector/pgvector:pg16` or `postgres:16` + `CREATE EXTENSION vector` init script), `redis` (image `redis:7-alpine`, appendonly yes). Named volume for pgdata. Healthchecks on both. Ports: 5432, 6379. Later phases add `api`, `worker`, `web` service definitions to the same file.
- **Acceptance:** `docker compose up -d` → both `healthy`; `psql $DATABASE_URL -c "SELECT * FROM pg_extension WHERE extname='vector'"` returns a row.
- **Testing:** `docker compose ps`; pg_isready; `redis-cli ping`.
- **Failure cases:** pgvector missing from stock postgres image — use `pgvector/pgvector` image or init script; port collisions.
- **DoD:** `pnpm db:up` brings up healthy infra; documented in README.

### 0.6 Database bootstrap & Prisma — P0

- **Objective:** Relational schema foundation with pgvector support.
- **Files:** `prisma/schema.prisma` (root, per spec) — or `packages/db` only if justified (decision ADR-24: keep `prisma/` at root to start).
- **Implementation:** `pnpm add -D prisma` + `pnpm add @prisma/client` in the package that owns DB access (recommend `apps/api` initially, or `packages/db` if worker needs it — see ADR-25). Schema models: `User`, `ResearchJob`, `ResearchTask`, `AgentExecution`, `Document`, `DocumentChunk`, `Source`, `Finding`, `Report`, `Citation`, `TokenUsage`, `ResearchHistory` (see Phase 6 / DECISIONS for relations). Add `Unsupported("vector")`-backed column or `vector(N)` type via Prisma `Unsupported` + raw SQL for the embedding column until Prisma pgvector support stabilizes — **verify current Prisma version support before choosing**.
- **Acceptance:** `pnpm prisma migrate dev` creates schema; `pnpm prisma studio` opens; `prisma generate` succeeds in CI.
- **Testing:** migration applies cleanly on fresh DB; rollback tested.
- **Failure cases:** pgvector type unsupported by Prisma client — use `Unsupported("vector(1536)")` + `$queryRaw` for vector ops; embedding dimension must match model (e.g., 768/1536 — pin one).
- **DoD:** Schema committed, first migration exists, client generated.

### 0.7 API & worker process skeleton — P0

- **Objective:** Two runnable processes from one codebase (modular monolith, ADR-1).
- **Files:** `apps/api/src/worker.ts` (or `apps/api/src/worker/index.ts`), root `package.json` scripts `dev:api`, `dev:worker`, `dev:web`.
- **Implementation:** API process = Express app. Worker process = BullMQ consumer skeleton (Phase 7 wires real jobs). Both import shared code from `packages/ai` and Prisma client. Scripts: `dev` runs all via turbo; `dev:api` / `dev:worker` run individually.
- **Acceptance:** `pnpm dev:api` serves /health; `pnpm dev:worker` starts and idles without crashing.
- **Testing:** both processes start in <5s; graceful SIGTERM shutdown.
- **Failure cases:** worker crashing on empty queue config; missing graceful shutdown causing hung compose stops.
- **DoD:** Both processes runnable and independently testable.

---

## Phase 1 — Backend Foundation

**Phase goal:** Production-grade Express API shell: routing, validation, errors, auth, rate limits, logging — before any AI code.

**Prerequisites:** Phase 0 complete.

**Completion criteria:** All endpoints return the standard response envelope; invalid input → 400 with field errors; unauthenticated → 401; `/api/v1/health` works; request logs are structured JSON.

---

### 1.1 App structure & API versioning — P0

- **Files:** `apps/api/src/app.ts`, `apps/api/src/server.ts`, `apps/api/src/routes/v1/*`, `apps/api/src/middleware/*`.
- **Implementation:** Split `app.ts` (build Express app, mount middleware/routes) from `server.ts` (listen, graceful shutdown). Mount routes under `/api/v1`. Move existing health endpoints under `/api/v1/health` (keep `/health` aliases for compose healthcheck or update compose to new path).
- **Acceptance:** `GET /api/v1/health` → 200; unknown route → standard 404 envelope.
- **DoD:** Clean layered structure: `routes/`, `controllers/`, `services/`, `middleware/`, `lib/`.

### 1.2 Standard response envelope & error handling — P0

- **Files:** `apps/api/src/lib/apiResponse.ts`, `apps/api/src/middleware/errorHandler.ts`, `apps/api/src/lib/errors.ts`.
- **Implementation:** Envelope: `{ success: boolean, data?: T, error?: { code, message, details? }, meta?: { requestId, timestamp } }`. Custom `AppError` class with `statusCode`, `code`. Central `errorHandler` middleware maps `AppError` → status; unknown errors → 500 with requestId, full error logged server-side only.
- **Acceptance:** Every route uses envelope; thrown `AppError(404, 'NOT_FOUND')` produces consistent shape.
- **Testing:** unit tests for envelope + error middleware; integration test for 404/500 paths.
- **DoD:** No route returns ad-hoc JSON.

### 1.3 Request validation with Zod — P0

- **Files:** `apps/api/src/middleware/validate.ts`, per-route schemas in `apps/api/src/schemas/*`.
- **Implementation:** `validate(schema)` middleware parsing `req.body`, `req.query`, `req.params`; on failure → 400 with `error.details` containing field paths (never echo sensitive input).
- **Acceptance:** malformed JSON body → 400; wrong types → field-level errors.
- **DoD:** All mutating endpoints validated; schemas colocated with routes.

### 1.4 Authentication & authorization — P0 (basic)

- **Files:** `apps/api/src/middleware/auth.ts`, `apps/api/src/routes/v1/auth.ts`, Prisma `User` model usage.
- **Implementation:** Email/password or magic-link? **Decision needed (ADR-35): recommend email+password with `bcrypt`/`argon2` hashing + JWT access token (short-lived) — simplest for MVP; flag as Proposed pending approval.** Endpoints: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`. `auth` middleware verifies JWT, attaches `req.user`. Authorization: all research/documents/reports scoped by `userId` — enforce in service layer, not just routes.
- **Acceptance:** protected routes reject missing/invalid token; user A cannot read user B's job by ID.
- **Testing:** integration tests for register/login/forbidden-access.
- **Failure cases:** JWT secret in code — must come from env; token not expiring.
- **DoD:** Auth works end-to-end; ownership enforced.

### 1.5 Rate limiting, security headers, logging — P0

- **Files:** `apps/api/src/middleware/rateLimit.ts`, `securityHeaders.ts`, `apps/api/src/lib/logger.ts`.
- **Implementation:** `express-rate-limit` (or `rate-limiter-flexible` + Redis for distributed later — MVP: in-memory per-IP). Helmet for headers. Pino (or Winston) structured JSON logging with requestId (via `pino-http`), log level from env.
- **Acceptance:** 101st request/min from same IP → 429 with envelope; logs are JSON lines with requestId, method, path, status, duration.
- **DoD:** Logging + headers + rate limit active in all envs.

---

## Phase 2 — Frontend Foundation

**Phase goal:** Next.js app shell with the research workspace UI and API client — functional against a stub API.

**Prerequisites:** Phase 1 (API envelope + auth endpoints).

**Completion criteria:** User can register/login, see workspace, submit a query (stubbed backend OK), view history page, upload files (UI only initially).

---

### 2.1 App shell & design system — P0

- **Files:** `apps/web/app/layout.tsx`, `apps/web/app/(app)/layout.tsx`, `apps/web/components/*`, `apps/web/lib/*`.
- **Implementation:** Route groups: `(auth)` for login/register, `(app)` for workspace. Tailwind 4 theme tokens in `globals.css`. Shared components: `Button`, `Card`, `Input`, `Spinner`, `Toast`, `Badge`. Client-side env: only `NEXT_PUBLIC_API_URL`.
- **Acceptance:** consistent styling; no hardcoded API URLs.
- **DoD:** Layout, nav, and primitives exist.

### 2.2 API client & TanStack Query — P0

- **Files:** `apps/web/lib/api/client.ts`, `apps/web/lib/api/endpoints.ts`, `apps/web/providers/QueryProvider.tsx`.
- **Implementation:** Typed fetch wrapper handling envelope (`success/error`), attaching auth token (httpOnly cookie preferred over localStorage — **decision flagged in ADR-35**), base URL from env. TanStack Query provider with sensible defaults (staleTime, retry). Per-resource hooks: `useResearchJob`, `useResearchHistory`, `useDocuments`.
- **Acceptance:** type-safe calls; 401 triggers redirect to login; errors surface via toast.
- **DoD:** All future API calls go through this client.

### 2.3 Auth flows UI — P0

- **Files:** `apps/web/app/(auth)/login/page.tsx`, `register/page.tsx`.
- **Implementation:** Forms with Zod/RHF validation, error display, redirect to `/research` on success. Token storage strategy per ADR-35.
- **Acceptance:** full register→login→logout cycle works against real API.
- **DoD:** Auth pages production-styled, loading/error states handled.

### 2.4 Research workspace — P0

- **Files:** `apps/web/app/(app)/research/page.tsx`, `components/QueryComposer.tsx`, `components/FileUploader.tsx`.
- **Implementation:** Composer: textarea for query, file dropzone (PDF/DOCX/TXT, client-side type+size validation mirroring server limits), submit button. On submit → `POST /api/v1/research` (may return stub `queued` until Phase 7). Show job status card.
- **Acceptance:** query + files can be composed and submitted; validation errors shown inline.
- **DoD:** Workspace is the app's home screen.

### 2.5 Research history — P0

- **Files:** `apps/web/app/(app)/history/page.tsx`, `components/ResearchCard.tsx`.
- **Implementation:** Paginated list from `GET /api/v1/research` filtered by user; status badges; click → detail page (stub until Phase 10).
- **DoD:** History renders real data from API.

---

## Phase 3 — LLM Integration

**Phase goal:** Provider-agnostic LLM layer with Gemini primary, OpenAI fallback, structured output, token/cost tracking.

**Prerequisites:** Phase 1 (env config), `packages/ai` scaffold (see 3.0).

**Completion criteria:** `packages/ai` can `generateStructured(schema)` against Gemini; on Gemini failure/timeout it retries then falls back to OpenAI; every call records token usage.

---

### 3.0 `packages/ai` scaffold — P0

- **Files:** `packages/ai/package.json`, `packages/ai/src/index.ts`, `packages/ai/tsconfig.json`.
- **Implementation:** New workspace package `@multi-research/ai` (name TBD). Deps: `@langchain/core`, `@langchain/google-genai`, `@langchain/openai`, `zod`. Exports: provider factory, prompt templates, schemas, token tracker interface. Internal structure: `src/providers/`, `src/prompts/`, `src/schemas/`, `src/tracking/`, `src/orchestration/` (added Phase 5).
- **Acceptance:** `pnpm --filter @multi-research/ai build` passes; api can import it.
- **DoD:** Package boundary clean; no Express/Next deps inside.

### 3.1 Provider abstraction — P0

- **Files:** `packages/ai/src/providers/types.ts`, `gemini.ts`, `openai.ts`, `factory.ts`.
- **Implementation:** Interface `LLMProvider { name; generateStructured<T>(opts): Promise<StructuredResult<T>>; generateText(opts): Promise<string> }`. Factory selects primary (Gemini) → fallback (OpenAI) based on env. Wrap LangChain `ChatGoogleGenerativeAI` / `ChatOpenAI` — **verify current package names/versions at install time; do not invent APIs.**
- **Acceptance:** swapping primary/fallback via env works; both providers implement the interface.
- **Testing:** mocked provider tests; integration test gated behind real API keys (skipped in CI without keys).
- **DoD:** One interface, two implementations, env-driven selection.

### 3.2 Structured outputs & prompt templates — P0

- **Files:** `packages/ai/src/schemas/*`, `packages/ai/src/prompts/*`.
- **Implementation:** Zod schemas for every agent output (planner plan, findings, claims, report sections, dashboard spec). Prompt templates as typed functions returning message arrays; system prompts separated from user content; **all external content (web pages, docs) wrapped in delimiters and labeled untrusted** (prompt-injection defense, ADR-36).
- **Acceptance:** `generateStructured` returns Zod-validated objects; invalid model JSON → parse error, not silent garbage.
- **DoD:** No agent returns raw strings where structure is required.

### 3.3 Token tracking & cost — P0

- **Files:** `packages/ai/src/tracking/tokenTracker.ts`, Prisma `TokenUsage` writes via callback.
- **Implementation:** Every LLM call returns `{ result, usage: { inputTokens, outputTokens, model, latencyMs, costUsd? } }`. Cost table per model in config (env-overridable). Persist via injected `recordUsage` callback so `packages/ai` stays DB-agnostic; API/worker wires it to Prisma `TokenUsage`.
- **Acceptance:** each call logs usage; `TokenUsage` rows accumulate per job/user.
- **DoD:** Cost per research job computable from DB.

### 3.4 Retry, fallback & timeout policy — P0

- **Files:** `packages/ai/src/providers/resilience.ts`.
- **Implementation:** Per-provider timeout (env, default ~60s); retry with exponential backoff on 429/5xx (max 2 retries); on exhaustion or specific errors → fallback provider; if both fail → typed `LLMError`. Budget guard: check cumulative job token/cost budget before each call (Phase 8 wires enforcement; interface now).
- **Acceptance:** simulated Gemini failure → OpenAI answers; both down → clean `LLMError`.
- **DoD:** No unbounded retries; fallback observable in logs/traces.

---

## Phase 4 — Single-Agent Research (baseline loop)

**Phase goal:** One research agent that can search the web, extract pages, and produce grounded findings — before multi-agent orchestration.

**Prerequisites:** Phase 3.

**Completion criteria:** Given a query, agent returns findings with source URLs + extracted evidence snippets; end-to-end callable via a test script and later via API.

---

### 4.1 Web search provider abstraction — P0

- **Files:** `packages/ai/src/tools/search/types.ts`, `tavily.ts` (or chosen provider), `factory.ts`.
- **Implementation:** `SearchProvider` interface: `search(query, opts) → SearchResult[]` with `{ title, url, snippet, publishedAt? }`. Pick one provider (recommend Tavily or Brave — **verify pricing/capabilities, mark as Proposed**). Env-configured API key; graceful `SearchUnavailableError`.
- **Acceptance:** query returns ≥1 result; provider swappable via env.
- **DoD:** Search is a tool, not hardcoded in agent.

### 4.2 Web content extraction — P0

- **Files:** `packages/ai/src/tools/extract/`.
- **Implementation:** `extract(url) → { title, text, metadata }`. MVP: fetch HTML → readability-style extraction → markdown-ish text (libraries: `@mozilla/readability` + `jsdom`, or `linkedom` + custom; or provider's extract endpoint). Enforce: timeout, max bytes, content-type check.
- **SSRF protection (P0, ADR-36):** resolve hostname → block private/loopback/link-local IPs (incl. DNS-rebinding recheck after redirect), allowlist http/https only, block non-standard ports, max redirect hops.
- **Acceptance:** extracting a known article returns main text, not nav junk; `http://169.254.169.254/` blocked.
- **DoD:** Extraction is safe-by-default and unit-tested against SSRF cases.

### 4.3 Source model, dedup & evidence schema — P0

- **Files:** `packages/ai/src/schemas/evidence.ts`, `apps/api` Prisma `Source`/`Finding` models.
- **Implementation:** Canonical URL normalization (strip tracking params, lowercase host, strip fragment). Dedup by normalized URL + content hash. Evidence item: `{ claim, quote/snippet, sourceId, url, retrievedAt, confidence }`. Every finding must reference ≥1 source.
- **Acceptance:** duplicate URLs across searches collapse; every finding traceable to a source row.
- **DoD:** Source→evidence mapping is first-class data, not prose.

### 4.4 Baseline research agent — P0

- **Files:** `packages/ai/src/agents/researchAgent.ts`.
- **Implementation:** LangChain agent (or simple tool-calling loop) with tools: `web_search`, `extract_url`. Bounded: max N searches, max N page fetches, max tokens. Output: Zod-validated `ResearchResult { query, findings[], sources[], gaps[] }`. Store sources/findings to DB via service layer.
- **Acceptance:** "top 5 vector databases" query produces findings + sources; respects budgets.
- **Testing:** unit test with mocked search/extract/LLM; one smoke test with real keys (manual).
- **DoD:** Runnable via `pnpm tsx scripts/research-smoke.ts`.

---

## Phase 5 — Agentic AI & LangGraph Orchestration

**Phase goal:** Supervisor-orchestrated multi-agent graph with persistent state — the core differentiator.

**Prerequisites:** Phase 3 (LLM), Phase 4 (tools/schemas), Phase 0.6 (Prisma), Phase 7 partially (jobs) — see dependency map: graph can be built/tested before queue wiring using direct invocation.

**Completion criteria:** `researchGraph.invoke({ query })` runs plan → parallel research → analysis → verification → write → dashboard, persists checkpoints, respects iteration caps, emits progress events.

---

### 5.1 Graph state schema — P0

- **Files:** `packages/ai/src/orchestration/state.ts`.
- **Implementation:** LangGraph `Annotation`/state type: `query, plan, subtasks[], evidence[], findings[], claims[], verifiedClaims[], contradictions[], reportDraft, dashboardSpec, sources[], errors[], iteration, budgets {tokensUsed, costUsd, maxIterations} `. Reducers where nodes append (evidence, findings). Keep orchestration state separate from DB entities (ADR-27).
- **Acceptance:** state serializable to JSON (checkpoint-safe); reducers prevent lost updates in parallel nodes.
- **DoD:** State type is the contract for every node.

### 5.2 Node implementations — P0

Nodes (each = one file in `packages/ai/src/orchestration/nodes/`):

| Node | Responsibility | Key constraints |
|------|---------------|-----------------|
| `planner` | Decompose query → subtasks w/ assigned agent type | Zod output; max subtasks cap |
| `webResearch` | Execute web subtasks (parallel fan-out) | per-subtask budgets; dedup sources |
| `docResearch` | Execute document subtasks via RAG (Phase 6) | stub-safe if no docs attached |
| `analyst` | Synthesize evidence → findings/insights | must cite evidence IDs |
| `verifier` | Extract claims → map to evidence → flag unsupported/contradictions | see Phase 8 for depth |
| `writer` | Generate structured report (summary, sections, tables) | grounded generation only |
| `dashboard` | Emit chart/table spec JSON for frontend | schema-validated |

- **Acceptance:** each node unit-testable with fixture state; no node calls another node's internals.
- **DoD:** All seven nodes implemented behind the state contract.

### 5.3 Graph topology, conditional edges & parallelism — P0

- **Files:** `packages/ai/src/orchestration/graph.ts`.
- **Implementation:** `StateGraph` with supervisor-style routing: planner → conditional edge dispatching to `webResearch`/`docResearch` (can run in parallel via LangGraph's parallel node support or `Send` API) → analyst → verifier → conditional edge (if unsupported claims > threshold AND iterations < max → loop back to research with gap-fill subtasks; else → writer) → dashboard → END. **Bounded:** `maxIterations` (env, default 3) hard-stops loops.
- **Acceptance:** mermaid diagram of graph documented in code/README; loop cap enforced; parallel research nodes actually run concurrently.
- **Failure cases:** verifier↔research infinite loop — mitigated by iteration counter + gap budget.
- **DoD:** Graph compiles; smoke run completes end-to-end.

### 5.4 Checkpointing & persistence — P0

- **Files:** `packages/ai/src/orchestration/checkpointer.ts`, Prisma checkpointer tables.
- **Implementation:** LangGraph checkpointer backed by Postgres. Options: official `@langchain/langgraph-checkpoint-postgres` (**verify package name/version**) or custom saver writing to dedicated tables. Checkpoint key = `researchJobId`. Enables resume after worker crash and SSE replay.
- **Acceptance:** kill worker mid-run → restart → job resumes from last checkpoint (or cleanly fails with resumable state).
- **DoD:** Every graph invoke uses a persistent checkpointer keyed by job ID.

### 5.5 Agent memory (bounded) — P1

- **Files:** `packages/ai/src/orchestration/memory.ts`.
- **Implementation:** Short-term: graph state. Long-term (P1): per-user research memory store (past queries, preferred sources) — table `AgentMemory` or reuse `ResearchHistory`. Keep MVP memory = state + history only.
- **DoD:** P1 only; do not block MVP on long-term memory.

---

## Phase 6 — RAG Implementation

**Phase goal:** Upload → extract → chunk → embed → pgvector → retrieve → grounded answer with citations.

**Prerequisites:** Phase 0.6 (Prisma + pgvector), Phase 3 (embeddings via provider), Phase 5.2 `docResearch` node contract.

**Completion criteria:** Uploaded PDF/DOCX/TXT is searchable; document-agent answers cite chunk-level sources; hybrid retrieval works.

---

### 6.1 Upload pipeline — P0

- **Files:** `apps/api/src/routes/v1/documents.ts`, `apps/api/src/services/documentService.ts`, `storage/uploads/`.
- **Implementation:** `POST /api/v1/documents` (multipart): validate MIME + magic bytes (not just extension), size cap (env), store to `UPLOAD_DIR` with UUID filename, create `Document` row (`status: pending`). Malware scanning = P2 (note in TRADEOFFS). Ownership = `userId`.
- **Acceptance:** valid PDF stored + row created; `.exe` renamed `.pdf` rejected; oversized rejected with clear error.
- **DoD:** Secure upload path; no path traversal (sanitize filename, store outside web root).

### 6.2 Text extraction — P0

- **Files:** `packages/ai/src/rag/extractors/` (`pdf.ts`, `docx.ts`, `txt.ts`).
- **Implementation:** PDF: `pdf-parse`/`unpdf` (verify; watch for native deps). DOCX: `mammoth`. TXT: read + encoding detection. Output normalized text + per-page/section boundaries where possible (preserve page numbers as metadata). Scanned PDFs → mark `needsOcr`, skip gracefully (OCR = P2).
- **Acceptance:** fixtures for each type extract expected text; page numbers preserved for PDFs.
- **DoD:** Extractor interface `extract(buffer, mime) → { text, pages?[] }`.

### 6.3 Chunking — P0

- **Files:** `packages/ai/src/rag/chunking/`.
- **Implementation:** Recursive character text splitter (LangChain `RecursiveCharacterTextSplitter`) as default: chunkSize ~1000 chars, overlap ~200 (env-tunable). Semantic chunking = P2 option behind flag. Split on page boundaries first when page metadata exists, then recursively. Each chunk → `DocumentChunk` row with `documentId, chunkIndex, text, tokenCount?, metadata(json) {page, section, sourceFile}`.
- **Acceptance:** chunks respect size bounds; overlap configured; metadata preserved end-to-end.
- **DoD:** Deterministic chunking (same input → same chunks) for testability.

### 6.4 Embeddings & pgvector storage — P0

- **Files:** `packages/ai/src/rag/embeddings.ts`, Prisma migration for `vector` column, `packages/ai/src/rag/vectorStore.ts`.
- **Implementation:** Embedding via chosen provider model (env `EMBEDDING_MODEL`; Gemini `text-embedding-004` or OpenAI `text-embedding-3-small` — pin dimension, e.g., 768/1536, **one model for MVP**). Store vectors in `DocumentChunk.embedding vector(N)` via raw SQL/Prisma Unsupported type. Create ivfflat or hnsw index (**verify pgvector version/index support; hnsw preferred**). Batch embed with rate-limit handling.
- **Acceptance:** chunks embedded; `SELECT` with `<=>` distance works; index used (`EXPLAIN`).
- **DoD:** Write path: chunk → embed → insert vector; read path: query → embed → ANN search.

### 6.5 Retrieval: semantic + metadata filter + hybrid — P0/P1

- **Files:** `packages/ai/src/rag/retriever.ts`.
- **Implementation:**
  - P0: dense vector search with metadata filters (`documentId IN (...)`, user scoping via join) + topK.
  - P1: hybrid = dense + BM25 (Postgres `tsvector`/`pg_trgm` or `pg_search` — pick one, document in DECISIONS) fused with RRF.
  - P1: reranker (cross-encoder API or LLM-based) on top-N candidates.
- **Acceptance:** filtered retrieval never returns other users' chunks; hybrid improves recall on keyword-heavy queries (eval set).
- **DoD:** Retriever returns `{ chunk, score, source }[]` with provenance.

### 6.6 Context assembly & grounded generation — P0

- **Files:** `packages/ai/src/rag/contextBuilder.ts`, citation mapping in `packages/ai/src/schemas/citation.ts`.
- **Implementation:** Assemble top-K chunks into prompt with explicit `[source: docId#chunkId]` markers; instruct model to cite markers; post-process citations → resolve to `Citation` rows linking claim→chunk→document→page. Reject/strip citations that don't resolve (never trust LLM citation text).
- **Acceptance:** generated answer's citations all resolve to real retrieved chunks; fabricated citation → dropped + logged.
- **DoD:** Grounded generation with verifiable citations.

### 6.7 Retrieval evaluation — P1

- **Files:** `packages/ai/evals/rag/` (or `apps/api/tests/evals/`).
- **Implementation:** Golden Q&A set over fixture docs; metrics: hit-rate@K, MRR, faithfulness (RAGAS-style or simpler LLM-judge). Run in CI nightly, not per-commit.
- **DoD:** Retrieval quality measurable and trending.

---

## Phase 7 — Background Processing (BullMQ)

**Phase goal:** All research runs as durable, observable, retryable jobs — never in the request path.

**Prerequisites:** Phase 0.5 (Redis), Phase 5 (graph), Phase 6 (document pipeline).

**Completion criteria:** `POST /research` enqueues job → worker executes graph → status persisted → SSE streams progress → job survives restart.

---

### 7.1 Queue & job schema — P0

- **Files:** `apps/api/src/queue/` (`queue.ts`, `jobTypes.ts`), `apps/api/src/worker/` processors.
- **Implementation:** BullMQ queues: `research` (main graph), `ingestion` (doc pipeline, Phase 6 upload triggers). Job data: `{ jobId, userId, query, documentIds[] }`. Job ID = researchJobId for idempotency. Attempts/backoff configured; `removeOnComplete/Fail` policy sane.
- **Acceptance:** duplicate submit with same idempotency key doesn't double-enqueue.
- **DoD:** Queue names + payloads typed and versioned.

### 7.2 Worker processors — P0

- **Files:** `apps/api/src/worker/processors/researchProcessor.ts`, `ingestionProcessor.ts`.
- **Implementation:** Processor loads job → marks `ResearchJob.status=running` → invokes graph with checkpointer keyed by jobId → persists report/dashboard/findings → marks `completed`/`failed` with error. Emits progress events (Phase 9) at node boundaries. Document upload enqueues `ingestion` job.
- **Acceptance:** full job lifecycle in DB; failure marks job failed with sanitized error.
- **DoD:** Worker is the only place graphs execute.

### 7.3 Job control: status, retry, cancel, DLQ — P0

- **Files:** API routes `GET /research/:id`, `POST /research/:id/cancel`; worker cancel handler.
- **Implementation:** Statuses: `queued|running|paused?|completed|failed|cancelled`. Retry: BullMQ attempts + manual `POST /:id/retry` (re-enqueue, respecting idempotency). Cancel: set flag in Redis/DB checked at graph node boundaries + BullMQ job removal. Dead-letter: failed jobs after max attempts → `failed` with `error` + retained for inspection (BullMQ failed set acts as DLQ; document it).
- **Acceptance:** cancel mid-run stops at next node boundary; retry creates fresh attempt linked to same job.
- **DoD:** Users can observe and control job lifecycle.

### 7.4 Concurrency & recovery — P0

- **Implementation:** Worker concurrency env (`JOB_CONCURRENCY`, default ~2-4 given LLM costs); per-user concurrency cap optional P1. Recovery: on worker boot, find `running` jobs with stale heartbeat → resume from checkpoint or mark failed-retryable. Graceful shutdown: `worker.close()` waits for current job.
- **Acceptance:** kill -9 worker mid-job → restart → job resumes or cleanly retries.
- **DoD:** No orphaned "running" jobs after restart.

---

## Phase 8 — Research Quality & Verification

**Phase goal:** The system distrusts its own output — claims verified, contradictions surfaced, quality gates enforced.

**Prerequisites:** Phase 5 (verifier node), Phase 6 (citations).

**Completion criteria:** Report contains only verified-or-flagged claims; unsupported claims visible to user; iteration loop demonstrably improves coverage.

---

### 8.1 Claim extraction & evidence mapping — P0

- **Files:** `packages/ai/src/quality/claims.ts`, extend verifier node.
- **Implementation:** Post-report (and pre-report on findings): extract atomic claims via structured LLM call; map each to evidence IDs; classify `supported|partial|unsupported|contradicted`. Store in DB (`Finding`/new `Claim` fields).
- **Acceptance:** sample report → claims list with evidence links; unsupported claims flagged.
- **DoD:** Every factual assertion traceable or flagged.

### 8.2 Contradiction & gap detection — P0

- **Implementation:** Verifier compares claims across sources; semantic similarity + LLM judgment for contradictions; gaps = subtask coverage below threshold. Output feeds conditional edge back to research (Phase 5.3).
- **DoD:** Contradictions appear in report's "Conflicting evidence" section.

### 8.3 Quality gates & budgets — P0

- **Files:** `packages/ai/src/quality/gates.ts`.
- **Implementation:** Gate before writer: min sources, min verified-claim ratio, max unsupported %, iteration budget remaining, token/cost budget remaining. Gate failure → loop or degrade gracefully (report with explicit "limitations" section — never silently ship thin research).
- **Acceptance:** forced-low-evidence run produces report marked low-confidence, not fabricated completeness.
- **DoD:** Quality gates are code, not prompts alone.

### 8.4 Evaluation harness — P1

- **Files:** `packages/ai/evals/` — promptfoo config + RAGAS-style metrics + golden research queries.
- **Implementation:** Promptfoo for prompt regression; RAGAS metrics (faithfulness, answer relevancy, context precision/recall) on fixture set; run manually/nightly.
- **DoD:** Quality regressions detectable before release.

---

## Phase 9 — Real-Time Communication (SSE)

**Phase goal:** Live progress streaming for research jobs.

**Prerequisites:** Phase 7 (job events), Phase 1 (API).

**Completion criteria:** Frontend shows live agent activity, sources discovered, stage transitions, errors — with reconnect.

---

### 9.1 SSE infrastructure — P0

- **Files:** `apps/api/src/routes/v1/events.ts`, `apps/api/src/services/eventBus.ts`.
- **Implementation:** `GET /api/v1/research/:id/events` → SSE stream. Event types: `job.status`, `agent.started`, `agent.completed`, `source.found`, `finding.created`, `error`, `done`. Publisher: in-process EventEmitter for MVP (single API+worker on same host via Redis pub/sub if separated — **decision: use Redis pub/sub from day one since worker is a separate process; in-process emitter won't cross processes**). Persist events to `AgentExecution`/event log table for replay on reconnect (Last-Event-ID resume).
- **Acceptance:** connect mid-job → receive replayed events then live tail; disconnect/reconnect resumes.
- **DoD:** SSE is the only realtime channel (ADR-26).

### 9.2 Frontend SSE consumer — P0

- **Files:** `apps/web/lib/api/sse.ts`, `components/ResearchProgress.tsx`.
- **Implementation:** `EventSource`-based hook (auth via cookie or short-lived ticket — EventSource can't set headers; **if bearer tokens used, issue `?token=` SSE ticket endpoint**). Render timeline of agent activity + sources feed.
- **DoD:** Progress UI live-updates during a real job.

---

## Phase 10 — Reports & Dashboards

**Phase goal:** Rich output: structured report + interactive visualizations + export.

**Prerequisites:** Phase 5 (writer/dashboard nodes), Phase 9 (progress), Phase 2 (UI).

**Completion criteria:** Completed job renders full report with citations, charts, source explorer; export to Markdown/PDF works.

---

### 10.1 Report data model & generation — P0

- **Files:** `packages/ai/src/schemas/report.ts`, Prisma `Report`/`Citation`, writer node output.
- **Implementation:** Structured JSON report: `{ title, executiveSummary, sections[{heading, body, citations[]}], comparisonTables[], findings[], contradictions[], limitations[], metadata }`. Store as JSONB + rendered Markdown. Markdown generation = deterministic serializer (not LLM).
- **Acceptance:** report JSON validates; markdown export faithful to JSON.
- **DoD:** Single source of truth = structured JSON; all renderers consume it.

### 10.2 Dashboard spec & Recharts rendering — P0

- **Files:** `packages/ai/src/schemas/dashboard.ts`, `apps/web/components/charts/*`.
- **Implementation:** Dashboard node emits typed spec: `{ charts: [{type: 'bar'|'line'|'radar'|'table', title, data, xKey, series[]}] }` — constrained vocabulary the frontend can render safely (no arbitrary code). Recharts components map spec → charts. Comparison example: radar/bar comparing vector DBs across architecture/performance/pricing/etc.
- **Acceptance:** spec validates; unknown chart type rejected; XSS-safe (no `dangerouslySetInnerHTML` on model output — render as text/escaped).
- **DoD:** Interactive dashboards render from validated specs.

### 10.3 Report UI, source explorer & export — P0/P1

- **Files:** `apps/web/app/(app)/research/[id]/page.tsx`, `components/ReportView.tsx`, `SourceExplorer.tsx`, export endpoint.
- **Implementation:** P0: report page with summary, sections, inline citations (click → source panel showing chunk text + URL), charts grid. P1: `GET /research/:id/export?format=md|json`; PDF via print CSS or `puppeteer` (P2 — prefer print-to-PDF first).
- **Acceptance:** citations clickable to evidence; export downloads valid file.
- **DoD:** Report page is the product's centerpiece and fully data-driven.

---

## Phase 11 — Observability

**Phase goal:** See everything: traces, tokens, cost, agent behavior, infra metrics.

**Prerequisites:** Phase 3 (usage tracking), Phase 7 (jobs), running system.

**Completion criteria:** Every LLM call traced in Langfuse; job/agent metrics in Prometheus; dashboards in Grafana.

---

### 11.1 Structured logging & request tracing — P0

- **Implementation:** Pino everywhere; requestId propagated into job → graph → LLM calls → logs. Correlation: `jobId`, `traceId` fields on every log line.
- **DoD:** Given a jobId, all its logs are queryable.

### 11.2 Langfuse LLM tracing — P0/P1

- **Files:** `packages/ai/src/observability/langfuse.ts`.
- **Implementation:** P1 (can defer to post-MVP but cheap to add): wrap provider calls with Langfuse callbacks/tracing; record model, tokens, latency, prompt/completion (with PII/redaction consideration — **documents may be sensitive; add `LANGFUSE_MASK` option, default mask document text**). Self-host or cloud per env.
- **DoD:** Traces visible per research job in Langfuse UI.

### 11.3 Prometheus & Grafana — P1

- **Files:** `infrastructure/monitoring/prometheus.yml`, `grafana/provisioning/`, `/metrics` endpoint.
- **Implementation:** `prom-client` exposing: http request duration/count, job queue depth, job duration, LLM call latency, token usage counters, agent node durations. Compose services `prometheus`, `grafana` (P1 — can be compose profile `monitoring`).
- **DoD:** Grafana dashboard shows job throughput, LLM cost/day, error rates.

---

## Phase 12 — Testing & Security

**Phase goal:** Confidence to change code; hardened against realistic abuse.

**Prerequisites:** all prior phases (tests land alongside, hardened here).

**Completion criteria:** CI green; security checklist passed; eval suites runnable.

---

### 12.1 Test pyramid — P0

- **Files:** `**/*.test.ts`, `**/*.spec.ts`, `apps/api/tests/`, `packages/ai/tests/`, `packages/ai/evals/`.
- **Implementation (Vitest, ADR-32):**
  - Unit (P0): chunking, URL normalization, SSRF guard, env parser, schemas, citation resolver, state reducers.
  - Integration (P0): API endpoints w/ test DB (separate schema or testcontainers — **verify; simpler: dedicated `multi_research_test` DB**), BullMQ flow with real Redis, RAG pipeline on fixture docs.
  - Agent workflow (P0): graph run with mocked providers asserting node order, budgets, checkpointing.
  - E2E (P1): Playwright — register → upload → research → view report (against staging env).
  - Eval (P1): Phase 8.4/6.7 suites.
- **DoD:** `pnpm test` runs unit+integration; CI runs same.

### 12.2 Security hardening — P0

- **Implementation checklist (each = small task):**
  - Prompt injection: untrusted-content delimiters, instruction hierarchy in system prompts, output validation, tool allowlists (no agent tool can hit internal network — SSRF guard covers).
  - SSRF: Phase 4.2 protections applied to *all* fetch paths incl. redirects & metadata fetches.
  - Uploads: magic-byte validation, size caps, storage outside static serving, AV scan = P2.
  - Secrets: env-only, `.env` gitignored, no secrets in logs (redaction middleware), rotate-on-leak doc.
  - Isolation: every query scoped `userId`; document/chunk/source joins enforce ownership; tests prove cross-user access denied.
  - Resource limits: max file size, max pages/doc, max chunks/doc, max query length, max subtasks, token/cost budgets, rate limits on expensive endpoints.
  - Headers/CORS: helmet, explicit CORS origins (no `*` with credentials).
- **DoD:** Security checklist in this doc all ticked; dedicated tests for SSRF, cross-user access, oversize upload.

### 12.3 Secrets & config management — P0

- **Implementation:** `.env.example` complete; document rotation; production uses platform secrets (deferred — local dev uses `.env`). Optional: `dotenvx`/sealed secrets = P3.
- **DoD:** No secret exists outside env/secrets manager.

---

## Phase 13 — Production Readiness

**Phase goal:** Deployable artifacts + path to real environments. Everything here is P1/P2/P3 — MVP stays on Docker Compose.

---

### 13.1 Dockerfiles & compose prod profile — P1

- **Files:** `infrastructure/docker/Dockerfile.api`, `Dockerfile.web`, `Dockerfile.worker` (or one multi-stage), `docker-compose.prod.yml`.
- **Implementation:** Multi-stage Node builds (pnpm fetch → build → slim runtime, non-root user). Compose prod profile: api + worker replicas, postgres, redis, no source mounts. Healthchecks wired to `/api/v1/health/ready` (checks DB+Redis).
- **DoD:** `docker compose -f docker-compose.yml -f docker-compose.prod.yml up` runs full stack.

### 13.2 CI/CD — P1

- **Files:** `.github/workflows/ci.yml`, `deploy.yml`.
- **Implementation:** CI: install → typecheck → lint → unit tests → build → (integration tests w/ compose services). Deploy (P2): build images → push registry → (future) Argo CD sync. Branch protection on `main`.
- **DoD:** PR checks required; green pipeline reproducible.

### 13.3 DB migrations in deploys — P1

- **Implementation:** `prisma migrate deploy` as release step (init container or job), never `migrate dev` in prod. Backup before migrate (documented script).
- **DoD:** Zero-downtime-safe migration procedure documented.

### 13.4 Backup, performance & docs — P1/P2

- **P1:** `pg_dump` cron script + restore test; load test script (k6/artillery) for API; job throughput benchmark.
- **P2:** Runbook (incident response, job stuck, provider outage), cost dashboard review, AWS architecture doc (ECS/RDS/ElastiCache/S3 mapping — ADR-34).
- **P3:** Kubernetes manifests + Argo CD app definitions (structure only, not deployed).

---

## MVP Scope Definition (strict)

### MVP = P0 only (Phases 0–10 P0 items + 12.1/12.2 P0 + minimal 11.1)

Complete user journey required:

1. Register/login (basic auth) → research workspace.
2. Enter query; optionally upload PDF/DOCX/TXT.
3. Files validated → stored → ingestion job → chunked → embedded → pgvector.
4. Submit research → BullMQ job → LangGraph supervisor run (planner, web+doc research, analyst, verifier, writer, dashboard nodes).
5. SSE streams progress live.
6. Report page: executive summary, sections, comparison tables, citations→evidence, Recharts dashboards.
7. History page lists past research; revisit any completed job.
8. Fallback LLM provider, token tracking, quality gates v1, error handling throughout.
9. `docker compose up` runs the whole system locally.

### Explicitly excluded from MVP

| Feature | Priority |
|---------|----------|
| Kubernetes / Argo CD deployment | P3 |
| Multi-region, Kafka, microservices | P3 |
| Fine-tuning, custom embedding models | P3 |
| Long-term agent memory beyond history | P1/P2 |
| OCR for scanned PDFs | P2 |
| Semantic chunking, reranker, RAGAS CI | P1/P2 |
| PDF export (beyond print), email notifications | P2 |
| Multi-tenant billing, SSO/SAML, teams | P3 |
| Prometheus/Grafana stack, Langfuse | P1 (Langfuse P1, metrics P1) |
| Playwright E2E | P1 |
| S3 storage, virus scanning | P2/P3 |

---

## Implementation Dependency Map

```
Phase 0 (foundation)
 ├─ 0.1 hygiene ──► everything
 ├─ 0.2 turbo ──► all builds
 ├─ 0.4 env ──► 0.6, 3.x, 6.x, 7.x
 ├─ 0.5 compose infra ──► 0.6, 7.x, 9.x, 11.x
 └─ 0.6 prisma ──► 1.4(auth users), 4.3(sources), 6.x(chunks), 7.x(jobs), 10.1(reports)

Phase 1 backend ──► Phase 2 frontend (needs API), Phase 9 (needs routes)
Phase 2 frontend ──► Phase 10.3 (report UI), 9.2 (SSE consumer)
Phase 3 LLM ──► Phase 4 (agent), Phase 5 (nodes), Phase 6.4 (embeddings)
Phase 4 single-agent ──► Phase 5 (reuses tools/schemas), Phase 6.5? no—independent
Phase 5 graph ──► Phase 7.2 (worker invokes graph), Phase 8 (verifier depth), Phase 9 events
Phase 6 RAG ──► Phase 5.2 docResearch node (can stub first), Phase 7.1 ingestion queue
Phase 7 queue ──► Phase 9.1 (events need job lifecycle), Phase 2.4 real submit
Phase 8 quality ──► Phase 5.3 conditional edges final tuning, Phase 10 report content
Phase 9 SSE ──► Phase 10.3 live progress UX
Phase 10 reports ──► end of MVP loop
Phase 11 observability ──► after 3/7 (parallel-friendly, P1)
Phase 12 tests/security ──► continuous; hardening gate before "done"
Phase 13 production ──► last; P1+ only
```

**Critical path to MVP:** 0 → 1 → 3 → 4 → 5 → 6 → 7 → 9 → 10 (+2 throughout, +12 gates).

Parallelizable early: Phase 2 (frontend) can start once 1.1–1.3 exist, mocking later endpoints. Phase 6.1–6.3 (upload/extract/chunk) can start once Prisma + storage exist, before embeddings.

---

## First Task for the Developer

**Task 0.1 — Repository hygiene** (30 min):

1. Expand `.gitignore` (add `dist/`, `*.tsbuildinfo`, `storage/uploads/*`, `.env`, coverage).
2. Create `.env.example` with every variable named in §0.4.
3. Write minimal `README.md` (name, prereqs, `pnpm install`, `docker compose up -d`, `pnpm dev`).
4. Commit.

Then **Task 0.5 — Docker Compose** (Postgres+pgvector, Redis) since everything downstream needs it, followed by **0.6 Prisma schema**.

---

## Version-Verification Checklist (do not skip)

Before implementing, verify current stable versions/APIs for:

- `@langchain/langgraph` + checkpointer package name for Postgres (`@langchain/langgraph-checkpoint-postgres`?)
- `@langchain/google-genai`, `@langchain/openai` — current majors, structured output API (`withStructuredOutput` signature)
- `pgvector` Prisma support status (native type vs `Unsupported`)
- PDF extraction lib (`unpdf` vs `pdf-parse` — maintenance status)
- Web search provider choice (Tavily/Brave/Exa — pricing + capabilities)
- Embedding model dims (Gemini `text-embedding-004` = 768; OpenAI `text-embedding-3-small` = 1536 — pick ONE for MVP)
- Next.js 16 specifics — see `apps/web/AGENTS.md` warning: APIs differ from training data; read `node_modules/next/dist/docs/` before frontend work
- Prisma 7 / TypeScript 7 compatibility notes (repo already pins `typescript@^7.1.2`)
