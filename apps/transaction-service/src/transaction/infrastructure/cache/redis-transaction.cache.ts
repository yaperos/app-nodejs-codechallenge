import { Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { TransactionCache } from '../../application/ports/transaction.cache';
import { TransactionResult } from '../../application/transaction.result';
import { TransactionStatus } from '../../domain/transaction-status';
import { describeRedisError, type RedisClient } from './redis.client';
export interface TransactionCacheTtl {
  pendingSeconds: number;
  finalSeconds: number;
}

// A slow Redis must not slow down the request more than this.
const COMMAND_TIMEOUT_MS = 500;

// A pending transaction changes a few moments later, so it is kept only a few seconds.
// The short TTL also limits how long a read that raced with the status update can
// leave the old status in the cache. Approved and rejected never change again.
//
// When Redis fails, reads go to the database. It is logged once when the cache stops
// working and once when it works again, not on every request.
export class RedisTransactionCache
  extends TransactionCache
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(RedisTransactionCache.name);
  private available = true;

  constructor(
    private readonly client: RedisClient,
    private readonly ttl: TransactionCacheTtl,
    private readonly timeoutMs = COMMAND_TIMEOUT_MS,
  ) {
    super();
  }

  // Not awaited: the service starts even if Redis is down, and the client keeps trying.
  onModuleInit(): void {
    this.client.connect().catch((error: unknown) => this.unavailable(error));
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.client.isOpen) {
      await this.client.close();
    }
  }

  async get(transactionExternalId: string): Promise<TransactionResult | undefined> {
    const key = keyOf(transactionExternalId);
    const value = await this.run(() => this.client.get(key));
    if (!value) {
      return undefined;
    }

    const cached = parse(value);
    if (cached) {
      this.logger.debug(`Cache hit for transaction ${cached.transactionExternalId}`);
    }
    return cached;
  }

  async set(transaction: TransactionResult): Promise<void> {
    const seconds =
      transaction.status === TransactionStatus.PENDING
        ? this.ttl.pendingSeconds
        : this.ttl.finalSeconds;
    await this.run(() =>
      this.client.set(keyOf(transaction.transactionExternalId), JSON.stringify(transaction), {
        expiration: { type: 'EX', value: seconds },
      }),
    );
  }

  async delete(transactionExternalId: string): Promise<void> {
    await this.run(() => this.client.del(keyOf(transactionExternalId)));
  }

  private async run<T>(command: () => Promise<T>): Promise<T | undefined> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`no answer in ${this.timeoutMs} ms`)),
        this.timeoutMs,
      );
    });

    try {
      const result = await Promise.race([command(), timeout]);
      if (!this.available) {
        this.available = true;
        this.logger.log('Redis cache is working again');
      }
      return result;
    } catch (error) {
      this.unavailable(error);
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  private unavailable(error: unknown): void {
    if (this.available) {
      this.available = false;
      this.logger.warn(
        `Redis cache unavailable, reading from the database: ${describeRedisError(error)}`,
      );
    }
  }
}

function keyOf(transactionExternalId: string): string {
  return `transaction:${transactionExternalId.toLowerCase()}`;
}

// An entry that can't be read is treated as a miss, the database has the truth.
function parse(value: string): TransactionResult | undefined {
  try {
    const cached = JSON.parse(value) as TransactionResult;
    return {
      ...cached,
      createdAt: new Date(cached.createdAt),
      updatedAt: new Date(cached.updatedAt),
    };
  } catch {
    return undefined;
  }
}
