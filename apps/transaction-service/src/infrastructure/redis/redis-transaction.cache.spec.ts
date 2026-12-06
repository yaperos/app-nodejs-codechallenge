import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { TransactionView } from '../../domain/transaction-view.js';
import { RedisTransactionCache } from './redis-transaction.cache.js';

const VIEW: TransactionView = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  transaction_type_name: 'Transferencia',
  transaction_status_name: 'pending',
  value: '120.00',
  created_at: '2026-12-06T12:00:00.000Z',
};
const KEY = `transaction:${VIEW.transaction_external_id}`;

function setup(stored: string | null = null) {
  const redis = {
    get: jest.fn(() => Promise.resolve(stored)),
    set: jest.fn(() => Promise.resolve('OK')),
  };
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  return { redis, cache: new RedisTransactionCache(redis as unknown as Redis) };
}

describe('RedisTransactionCache', () => {
  afterEach(() => jest.restoreAllMocks());

  it('reads and parses a cached transaction', async () => {
    const { redis, cache } = setup(JSON.stringify(VIEW));

    await expect(cache.get(VIEW.transaction_external_id)).resolves.toEqual(VIEW);
    expect(redis.get).toHaveBeenCalledWith(KEY);
  });

  it('returns null on a miss', async () => {
    const { cache } = setup(null);

    await expect(cache.get(VIEW.transaction_external_id)).resolves.toBeNull();
  });

  it('treats a corrupt entry as a miss', async () => {
    const { cache } = setup('{not json');

    await expect(cache.get(VIEW.transaction_external_id)).resolves.toBeNull();
  });

  it('fills the cache only if the key is absent (NX)', async () => {
    const { redis, cache } = setup();

    await cache.setIfAbsent(VIEW, 5);

    expect(redis.set).toHaveBeenCalledWith(KEY, JSON.stringify(VIEW), 'EX', 5, 'NX');
  });

  it('refreshes the cache only if the key exists (XX)', async () => {
    const { redis, cache } = setup();

    await cache.refreshIfPresent(VIEW, 3_600);

    expect(redis.set).toHaveBeenCalledWith(KEY, JSON.stringify(VIEW), 'EX', 3_600, 'XX');
  });
});
