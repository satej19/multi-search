import { config as loadEnv } from 'dotenv';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import pgvector from '@prisma/orm-extension-pgvector/runtime';
import pgTrgm from '@prisma/orm-postgres-contrib/pg_trgm/runtime';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

// Load env for standalone package use; the app entrypoint normally loads
// the monorepo root .env first, and dotenv never overrides set vars.
for (const candidate of [
  fileURLToPath(new URL('../../../../.env', import.meta.url)),
  fileURLToPath(new URL('../../.env', import.meta.url)),
]) {
  if (existsSync(candidate)) loadEnv({ path: candidate });
}

export const contract = contractFromJson<Contract>(contractJson);

export const db = postgres({
  contract,
  url: process.env['DATABASE_URL']!,
  extensions: [pgvector, pgTrgm],
});
