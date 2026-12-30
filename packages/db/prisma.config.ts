import 'dotenv/config';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';
import { definePrismaConfig } from 'prisma/config';
import pgvector from '@prisma/orm-extension-pgvector/control';
import pgTrgm from '@prisma/orm-postgres-contrib/pg_trgm/control';

export default definePrismaConfig({
  orm: ormConfig({
    contract: "./src/prisma/contract.prisma",
    extensions: [pgvector, pgTrgm],
    db: {
      connection: process.env['DATABASE_URL']!,
    },
  }),
});
