import { Logger } from '@nestjs/common';
import type { ShutdownState } from './interfaces/http/health/shutdown-state.js';
import { sleep as defaultSleep } from './shared/sleep.js';

/**
 * How long the instance keeps serving after the signal, with readiness already failing. Longer
 * than the load balancer's health check interval (5 s in docker-compose), so it has stopped
 * routing here before the dependencies close. Kubernetes: a preStop hook plays the same role.
 */
export const SHUTDOWN_DRAIN_DELAY_MS = 6_000;

export interface Closable {
  close(): Promise<void>;
}

/**
 * Orderly shutdown for SIGTERM/SIGINT: (1) fail readiness, (2) keep serving while the load
 * balancer notices, (3) close the application (flush the outbox buffer, disconnect Kafka and the
 * database, close the HTTP server). Without it, a scale-down or a rolling update would send
 * requests to an instance whose database connection is already closed.
 */
export function gracefulShutdown(
  app: Closable,
  state: ShutdownState,
  { drainDelayMs = SHUTDOWN_DRAIN_DELAY_MS, sleep = defaultSleep } = {},
): (signal: string) => Promise<void> {
  const logger = new Logger('Shutdown');
  let started = false;

  return async (signal: string) => {
    if (started) {
      return;
    }
    started = true;
    logger.log({ message: 'Shutting down: draining traffic', signal, drainDelayMs });
    state.startDraining();
    await sleep(drainDelayMs);
    await app.close();
    logger.log({ message: 'Shutdown complete' });
  };
}
