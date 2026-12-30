# Multi-Research AI

Autonomous multi-agent research platform — web search, document RAG, verified citations,
structured reports and interactive dashboards.

## Stack

- **Web:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, TanStack Query, Recharts
- **API:** Node.js, Express 5, TypeScript, Zod, JWT (httpOnly cookies), pino
- **AI:** LangChain.js / LangGraph.js — Gemini primary, OpenAI fallback
- **Data:** PostgreSQL (Neon) via Prisma ORM v8 + pgvector, Redis + BullMQ
- **Tooling:** pnpm workspaces, Turborepo, Docker Compose

Architecture decisions: `DECISIONS.md` · Implementation roadmap: `STEPS.md` · Trade-offs: `TRADEOFFS.md`

## Prerequisites

- Node.js 20+ and pnpm 12 (`corepack enable`)
- Docker (for Redis)
- A Postgres database (Neon) — set `DATABASE_URL`

## Setup

```bash
pnpm install
cp .env.example .env   # fill in DATABASE_URL, API keys, JWT secrets
pnpm db:up             # starts Redis
pnpm dev               # runs web (:3000), api (:3001), worker via turbo
```

Run pieces individually:

```bash
pnpm --filter api dev          # API only (tsx watch)
pnpm --filter api dev:worker   # worker only
pnpm --filter web dev          # Next.js
pnpm --filter @multi-research/db build   # rebuild db package
```

## API

Base path: `/api/v1` — responses use a `{ success, data, error, meta }` envelope.

| Endpoint | Auth | Description |
|---|---|---|
| `GET /health`, `/health/live`, `/health/ready` | no | liveness/readiness (ready checks DB) |
| `POST /auth/register` | no | email+password signup, sets auth cookies |
| `POST /auth/login` | no | login, sets `mrai_at` + `mrai_rt` httpOnly cookies |
| `POST /auth/refresh` | refresh cookie | rotates token pair |
| `POST /auth/logout` | no | clears cookies |
| `GET /auth/me` | access cookie | current user |

## Layout

```
apps/api        Express API + worker entrypoint
apps/web        Next.js frontend
packages/db     Prisma ORM v8 contract + client (@multi-research/db)
packages/ai     AI orchestration (Phase 3+)
infrastructure/ docker & monitoring configs
prisma/         (superseded by packages/db contract)
storage/uploads local file storage
```

## Status

Phase 0 + Phase 1 complete: foundation, DB contract, auth, API shell.
Next: Phase 3 LLM provider layer (`packages/ai`), then agents/RAG per `STEPS.md`.
