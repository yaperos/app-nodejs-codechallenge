import { defineConfig, env } from 'prisma/config';

// DATABASE_URL is always required. Commands that never connect (`prisma generate`,
// `prisma migrate diff --from-empty`) still need a datasource, so the Docker build
// passes a placeholder URL to them.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
