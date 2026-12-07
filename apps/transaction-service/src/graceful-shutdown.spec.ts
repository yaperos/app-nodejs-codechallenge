import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import { gracefulShutdown } from './graceful-shutdown.js';
import { ShutdownState } from './interfaces/http/health/shutdown-state.js';

function setup() {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const steps: string[] = [];
  const state = new ShutdownState();
  const app = {
    close: jest.fn(() => {
      steps.push('close');
      return Promise.resolve();
    }),
  };
  const sleep = jest.fn((milliseconds: number) => {
    steps.push(`drain ${milliseconds} ms (draining: ${state.isDraining})`);
    return Promise.resolve();
  });
  return {
    steps,
    state,
    app,
    shutdown: gracefulShutdown(app, state, { drainDelayMs: 6_000, sleep }),
  };
}

describe('gracefulShutdown', () => {
  afterEach(() => jest.restoreAllMocks());

  it('fails readiness first, keeps serving during the drain delay, then closes the app', async () => {
    const { steps, state, shutdown } = setup();

    await shutdown('SIGTERM');

    expect(state.isDraining).toBe(true);
    expect(steps).toEqual(['drain 6000 ms (draining: true)', 'close']);
  });

  it('runs once even if several signals arrive', async () => {
    const { app, shutdown } = setup();

    await Promise.all([shutdown('SIGTERM'), shutdown('SIGINT')]);

    expect(app.close).toHaveBeenCalledTimes(1);
  });
});
