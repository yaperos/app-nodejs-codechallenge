import { Inject, Injectable, Logger } from '@nestjs/common';
import { Redis } from 'ioredis';
import type { TransactionCache } from '../../domain/ports/transaction-cache.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import { REDIS_CLIENT } from './redis.module.js';

const KEY_PREFIX = 'transaction:';

function cacheKey(transaction_external_id: string): string {
  return `${KEY_PREFIX}${transaction_external_id}`;
}

@Injectable()
export class RedisTransactionCache implements TransactionCache {
  private readonly logger = new Logger(RedisTransactionCache.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  async get(transaction_external_id: string): Promise<TransactionView | null> {
    const cached = await this.redis.get(cacheKey(transaction_external_id));
    if (cached === null) {
      return null;
    }

    try {
      return JSON.parse(cached) as TransactionView;
    } catch {
      // A corrupt entry is treated as a miss: the caller reads the database and refills it.
      this.logger.warn({ message: 'Ignoring a corrupt cache entry', transaction_external_id });
      return null;
    }
  }

  async setIfAbsent(view: TransactionView, ttl_seconds: number): Promise<void> {
    // NX: a reader never overwrites a status written by the decision consumer.
    await this.redis.set(
      cacheKey(view.transaction_external_id),
      JSON.stringify(view),
      'EX',
      ttl_seconds,
      'NX',
    );
  }

  async refreshIfPresent(view: TransactionView, ttl_seconds: number): Promise<void> {
    // XX: only transactions somebody queried are kept in the cache.
    await this.redis.set(
      cacheKey(view.transaction_external_id),
      JSON.stringify(view),
      'EX',
      ttl_seconds,
      'XX',
    );
  }
}
