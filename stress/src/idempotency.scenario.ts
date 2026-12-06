import { check, type Check } from './checks.js';
import { config } from './config.js';
import { CREATE_TRANSACTION, graphql, type CreatedTransaction } from './graphql.js';
import { runWithConcurrency } from './pool.js';
import type { Probes } from './probes.js';
import { perSecond } from './stats.js';

export interface IdempotencyReport {
  requests: number;
  elapsed_ms: number;
  per_second: number;
  checks: Check[];
}

/**
 * Scenario B: every Idempotency-Key is sent several times at the same moment (the duplicates
 * of a key are adjacent, so they run concurrently). Exactly one transaction per key must exist.
 */
export async function runIdempotencyScenario(
  run_id: string,
  probes: Probes,
): Promise<IdempotencyReport> {
  const requests = Array.from(
    { length: config.idempotencyKeys * config.idempotencyDuplicates },
    (_, index) => Math.floor(index / config.idempotencyDuplicates),
  );
  // Its own credit account: these transactions must not mix with the load scenario's run.
  const creditAccount = crypto.randomUUID();
  const inputByKey = Array.from({ length: config.idempotencyKeys }, (_, keyIndex) => ({
    accountExternalIdDebit: crypto.randomUUID(),
    accountExternalIdCredit: creditAccount,
    tranferTypeId: 1,
    value: keyIndex + 1,
  }));

  const startedAt = performance.now();
  const results = await runWithConcurrency(requests, config.concurrency, async (keyIndex) => {
    const result = await graphql<CreatedTransaction>(
      CREATE_TRANSACTION,
      { input: inputByKey[keyIndex] },
      { 'Idempotency-Key': `${run_id}-${keyIndex}` },
    );
    return {
      keyIndex,
      id: result.data?.createTransaction.transactionExternalId,
      failed: result.errors !== undefined,
    };
  });
  const elapsedMs = performance.now() - startedAt;

  const idsByKey = new Map<number, Set<string | undefined>>();
  for (const result of results) {
    const ids = idsByKey.get(result.keyIndex) ?? new Set();
    ids.add(result.id);
    idsByKey.set(result.keyIndex, ids);
  }
  const keysWithSeveralIds = [...idsByKey.values()].filter((ids) => ids.size !== 1).length;
  const errors = results.filter((result) => result.failed).length;
  const stored = await probes.transactionsDb.query<{ total: string }>(
    `SELECT count(*) AS total FROM transactions WHERE idempotency_key LIKE $1`,
    [`${run_id}-%`],
  );
  const storedCount = Number(stored.rows[0]?.total ?? 0);

  return {
    requests: requests.length,
    elapsed_ms: Math.round(elapsedMs),
    per_second: perSecond(requests.length, elapsedMs),
    checks: [
      check('No errors', errors === 0, `${errors} failed requests`),
      check(
        'All duplicates of a key get the same transaction',
        keysWithSeveralIds === 0,
        `${keysWithSeveralIds} keys answered with different ids`,
      ),
      check(
        'Exactly one transaction per key',
        storedCount === config.idempotencyKeys,
        `${storedCount} transactions for ${config.idempotencyKeys} keys`,
      ),
    ],
  };
}
