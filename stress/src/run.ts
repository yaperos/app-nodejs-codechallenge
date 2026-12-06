import { printChecks } from './checks.js';
import { config } from './config.js';
import { runIdempotencyScenario } from './idempotency.scenario.js';
import { runLoadScenario } from './load.scenario.js';
import { closeProbes, openProbes } from './probes.js';
import { seconds } from './stats.js';

/**
 * Stress test against the running stack (docker compose). Timings are reported, not asserted
 * (they depend on the machine); correctness is asserted and a failure exits with code 1.
 */
const run_id = crypto.randomUUID();
const probes = await openProbes();

console.log(`Stress test ${run_id}`);
console.log(
  `  ${config.transactions} transactions, ${config.concurrency} concurrent requests, ` +
    `~${Math.round(config.rejectedRatio * 100)} % above 1000\n`,
);

try {
  console.log('Scenario A — load');
  const load = await runLoadScenario(run_id, probes);
  console.log(
    `  Creation: ${seconds(load.creation.elapsed_ms)} (${load.creation.per_second} tx/s), ` +
      `latency p50 ${load.creation.latency.p50_ms} ms, p95 ${load.creation.latency.p95_ms} ms, ` +
      `p99 ${load.creation.latency.p99_ms} ms, max ${load.creation.latency.max_ms} ms`,
  );
  console.log(
    `  All transactions final after ${seconds(load.processing.until_all_final_ms)}; ` +
      `per transaction (creation → decision applied): p50 ${load.processing.per_transaction.p50_ms} ms, ` +
      `p95 ${load.processing.per_transaction.p95_ms} ms, p99 ${load.processing.per_transaction.p99_ms} ms, ` +
      `max ${load.processing.per_transaction.max_ms} ms`,
  );
  console.log(
    `  Reads while polling: ${load.reads.requests} batched queries, p50 ${load.reads.latency.p50_ms} ms, ` +
      `p95 ${load.reads.latency.p95_ms} ms; Redis hits ${load.reads.cache_hits}, misses ${load.reads.cache_misses}`,
  );
  printChecks(load.checks);

  console.log('\nScenario B — Idempotency-Key burst');
  const idempotency = await runIdempotencyScenario(run_id, probes);
  console.log(
    `  ${idempotency.requests} requests (${config.idempotencyKeys} keys × ` +
      `${config.idempotencyDuplicates} at once) in ${seconds(idempotency.elapsed_ms)} ` +
      `(${idempotency.per_second} req/s)`,
  );
  printChecks(idempotency.checks);

  const ok = [...load.checks, ...idempotency.checks].every((item) => item.ok);
  console.log(`\nResult: ${ok ? 'PASSED' : 'FAILED'}`);
  console.log(`JSON ${JSON.stringify({ run_id, config: { ...config }, load, idempotency })}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  await closeProbes(probes);
}
