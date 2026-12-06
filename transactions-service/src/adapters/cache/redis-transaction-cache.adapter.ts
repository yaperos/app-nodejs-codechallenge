import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from 'redis';
import { Transaction, TransactionStatus } from '../../domain/transaction';
import { TransactionCachePort } from '../../application/ports/transaction-cache.port';

@Injectable()
export class RedisTransactionCacheAdapter
  implements TransactionCachePort, OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RedisTransactionCacheAdapter.name);
  private readonly client: ReturnType<typeof createClient>;
  private readonly ttlSeconds: number;

  constructor(config: ConfigService) {
    const host = config.get<string>('REDIS_HOST', 'localhost');
    const port = Number(config.get('REDIS_PORT', 6379));
    this.ttlSeconds = Number(config.get('REDIS_TTL_SECONDS', 3600));
    this.client = createClient({ url: `redis://${host}:${port}` });
    this.client.on('error', (error) => this.logger.warn(`Redis connection error: ${error.message}`));
  }

  async onModuleInit(): Promise<void> {
    await this.connectIfNeeded();
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client.isOpen) return;
    try {
      await this.client.quit();
    } catch (error) {
      this.logger.warn(`Could not close Redis connection cleanly: ${String(error)}`);
    }
  }

  async getFinal(transactionExternalId: string): Promise<Transaction | null> {
    try {
      if (!(await this.connectIfNeeded())) return null;
      const value = await this.client.get(this.key(transactionExternalId));
      if (!value) return null;

      const transaction = JSON.parse(value) as Transaction;
      if (
        transaction.status !== TransactionStatus.APPROVED &&
        transaction.status !== TransactionStatus.REJECTED
      ) {
        await this.client.del(this.key(transactionExternalId));
        return null;
      }
      transaction.createdAt = new Date(transaction.createdAt);
      return transaction;
    } catch (error) {
      this.logger.warn(`Redis read failed; falling back to PostgreSQL: ${String(error)}`);
      return null;
    }
  }

  async setFinal(transaction: Transaction): Promise<void> {
    if (
      transaction.status !== TransactionStatus.APPROVED &&
      transaction.status !== TransactionStatus.REJECTED
    ) {
      return;
    }

    try {
      if (!(await this.connectIfNeeded())) return;
      await this.client.set(this.key(transaction.transactionExternalId), JSON.stringify(transaction), {
        EX: this.ttlSeconds,
      });
    } catch (error) {
      this.logger.warn(`Redis write failed; PostgreSQL remains the source of truth: ${String(error)}`);
    }
  }

  private key(transactionExternalId: string): string {
    return `transactions:final:${transactionExternalId}`;
  }

  private async connectIfNeeded(): Promise<boolean> {
    if (this.client.isReady) return true;
    try {
      if (!this.client.isOpen) await this.client.connect();
      return this.client.isReady;
    } catch (error) {
      this.logger.warn(`Redis unavailable; continuing with PostgreSQL: ${String(error)}`);
      return false;
    }
  }
}
