function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

/** All parameters can be overridden with environment variables. */
export const config = {
  /** Scenario A: transactions to create. */
  transactions: numberEnv('STRESS_TRANSACTIONS', 10_000),
  /** Requests in flight at the same time. */
  concurrency: numberEnv('STRESS_CONCURRENCY', 100),
  /** Share of transactions above 1000 (expected to be rejected). */
  rejectedRatio: numberEnv('STRESS_REJECTED_RATIO', 0.3),
  /** Longest wait for every transaction to reach a final status. */
  timeoutMs: numberEnv('STRESS_TIMEOUT_MS', 600_000),
  /** Scenario B: distinct Idempotency-Keys, each sent several times at once. */
  idempotencyKeys: numberEnv('IDEMPOTENCY_KEYS', 500),
  idempotencyDuplicates: numberEnv('IDEMPOTENCY_DUPLICATES', 5),
  /** Transactions queried per GraphQL request (aliases) while waiting for final statuses. */
  pollBatchSize: 50,
  pollConcurrency: 10,
  pollIntervalMs: 500,

  transactionServiceUrl: requiredEnv('TRANSACTION_SERVICE_URL'),
  transactionsDatabaseUrl: requiredEnv('TRANSACTIONS_DATABASE_URL'),
  antiFraudDatabaseUrl: requiredEnv('ANTI_FRAUD_DATABASE_URL'),
  kafkaBrokers: requiredEnv('KAFKA_BROKERS').split(','),
  redisUrl: requiredEnv('REDIS_URL'),
} as const;
