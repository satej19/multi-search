# TRADEOFFS.md — Technology & Architecture Trade-off Analysis

For every comparison: the problem, realistic alternatives, pros/cons, operational complexity,
cost, scalability, developer experience, final recommendation, and the conditions under which
the recommendation should change.

Companion docs: `STEPS.md` (what to build), `DECISIONS.md` (why — ADR references inline).

Guiding principle: **optimize for a working end-to-end MVP first; every choice keeps a
documented upgrade path.**

---

## Architecture

### Modular monolith vs microservices (ADR-01)

- **Problem:** How to structure a system with API, background workers, AI orchestration, and RAG without drowning in distributed-systems overhead.
- **Alternatives:** (a) Microservices — api, worker, rag-service, llm-gateway as separate deployables; (b) modular monolith — one codebase, `api` + `worker` processes, shared packages; (c) serverless functions.
- **Microservices:**
  - *Pros:* independent scaling/deploys, tech heterogeneity, blast-radius isolation.
  - *Cons:* service discovery, distributed tracing, N pipelines, distributed transactions for job state, network latency on every call, huge ops burden for a small team.
- **Modular monolith:**
  - *Pros:* one deployable unit, in-process calls, single DB transactions, fast iteration, easy local dev (`docker compose`).
  - *Cons:* shared fate (a memory leak in graph execution can hurt API if co-located — mitigated by separate processes), scaling is per-process not per-module, discipline needed to prevent module coupling.
- **Ops complexity:** monolith ≪ microservices. **Cost:** monolith ≪. **Scalability:** monolith scales vertically + horizontally via replicas of api/worker; adequate until ~10x MVP load. **DX:** monolith ≫.
- **Recommendation:** Modular monolith (Accepted). **Change when:** a module needs independent scaling (e.g., GPU-bound embedding workers), a team >5 needs ownership boundaries, or a component must be polyglot (Python ML sidecar).

### Synchronous vs asynchronous processing

- **Problem:** Research jobs take minutes and fan out to many LLM calls — can't hold HTTP requests open.
- **Alternatives:** (a) sync request/response; (b) async job + polling; (c) async job + SSE progress.
- **Sync:** simplest but times out (LLM jobs >> any sane HTTP timeout) — rejected outright.
- **Async + polling:** works, simple client, but latency in progress updates and wasted requests.
- **Async + SSE:** job row is source of truth; SSE streams events; client can poll as fallback. Slightly more infra (event bus across processes) but the spec demands live progress.
- **Recommendation:** BullMQ job + Postgres status + SSE events (Accepted). **Change when:** bidirectional realtime needed (still keep REST for commands; SSE remains fine).

### Central supervisor vs decentralized agents

- **Problem:** Who decides what agents do next — a router or peer negotiation?
- **Alternatives:** (a) supervisor/planner graph (LangGraph conditional edges); (b) decentralized agent group chat (AutoGen-style); (c) single agent with many tools.
- **Supervisor:** explicit control flow, enforceable budgets/iteration caps, deterministic quality gates; con = central planner can bottleneck creativity and adds a node to design well.
- **Decentralized:** emergent behavior, harder to bound cost/loops, harder to test, "agents debating" burns tokens unpredictably.
- **Single agent:** simplest, but no parallel web/doc research, weaker separation of concerns, prompt becomes enormous.
- **Recommendation:** Supervisor + specialized nodes (Accepted, ADR-11). **Change when:** research domains need emergent multi-perspective debate — revisit as an *optional* agent type, not the architecture.

### Single agent vs multi-agent

- **Problem:** One generalist vs specialists.
- **Trade-off:** Multi-agent costs more orchestration + tokens (each agent re-ingests context) but wins on: parallelism, specialized prompts/schemas, verifiability (verifier is a separate check), observability per role.
- **Recommendation:** Multi-agent with tight state contract (Accepted). Single-agent-with-tools remains as fallback path inside `researchAgent` for simple queries (cost optimization, P2).

---

## Backend

### Express vs NestJS (ADR-05)

- **Express:** minimal, unopinionated, full control; con = you build structure yourself (we do: routes/controllers/services/middleware). Mature, huge ecosystem, every middleware exists.
- **NestJS:** batteries-included (DI, modules, guards, interceptors), structure enforced; con = decorator magic, heavier abstraction over Express/Fastify, more concepts to learn, can fight non-standard needs (SSE, streams).
- **Ops/cost:** same runtime. **Scalability:** identical (both Node). **DX:** NestJS wins for large teams wanting guardrails; Express wins for small teams wanting transparency.
- **Recommendation:** Express 5 (already scaffolded — switching cost > benefit). **Change when:** team grows and consistency across many developers matters more than flexibility.

### Node.js vs Python (ADR-06)

- **Node:** one language end-to-end; LangChain.js/LangGraph.js first-class; shared types/schemas with frontend; con = AI eval ecosystem (RAGAS, some embedding libs) is Python-first — we shell out or reimplement metrics.
- **Python:** richer AI/ML ecosystem, best LangGraph maturity arguably, con = second runtime, second deployable, IPC boundary for every LLM call, duplicated schema definitions (Pydantic vs Zod), slower full-stack iteration for a small team.
- **Recommendation:** Node.js everywhere (Accepted). **Change when:** we adopt Python-only tooling in-process (custom embedding models, heavy eval pipelines) — then a Python *sidecar* for evals/batch jobs, not a rewrite.

### REST vs GraphQL

- **Problem:** API style for a system with deeply nested report data.
- **REST:** simple, cacheable, SSE-friendly, every tool supports it; con = report page may need multiple calls (job + report + sources) — solved by aggregate endpoints.
- **GraphQL:** precise fetching, single round-trip for nested report+citations; con = complexity, caching harder, SSE/subscription story separate, overkill for our client count (one frontend).
- **Recommendation:** REST + aggregate endpoints (Accepted implicitly). **Change when:** multiple external clients with divergent data needs appear.

---

## Agentic AI

### LangGraph vs CrewAI vs AutoGen (ADR-07)

- **LangGraph:** explicit state graph, checkpointing, conditional/parallel edges, durable execution — matches our supervisor + bounded loops + resume requirements. Con: more code, steeper mental model, JS version younger than Python.
- **CrewAI:** role/goal/backstory agents, fast prototyping, readable; con = less control over loops/budgets, checkpointing less mature, "crew" metaphor can hide runaway delegation.
- **AutoGen:** conversational agent framework, strong for chat/coding teams; con = group-chat model fits dialogue better than DAG research pipelines; cost control harder.
- **Recommendation:** LangGraph.js (Accepted). **Change when:** prototyping speed matters more than control (could spike CrewAI for comparison in a throwaway branch — P3).

### LangChain vs direct provider SDKs (ADR-08)

- **LangChain:** tool-calling abstractions, `withStructuredOutput`, LangGraph interop, provider swapping; con = abstraction leaks, API churn between versions, occasional "magic" behavior.
- **Direct SDKs (`@google/genai`, `openai`):** full control, fewer deps, stable APIs; con = we reimplement tool loops, structured output parsing, retry/fallback per provider, and LangGraph node glue.
- **Recommendation:** LangChain inside a thin internal `LLMProvider` interface (Accepted). The interface is the hedge: if LangChain becomes a liability, swap internals without touching agents.
- **Change when:** LangChain JS lags a needed feature or churn breaks repeatedly — the interface makes migration cheap.

### Single LLM vs multi-provider

- **Problem:** Vendor risk, outages, cost optimization, quality hedging.
- **Alternatives:** (a) one provider only; (b) primary+fallback; (c) per-task model routing (cheap model for extraction, strong for synthesis).
- **One provider:** simplest; con = outage = product down, no pricing leverage.
- **Primary+fallback:** small complexity (one extra adapter + failover policy), big resilience win. Spec mandates it.
- **Per-task routing:** optimal cost/quality but adds a routing layer + eval burden — P2 refinement.
- **Recommendation:** Primary (Gemini) + fallback (OpenAI) per-call failover (Accepted, ADR-10). **Change when:** cost/quality data justifies per-task routing (P2).

### Sequential vs parallel agents

- **Problem:** Evidence gathering across subtasks/documents.
- **Sequential:** simpler state, deterministic order; con = linear latency (10 subtasks × 30s = 5min before analysis even starts).
- **Parallel:** wall-clock ≈ slowest subtask; con = shared-state reducers needed, higher peak rate-limit pressure on LLM/search APIs, cost same but bursty.
- **Recommendation:** Parallel fan-out for independent research subtasks; sequential for dependent stages (Accepted, ADR-12). Concurrency caps per provider prevent 429 storms.
- **Change when:** provider rate limits make bursts unreliable → add bounded concurrency (semaphore) — planned anyway.

### Agent memory vs stateless workflows

- **Problem:** Should agents remember across jobs?
- **Stateless + checkpoints:** graph state per job, resume on crash; research history in DB for user-facing revisit. Predictable, cheap, private.
- **Long-term memory:** per-user preferences, learned source quality, cross-job knowledge — valuable but adds storage design, relevance retrieval, privacy surface, and "what does the agent believe" debugging.
- **Recommendation:** MVP = state + history only (P1 for richer memory, ADR in STEPS 5.5). **Change when:** users repeatedly research similar domains and history-based personalization shows measurable quality gain.

---

## RAG

### RAG vs long-context prompting

- **Problem:** Ground answers in user documents.
- **Long-context:** dump all extracted text into prompt — dead simple, no retrieval infra; con = cost scales linearly with corpus, context limits, "lost in the middle" attention degradation, no citation granularity.
- **RAG:** retrieve relevant chunks → prompt stays small → citations map to chunks; con = retrieval quality becomes the bottleneck, more infra (embeddings, vector index, chunking pipeline).
- **Scale math:** MVP corpora = user uploads, likely <500 chunks/doc, <50 docs/user → ~25k chunks/user worst case. Long-context could technically hold it, but cost per query (~100k+ tokens) vs RAG (~5-10k) is 10x, and citations get fuzzy.
- **Recommendation:** RAG (Accepted, ADR-16). **Change when:** corpora stay tiny (<~2k chunks total) AND cost proves trivial — then long-context is a legitimate simplification for a "lite mode."

### Fixed vs semantic chunking (ADR-17)

- **Fixed (recursive char):** deterministic, cheap, predictable citations; con = can split topics mid-thought.
- **Semantic (embedding-similarity boundaries):** respects topic shifts; con = nondeterministic-ish, extra embedding cost, harder to debug/test, citation stability suffers.
- **Recommendation:** Fixed default, page-aware (Accepted). **Change when:** evals show boundary-split errors dominating retrieval misses on real documents.

### Dense vs sparse retrieval (ADR-22)

- **Dense (embeddings):** semantic matching ("vector db" ≈ "embedding store"); con = weak on exact tokens (product names, error codes, rare terms).
- **Sparse (BM25/tsvector):** exact keyword matching, no embedding needed; con = misses paraphrases.
- **Recommendation:** Dense for MVP, hybrid (dense+BM25, RRF fusion) P1 (Accepted). This is the single highest-value retrieval upgrade — keyword-heavy technical queries are common in research.
- **Change when:** never "change" — hybrid is strictly better when implemented; it's a P1 scheduling choice, not an either/or.

### Vector search vs hybrid search — covered above; also:

### Reranking vs no reranking (ADR-23)

- **No rerank:** topK by vector distance → prompt. Fast, cheap.
- **Rerank:** cross-encoder/LLM scores top-20 → take top-5. Better precision on ambiguous queries; con = extra latency (~100-500ms) + cost per query.
- **Recommendation:** P1. Ship MVP without; add when citation precision complaints or eval scores justify. **Change trigger:** context-precision metric <0.7 on eval set.

### pgvector vs Qdrant vs Pinecone vs Weaviate (ADR-21)

| | pgvector | Qdrant | Pinecone | Weaviate |
|---|---|---|---|---|
| New infra | none (in Postgres) | service | managed SaaS | service |
| Consistency w/ relational | same DB, FK-enforced | app-level | app-level | app-level |
| Filtering | SQL joins | payload filters | metadata filters | properties |
| Scale ceiling | ~millions (HNSW) | ~billions | unlimited (managed) | ~billions |
| Ops burden | none extra | medium | low (but cost) | medium-high |
| Cost | $0 extra | self-host free | per-vector pricing | self-host free |
| Escape hatch | migrate to any | — | — | — |

- **Recommendation:** pgvector (Accepted). **Change when:** (a) corpus >~5M chunks, (b) p95 retrieval >500ms, (c) need advanced vector features (multi-vector, quantization at scale) — then Qdrant (self-host) is the natural migration; `VectorStore` interface (STEPS 6.5) keeps it contained.

### Managed embedding APIs vs local models (ADR-19)

- **API (Gemini/OpenAI):** zero ops, consistent with LLM providers, cheap at our scale (~$0.02-0.13/1M tokens); con = data leaves infra, per-token cost, rate limits.
- **Local (bge-m3, multilingual-e5 via transformers.js/Ollama):** free at scale, private, no rate limits; con = model hosting (GPU or slow CPU), ops burden, quality below frontier APIs for some languages.
- **Recommendation:** API embeddings, single pinned model (Proposed, ADR-19). **Change when:** document volume makes embedding cost material (>~$50/mo) or privacy requirements forbid external calls — then local model behind same `EmbeddingProvider` interface.

---

## Data

### PostgreSQL vs MongoDB (ADR-20)

- **Postgres:** relational integrity for jobs/sources/citations, pgvector built-in, Prisma mature, transactions; con = schema migrations discipline, less flexible for schemaless blobs (we don't need schemaless — report is Zod-validated JSONB anyway).
- **MongoDB:** flexible docs; con = no native vector (needs Atlas Vector Search = managed dependency), weaker relational guarantees for ownership chains (user→job→task→source→citation), another system to operate.
- **Recommendation:** PostgreSQL (Accepted). **Change when:** essentially never for this domain — the data is inherently relational.

### Prisma vs Drizzle (ADR-24)

- **Prisma:** schema-first, migrations, generated types, Studio; con = heavier client, pgvector needs `Unsupported`+raw SQL workaround, query engine overhead, occasional migration lock-in feel.
- **Drizzle:** SQL-like, lighter, edge-friendly, pgvector possibly more natural; con = less polished migrations story, smaller ecosystem, fewer debugging tools.
- **Recommendation:** Prisma (Accepted) — DX and team velocity win; vector ops isolated in `vectorStore.ts` so ORM quirks don't leak. **Change when:** Prisma's vector/type limitations repeatedly block features, or bundle/runtime size becomes an issue (edge deployment).

### Redis vs database-backed queues (ADR-25)

- **Redis+BullMQ:** purpose-built, fast, retries/DLQ/concurrency/priority built-in; con = another service, queue state is ephemeral (we keep system-of-record in Postgres anyway).
- **pg-boss/graphile-worker:** queue in Postgres — one less service, transactional enqueue with job row; con = less feature-rich than BullMQ, Postgres becomes queue+app DB (fine at MVP scale actually).
- **SQS/RabbitMQ/Temporal:** managed/durable but external dependency or heavy ops; Temporal ideal for complex sagas but a whole platform.
- **Recommendation:** Redis+BullMQ (Accepted). **Honorable mention:** pg-boss is a legitimate lighter alternative — if we want to drop Redis entirely for MVP, it's a one-afternoon swap since the queue interface is thin. **Change when:** infra minimization becomes priority (pg-boss) or workflows need Temporal-grade durability (P3).

### Local storage vs S3 (ADR-28)

- **Local volume:** zero ops, fast, private; con = single-host, no CDN, backup = volume snapshots.
- **S3:** durable, scalable, presigned URLs, lifecycle policies; con = another service + egress cost + IAM complexity.
- **Recommendation:** Local for MVP behind `StorageProvider` interface (Accepted). **Change when:** multi-instance deployment or file sizes grow — interface makes it a config change.

---

## Communication

### SSE vs WebSockets (ADR-26)

- **SSE:** unidirectional server→client, auto-reconnect, simple, HTTP-native; con = one-way (fine — commands go via REST), proxy buffering edge cases (solved with correct headers/heartbeat).
- **WebSockets:** bidirectional, lower per-message overhead at high frequency; con = more complex (auth, reconnect, scaling via sticky sessions/Redis adapter), overkill for progress events at human-readable rates.
- **Polling:** dead simple; con = latency + wasted requests; keep as fallback for restrictive proxies.
- **Recommendation:** SSE (Accepted). **Change when:** we need sub-second bidirectional interaction (live collaborative editing — not on roadmap).

### Polling vs event-driven updates

- Covered by SSE choice; note hybrid: status endpoint (`GET /research/:id`) stays pollable as SSE fallback — cheap insurance.

---

## Infrastructure

### Docker Compose vs Kubernetes (ADR-33/34)

- **Compose:** one file, `docker compose up`, matches local-dev goal; con = not a production orchestrator (no self-healing, no rolling deploys).
- **Kubernetes:** production-grade orchestration; con = massive complexity (cluster, ingress, operators, GitOps) with zero benefit until real deployment exists.
- **Recommendation:** Compose now, K8s documented as P3 target (Accepted/Deferred). Design is already K8s-compatible (stateless processes, externalized state, health endpoints, env config) so migration is additive, not a rewrite.
- **Change when:** deployment target becomes real — then manifests + Argo CD per STEPS 13.4.

### GitHub Actions vs other CI

- **GHA:** integrated with repo host, free tier generous, marketplace; con = vendor coupling (irrelevant — repo is on GitHub).
- **Alternatives:** GitLab CI, CircleCI, Buildkite — all fine, none better enough to switch.
- **Recommendation:** GitHub Actions (spec-aligned, Accepted implicitly). **Change when:** repo moves hosts.

### Langfuse vs LangSmith (ADR-31)

- **Langfuse:** open-source, self-hostable, LangChain-native callbacks, trace→session→user model fits research jobs; con = younger ecosystem, self-host ops if chosen.
- **LangSmith:** deepest LangChain integration, best debugging UX; con = SaaS-only (data leaves infra — document text privacy concern), pricing at scale.
- **Others:** Helicone (gateway/proxy model, nice for cost tracking), Arize Phoenix (OTel-based, strong evals).
- **Recommendation:** Langfuse, self-hosted in compose (P1, Proposed) with document-text masking. **Change when:** privacy allows cloud → LangSmith becomes viable; or eval needs dominate → Phoenix for evals specifically.

### Prometheus/Grafana vs hosted monitoring

- **Prom/Grafana self-hosted:** free, standard, compose-friendly; con = two more services to run, dashboards need building.
- **Hosted (Datadog/Grafana Cloud/BetterStack):** zero ops, nicer UX; con = cost, data egress.
- **Recommendation:** P1 — start with structured logs + `TokenUsage` table + `/metrics` endpoint; add Prom/Grafana compose profile when dashboards are actually needed. **Change when:** team lacks ops bandwidth → Grafana Cloud free tier covers it.

---

## Cross-Cutting Trade-off Principles

1. **Interface everything external** (LLM, search, embeddings, storage, vector store) — every "change when" above is cheap because of this.
2. **Postgres is the system of record; everything else is transport/cache.** BullMQ, SSE, checkpoints all rebuildable from Postgres state.
3. **P0 = boring and reliable; P1/P2 = ambitious.** No MVP feature depends on a P1+ component.
4. **Budgets are features.** Every fan-out (agents, chunks, searches) has a cap — cost control and loop safety are the same mechanism.
5. **Untrusted in, validated out.** Web pages and uploads are adversarial; LLM output is untrusted until Zod-validated and citation-resolved.

## Top 5 Decisions Most Likely to Need Revisiting

| Rank | Decision | Trigger to revisit |
|------|----------|--------------------|
| 1 | pgvector (ADR-21) | corpus >5M chunks or p95 >500ms → Qdrant |
| 2 | Node-only AI stack (ADR-06) | need Python-native models/evals in-process |
| 3 | Dense-only retrieval MVP (ADR-22) | eval recall low on keyword queries → pull hybrid forward from P1 |
| 4 | Local file storage (ADR-28) | multi-instance deploy or large files → S3 |
| 5 | Single embedding model (ADR-19) | multilingual corpus quality issues → evaluate multilingual-e5/bge-m3 local |
