import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { TransactionView } from '../../domain/transaction-view.js';
import { startRedis, type RedisFixture } from '../../test/containers.js';
import { cacheKey, RedisTransactionCache } from './redis-transaction.cache.js';
import { REDIS_COMMAND_TIMEOUT_MS, createRedisClient } from './redis.module.js';

/** Generous margin over the command timeout for the round trip and scheduling. */
const FAIL_FAST_MARGIN_MS = 400;

function view(status: string): TransactionView {
  return {
    transactionExternalId: crypto.randomUUID(),
    transactionTypeName: 'Transferencia',
    transactionStatusName: status,
    value: '120.00',
    createdAt: '2026-12-06T12:00:00.000Z',
  };
}

describe('RedisTransactionCache (Redis)', () => {
  let redisFixture: RedisFixture;
  let redis: Redis;
  let cache: RedisTransactionCache;

  beforeAll(async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    redisFixture = await startRedis();
    // The same client configuration the service uses (fail fast, no offline queue).
    redis = createRedisClient(redisFixture.url);
    await new Promise((resolve) => redis.once('ready', resolve));
    cache = new RedisTransactionCache(redis);
  });

  afterAll(async () => {
    redis.disconnect();
    await redisFixture.container.stop();
  });

  it('fills a missing key with its TTL', async () => {
    const pending = view('pending');

    await cache.setIfAbsent(pending, 5);

    await expect(cache.get(pending.transactionExternalId)).resolves.toEqual(pending);
    const ttl = await redis.ttl(cacheKey(pending.transactionExternalId));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(5);
  });

  it('never overwrites an existing key with NX', async () => {
    const approved = view('approved');
    await cache.setIfAbsent(approved, 3_600);

    await cache.setIfAbsent({ ...approved, transactionStatusName: 'pending' }, 5);

    await expect(cache.get(approved.transactionExternalId)).resolves.toMatchObject({
      transactionStatusName: 'approved',
    });
  });

  it('refreshes an existing key with XX and its new TTL', async () => {
    const pending = view('pending');
    await cache.setIfAbsent(pending, 5);

    await cache.refreshIfPresent({ ...pending, transactionStatusName: 'approved' }, 3_600);

    await expect(cache.get(pending.transactionExternalId)).resolves.toMatchObject({
      transactionStatusName: 'approved',
    });
    await expect(redis.ttl(cacheKey(pending.transactionExternalId))).resolves.toBeGreaterThan(5);
  });

  it('never creates a key with XX (transactions nobody queried are not cached)', async () => {
    const approved = view('approved');

    await cache.refreshIfPresent(approved, 3_600);

    await expect(cache.get(approved.transactionExternalId)).resolves.toBeNull();
  });

  it('fails fast when Redis is unavailable, so callers can fall back to the database', async () => {
    const unavailable = createRedisClient('redis://127.0.0.1:1');
    const unavailableCache = new RedisTransactionCache(unavailable);

    const startedAt = Date.now();
    await expect(unavailableCache.get(crypto.randomUUID())).rejects.toThrow();
    const elapsedMs = Date.now() - startedAt;

    expect(elapsedMs).toBeLessThan(REDIS_COMMAND_TIMEOUT_MS + FAIL_FAST_MARGIN_MS);
    unavailable.disconnect();
  });
});
