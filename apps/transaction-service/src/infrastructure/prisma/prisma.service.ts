import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { EnvironmentVariables } from '../../config/environment.js';
import { SERVICE_NAME } from '../../config/service.js';
import { PrismaClient } from '../../generated/prisma/client.js';

/**
 * When every connection of the pool is busy, a query waits at most this long for one and then
 * fails with a clear error, instead of queueing forever.
 */
const DATABASE_CONNECTION_TIMEOUT_MS = 5_000;

/**
 * Limits of every database session, so nothing waits forever under load:
 * - statement: every query is a single-row or batch operation; a longer one is a problem.
 * - lock: a statement waiting for a row lock gives up (e.g. deleting outbox rows the relay holds)
 *   instead of piling up connections.
 * - idle in transaction: a transaction left open (a stuck process) is closed, releasing its
 *   locks and letting vacuum clean the tables. It must exceed the longest transaction (the
 *   outbox relay's in transaction-service, 10 s).
 */
export const SESSION_LIMITS_MS = {
  statement: 5_000,
  lock: 2_000,
  idleInTransaction: 15_000,
} as const;

/** Server settings sent when each connection opens (libpq `options`). */
export const SESSION_OPTIONS = [
  `-c statement_timeout=${SESSION_LIMITS_MS.statement}`,
  `-c lock_timeout=${SESSION_LIMITS_MS.lock}`,
  `-c idle_in_transaction_session_timeout=${SESSION_LIMITS_MS.idleInTransaction}`,
  // Identifies the service in pg_stat_activity.
  `-c application_name=${SERVICE_NAME}`,
].join(' ');

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: ConfigService<EnvironmentVariables, true>) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        // Per instance: replicas × pool size must fit in Postgres' max_connections.
        max: config.get('DATABASE_POOL_SIZE', { infer: true }),
        connectionTimeoutMillis: DATABASE_CONNECTION_TIMEOUT_MS,
        options: SESSION_OPTIONS,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
