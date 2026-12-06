import { Inject, Injectable, Logger } from '@nestjs/common';
import { TRANSACTION_CACHE, type TransactionCache } from '../domain/ports/transaction-cache.js';
import {
  TRANSACTION_CATALOG,
  type TransactionCatalog,
} from '../domain/ports/transaction-catalog.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import { TRANSACTION_STATUS_ID } from '../domain/transaction-status.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { errorMessage } from '../shared/error-message.js';
import { SingleFlight } from './single-flight.js';
import { ttlFor } from './transaction-cache.policy.js';

/**
 * Cache-aside read: only queried transactions are cached. Redis is not critical: if it
 * fails, the read goes to the database and the request still succeeds.
 */
@Injectable()
export class GetTransactionUseCase {
  private readonly logger = new Logger(GetTransactionUseCase.name);
  /** Concurrent misses of the same transaction share one database read and one cache fill. */
  private readonly loads = new SingleFlight<TransactionView | null>();

  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(TRANSACTION_CACHE) private readonly cache: TransactionCache,
    @Inject(TRANSACTION_CATALOG) private readonly catalog: TransactionCatalog,
  ) {}

  /** Returns null when the transaction does not exist. */
  async execute(transactionExternalId: string): Promise<TransactionView | null> {
    const cached = await this.readCache(transactionExternalId);
    if (cached) {
      return cached;
    }

    return this.loads.run(transactionExternalId, () =>
      this.loadAndFillCache(transactionExternalId),
    );
  }

  private async loadAndFillCache(transactionExternalId: string): Promise<TransactionView | null> {
    const view = await this.transactions.findView(transactionExternalId);
    if (view) {
      await this.fillCache(view);
    }
    return view;
  }

  private async readCache(transactionExternalId: string): Promise<TransactionView | null> {
    try {
      return await this.cache.get(transactionExternalId);
    } catch (error) {
      this.warnCacheFailure('read', transactionExternalId, error);
      return null;
    }
  }

  private async fillCache(view: TransactionView): Promise<void> {
    const pendingStatusName = this.catalog.statusName(TRANSACTION_STATUS_ID.PENDING);
    try {
      await this.cache.setIfAbsent(view, ttlFor(view, pendingStatusName));
    } catch (error) {
      this.warnCacheFailure('write', view.transactionExternalId, error);
    }
  }

  private warnCacheFailure(operation: string, transactionExternalId: string, error: unknown) {
    this.logger.warn({
      message: `Cache ${operation} failed; using the database`,
      transactionExternalId,
      error: errorMessage(error),
    });
  }
}
