import { check, type Check } from './checks.js';
import { config } from './config.js';
import {
  batchStatusQuery,
  CREATE_TRANSACTION,
  graphql,
  type BatchStatusResult,
  type CreatedTransaction,
  type CreateTransactionInput,
} from './graphql.js';
import { chunk, runWithConcurrency, sleep } from './pool.js';
import { cacheCounters, deadLetterCount, type Probes } from './probes.js';
import { perSecond, summarize, type LatencySummary } from './stats.js';

/** Values are generated in cents: up to 100000 (1000.00) is approved, above it rejected. */
const MAX_APPROVED_CENTS = 100_000;
const MAX_REJECTED_CENTS = 500_000;
const CENTS_PER_UNIT = 100;
const PENDING = 'pending';

interface PlannedTransaction {
  input: CreateTransactionInput;
  expectedStatus: 'approved' | 'rejected';
}

export interface LoadReport {
  creation: { elapsed_ms: number; per_second: number; errors: number; latency: LatencySummary };
  processing: {
    /** From the first creation request until the last transaction has a final status. */
    until_all_final_ms: number;
    /** Per transaction, from its creation until its final status (database timestamps). */
    per_transaction: LatencySummary;
  };
  reads: { requests: number; latency: LatencySummary; cache_hits: number; cache_misses: number };
  checks: Check[];
}

function randomCents(min: number, max: number): number {
  return min + Math.floor(Math.random() * (max - min + 1));
}

function plan(run_id: string): PlannedTransaction[] {
  return Array.from({ length: config.transactions }, () => {
    const rejected = Math.random() < config.rejectedRatio;
    const cents = rejected
      ? randomCents(MAX_APPROVED_CENTS + 1, MAX_REJECTED_CENTS)
      : randomCents(1, MAX_APPROVED_CENTS);
    return {
      input: {
        accountExternalIdDebit: crypto.randomUUID(),
        // Every transaction of the run shares this account, so SQL can select exactly the run.
        accountExternalIdCredit: run_id,
        tranferTypeId: 1,
        value: cents / CENTS_PER_UNIT,
      },
      expectedStatus: rejected ? 'rejected' : 'approved',
    };
  });
}

/** Scenario A: create many transactions at once and wait until all of them are decided. */
export async function runLoadScenario(run_id: string, probes: Probes): Promise<LoadReport> {
  const deadLettersBefore = await deadLetterCount(probes.kafkaAdmin);
  const cacheBefore = await cacheCounters(probes.redis);
  const planned = plan(run_id);

  // 1. Creation.
  const startedAt = performance.now();
  const created = await runWithConcurrency(planned, config.concurrency, async ({ input }) => {
    const result = await graphql<CreatedTransaction>(CREATE_TRANSACTION, { input });
    return {
      id: result.data?.createTransaction.transactionExternalId,
      failed: result.errors !== undefined || !result.data,
      elapsedMs: result.elapsedMs,
    };
  });
  const creationMs = performance.now() - startedAt;

  // 2. Wait for every final status, polling only the transactions still pending.
  const expectedById = new Map<string, string>();
  created.forEach((result, index) => {
    if (result.id) {
      expectedById.set(result.id, planned[index]?.expectedStatus ?? '');
    }
  });
  const finalStatus = new Map<string, string>();
  const readLatencies: number[] = [];
  let pending = [...expectedById.keys()];
  const deadline = Date.now() + config.timeoutMs;

  while (pending.length > 0 && Date.now() < deadline) {
    const batches = chunk(pending, config.pollBatchSize);
    await runWithConcurrency(batches, config.pollConcurrency, async (ids) => {
      const result = await graphql<BatchStatusResult>(batchStatusQuery(ids));
      readLatencies.push(result.elapsedMs);
      for (const transaction of Object.values(result.data ?? {})) {
        if (transaction && transaction.transactionStatus.name !== PENDING) {
          finalStatus.set(transaction.transactionExternalId, transaction.transactionStatus.name);
        }
      }
    });
    pending = pending.filter((id) => !finalStatus.has(id));
    if (pending.length > 0) {
      await sleep(config.pollIntervalMs);
    }
  }
  const untilAllFinalMs = performance.now() - startedAt;

  // 3. Verification against the databases and Kafka.
  const transactionsRow = await probes.transactionsDb.query<{
    total: string;
    pending: string;
    wrong_status: string;
    p50: number;
    p95: number;
    p99: number;
    max: number;
    mean: number;
  }>(
    `SELECT count(*) AS total,
            count(*) FILTER (WHERE transaction_status_id = 1) AS pending,
            count(*) FILTER (WHERE transaction_status_id <> CASE WHEN value > 1000 THEN 3 ELSE 2 END)
              AS wrong_status,
            percentile_cont(0.50) WITHIN GROUP (ORDER BY latency_ms) AS p50,
            percentile_cont(0.95) WITHIN GROUP (ORDER BY latency_ms) AS p95,
            percentile_cont(0.99) WITHIN GROUP (ORDER BY latency_ms) AS p99,
            max(latency_ms) AS max,
            avg(latency_ms) AS mean
     FROM (SELECT *, extract(epoch FROM updated_at - created_at) * 1000 AS latency_ms
           FROM transactions WHERE account_external_id_credit = $1) AS run`,
    [run_id],
  );
  const outboxRow = await probes.transactionsDb.query<{ total: string }>(
    `SELECT count(*) AS total FROM outbox_events WHERE payload->>'account_external_id_credit' = $1`,
    [run_id],
  );
  const decisionsRow = await probes.antiFraudDb.query<{ total: string; distinct_ids: string }>(
    `SELECT count(*) AS total, count(DISTINCT transaction_external_id) AS distinct_ids
     FROM fraud_decisions WHERE evaluated_payload->>'account_external_id_credit' = $1`,
    [run_id],
  );
  const deadLettersAfter = await deadLetterCount(probes.kafkaAdmin);
  const cacheAfter = await cacheCounters(probes.redis);

  const stats = transactionsRow.rows[0];
  const total = Number(stats?.total ?? 0);
  const creationErrors = created.filter((result) => result.failed).length;
  const apiMismatches = [...finalStatus].filter(
    ([id, status]) => expectedById.get(id) !== status,
  ).length;
  const decisions = decisionsRow.rows[0];

  const checks = [
    check(
      'Creation without errors',
      creationErrors === 0,
      `${config.transactions - creationErrors}/${config.transactions} created`,
    ),
    check('Every transaction stored', total === config.transactions, `${total} rows for the run`),
    check(
      'No transaction left pending',
      Number(stats?.pending ?? 1) === 0 && pending.length === 0,
      `${Number(stats?.pending ?? 0)} pending in the database, ${pending.length} pending in the API`,
    ),
    check(
      'Every status is the expected one (value > 1000 → rejected)',
      Number(stats?.wrong_status ?? 1) === 0 && apiMismatches === 0,
      `${Number(stats?.wrong_status ?? 0)} wrong in the database, ${apiMismatches} wrong in the API`,
    ),
    check(
      'Exactly one anti-fraud decision per transaction',
      Number(decisions?.total ?? 0) === config.transactions &&
        Number(decisions?.distinct_ids ?? 0) === config.transactions,
      `${Number(decisions?.total ?? 0)} decisions, ${Number(decisions?.distinct_ids ?? 0)} distinct`,
    ),
    check(
      'Outbox fully published',
      Number(outboxRow.rows[0]?.total ?? 1) === 0,
      `${Number(outboxRow.rows[0]?.total ?? 0)} events left in the outbox`,
    ),
    check(
      'Nothing sent to the dead-letter queues',
      deadLettersAfter === deadLettersBefore,
      `${deadLettersAfter - deadLettersBefore} new dead letters`,
    ),
  ];

  return {
    creation: {
      elapsed_ms: Math.round(creationMs),
      per_second: perSecond(config.transactions, creationMs),
      errors: creationErrors,
      latency: summarize(created.map((result) => result.elapsedMs)),
    },
    processing: {
      until_all_final_ms: Math.round(untilAllFinalMs),
      per_transaction: {
        count: total,
        mean_ms: Math.round(Number(stats?.mean ?? 0)),
        p50_ms: Math.round(Number(stats?.p50 ?? 0)),
        p95_ms: Math.round(Number(stats?.p95 ?? 0)),
        p99_ms: Math.round(Number(stats?.p99 ?? 0)),
        max_ms: Math.round(Number(stats?.max ?? 0)),
      },
    },
    reads: {
      requests: readLatencies.length,
      latency: summarize(readLatencies),
      cache_hits: cacheAfter.hits - cacheBefore.hits,
      cache_misses: cacheAfter.misses - cacheBefore.misses,
    },
    checks,
  };
}
