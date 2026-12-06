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
const runId = crypto.randomUUID();
const probes = await openProbes();

console.log(`Stress test ${runId}`);
console.log(
  `  ${config.transactions} transactions, ${config.concurrency} concurrent requests, ` +
    `~${Math.round(config.rejectedRatio * 100)} % above 1000\n`,
);

try {
  console.log('Scenario A — load');
  const load = await runLoadScenario(runId, probes);
  console.log(
    `  Creation: ${seconds(load.creation.elapsedMs)} (${load.creation.perSecond} tx/s), ` +
      `latency p50 ${load.creation.latency.p50Ms} ms, p95 ${load.creation.latency.p95Ms} ms, ` +
      `p99 ${load.creation.latency.p99Ms} ms, max ${load.creation.latency.maxMs} ms`,
  );
  console.log(
    `  All transactions final after ${seconds(load.processing.untilAllFinalMs)}; ` +
      `per transaction (creation → decision applied): p50 ${load.processing.perTransaction.p50Ms} ms, ` +
      `p95 ${load.processing.perTransaction.p95Ms} ms, p99 ${load.processing.perTransaction.p99Ms} ms, ` +
      `max ${load.processing.perTransaction.maxMs} ms`,
  );
  console.log(
    `  Reads while polling: ${load.reads.requests} batched queries, p50 ${load.reads.latency.p50Ms} ms, ` +
      `p95 ${load.reads.latency.p95Ms} ms; Redis hits ${load.reads.cacheHits}, misses ${load.reads.cacheMisses}`,
  );
  printChecks(load.checks);

  console.log('\nScenario B — Idempotency-Key burst');
  const idempotency = await runIdempotencyScenario(runId, probes);
  console.log(
    `  ${idempotency.requests} requests (${config.idempotencyKeys} keys × ` +
      `${config.idempotencyDuplicates} at once) in ${seconds(idempotency.elapsedMs)} ` +
      `(${idempotency.perSecond} req/s)`,
  );
  printChecks(idempotency.checks);

  const ok = [...load.checks, ...idempotency.checks].every((item) => item.ok);
  console.log(`\nResult: ${ok ? 'PASSED' : 'FAILED'}`);
  console.log(`JSON ${JSON.stringify({ runId, config: { ...config }, load, idempotency })}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  await closeProbes(probes);
}
