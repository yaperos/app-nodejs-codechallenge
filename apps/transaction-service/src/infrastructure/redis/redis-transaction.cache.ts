import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { TransactionCache } from '../../domain/ports/transaction-cache.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import { REDIS_CLIENT } from './redis.module.js';

/**
 * Versioned with the shape of the cached view: when the shape changes, the version changes, so
 * an entry written by an older release is never read as the new shape (it simply expires).
 */
const KEY_PREFIX = 'transaction:v2:';

export function cacheKey(transactionExternalId: string): string {
  return `${KEY_PREFIX}${transactionExternalId}`;
}

@Injectable()
export class RedisTransactionCache implements TransactionCache {
  private readonly logger = new Logger(RedisTransactionCache.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get(transactionExternalId: string): Promise<TransactionView | null> {
    const cached = await this.redis.get(cacheKey(transactionExternalId));
    if (cached === null) {
      return null;
    }

    try {
      return JSON.parse(cached) as TransactionView;
    } catch {
      // A corrupt entry is treated as a miss: the caller reads the database and refills it.
      this.logger.warn({ message: 'Ignoring a corrupt cache entry', transactionExternalId });
      return null;
    }
  }

  async setIfAbsent(view: TransactionView, ttlSeconds: number): Promise<void> {
    // NX: a reader never overwrites a status written by the decision consumer.
    await this.redis.set(
      cacheKey(view.transactionExternalId),
      JSON.stringify(view),
      'EX',
      ttlSeconds,
      'NX',
    );
  }

  async refreshIfPresent(view: TransactionView, ttlSeconds: number): Promise<void> {
    // XX: only transactions somebody queried are kept in the cache.
    await this.redis.set(
      cacheKey(view.transactionExternalId),
      JSON.stringify(view),
      'EX',
      ttlSeconds,
      'XX',
    );
  }
}
