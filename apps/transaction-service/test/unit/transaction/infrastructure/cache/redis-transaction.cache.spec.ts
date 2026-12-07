import { Logger } from '@nestjs/common';
import type { TransactionResult } from '../../../../../src/transaction/application/transaction.result';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { RedisTransactionCache } from '../../../../../src/transaction/infrastructure/cache/redis-transaction.cache';
import type { RedisClient } from '../../../../../src/transaction/infrastructure/cache/redis.client';

const ID = '01a24c94-1d98-760f-a2f2-2036cbfef4dc';

const pending: TransactionResult = {
  transactionExternalId: ID,
  accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
  accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
  transactionTypeId: 1,
  transactionTypeName: 'IMMEDIATE',
  value: 120.5,
  status: TransactionStatus.PENDING,
  createdAt: new Date('2026-12-05T15:00:00.000Z'),
  updatedAt: new Date('2026-12-05T15:00:00.000Z'),
};

// Keeps values in a map and records the TTL of each set.
class FakeRedis implements RedisClient {
  isOpen = false;
  readonly values = new Map<string, string>();
  readonly ttls = new Map<string, number>();
  failure?: Error;
  hang = false;

  connect(): Promise<unknown> {
    this.isOpen = true;
    return Promise.resolve();
  }

  close(): Promise<unknown> {
    this.isOpen = false;
    return Promise.resolve();
  }

  get(key: string): Promise<string | null> {
    return this.answer(() => this.values.get(key) ?? null);
  }

  set(key: string, value: string, options: { expiration: { value: number } }): Promise<unknown> {
    return this.answer(() => {
      this.values.set(key, value);
      this.ttls.set(key, options.expiration.value);
      return 'OK';
    });
  }

  del(key: string): Promise<number> {
    return this.answer(() => (this.values.delete(key) ? 1 : 0));
  }

  private answer<T>(work: () => T): Promise<T> {
    if (this.hang) {
      return new Promise(() => undefined);
    }
    return this.failure ? Promise.reject(this.failure) : Promise.resolve(work());
  }
}

describe('RedisTransactionCache', () => {
  let redis: FakeRedis;
  let cache: RedisTransactionCache;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;
  let debug: jest.SpyInstance;

  beforeEach(() => {
    redis = new FakeRedis();
    cache = new RedisTransactionCache(redis, { pendingSeconds: 5, finalSeconds: 3600 }, 20);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('gives back what was stored, with real dates', async () => {
    await cache.set(pending);

    const cached = await cache.get(ID);

    expect(cached).toEqual(pending);
    expect(cached?.createdAt).toBeInstanceOf(Date);
    expect(debug).toHaveBeenCalledWith(`Cache hit for transaction ${ID}`);
  });

  it('uses one key per transaction, whatever the case of the id', async () => {
    await cache.set(pending);

    expect([...redis.values.keys()]).toEqual([`transaction:${ID}`]);
    expect(await cache.get(ID.toUpperCase())).toEqual(pending);
  });

  it('keeps a pending transaction for a short time and a final one for longer', async () => {
    const approvedId = '01a24c94-1eea-723d-90b9-5d3ea0e6a892';

    await cache.set(pending);
    await cache.set({
      ...pending,
      transactionExternalId: approvedId,
      status: TransactionStatus.APPROVED,
    });

    expect(redis.ttls.get(`transaction:${ID}`)).toBe(5);
    expect(redis.ttls.get(`transaction:${approvedId}`)).toBe(3600);
  });

  it('misses an unknown transaction', async () => {
    expect(await cache.get(ID)).toBeUndefined();
  });

  it('removes an entry', async () => {
    await cache.set(pending);

    await cache.delete(ID);

    expect(await cache.get(ID)).toBeUndefined();
  });

  it('treats an entry it cannot read as a miss', async () => {
    redis.values.set(`transaction:${ID}`, '{broken');

    expect(await cache.get(ID)).toBeUndefined();
  });

  describe('when Redis fails', () => {
    beforeEach(() => {
      redis.failure = new Error('The client is closed');
    });

    it('misses instead of throwing, and set and delete do nothing', async () => {
      await expect(cache.get(ID)).resolves.toBeUndefined();
      await expect(cache.set(pending)).resolves.toBeUndefined();
      await expect(cache.delete(ID)).resolves.toBeUndefined();
    });

    it('warns once, not on every request', async () => {
      await cache.get(ID);
      await cache.set(pending);
      await cache.get(ID);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        'Redis cache unavailable, reading from the database: The client is closed',
      );
    });

    it('says so when it works again', async () => {
      await cache.get(ID);
      redis.failure = undefined;

      await cache.get(ID);
      await cache.get(ID);

      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith('Redis cache is working again');
    });
  });

  it('gives up on a command that takes too long', async () => {
    redis.hang = true;

    await expect(cache.get(ID)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      'Redis cache unavailable, reading from the database: no answer in 20 ms',
    );
  });

  it('starts connecting without waiting, and a failed connection is only a warning', async () => {
    jest.spyOn(redis, 'connect').mockRejectedValue(new Error('connect ECONNREFUSED'));

    cache.onModuleInit();
    await new Promise(process.nextTick);

    expect(warn).toHaveBeenCalledWith(
      'Redis cache unavailable, reading from the database: connect ECONNREFUSED',
    );
  });

  it('closes the client on shutdown only if it is open', async () => {
    const close = jest.spyOn(redis, 'close');

    await cache.onApplicationShutdown();
    expect(close).not.toHaveBeenCalled();

    cache.onModuleInit();
    await cache.onApplicationShutdown();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
