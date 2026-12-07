import { jest } from '@jest/globals';
import type { Redis } from 'ioredis';
import { RedisHealthProbe } from './redis.health.js';

function createProbe(ping: () => Promise<string>): RedisHealthProbe {
  return new RedisHealthProbe({ ping: jest.fn(ping) } as unknown as Redis);
}

describe('RedisHealthProbe', () => {
  it('reports up when Redis answers PING', async () => {
    const probe = createProbe(() => Promise.resolve('PONG'));

    await expect(probe.check()).resolves.toEqual({ status: 'up' });
  });

  it('reports down without throwing when Redis is unavailable', async () => {
    const probe = createProbe(() => Promise.reject(new Error('Stream isn’t writeable')));

    await expect(probe.check()).resolves.toEqual({ status: 'down' });
  });
});
