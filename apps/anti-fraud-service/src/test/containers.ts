import { execFileSync } from 'node:child_process';
import type { ConfigService } from '@nestjs/config';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { EnvironmentVariables } from '../config/environment.js';

export const POSTGRES_IMAGE = 'postgres:17-alpine';

export interface PostgresFixture {
  container: StartedPostgreSqlContainer;
  databaseUrl: string;
}

/** Starts Postgres and applies the real migrations (the CHECK constraint included). */
export async function startPostgres(): Promise<PostgresFixture> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const databaseUrl = container.getConnectionUri();
  execFileSync('npx', ['--no', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
  return { container, databaseUrl };
}

/** Minimal ConfigService for building adapters outside the Nest container. */
export function fakeConfig(
  values: Partial<EnvironmentVariables>,
): ConfigService<EnvironmentVariables, true> {
  return {
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}
