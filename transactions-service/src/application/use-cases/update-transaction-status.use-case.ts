import { Inject, Injectable } from '@nestjs/common';
import { TransactionStatus } from '../../domain/transaction';
import { TRANSACTION_REPOSITORY } from '../ports/transaction-repository.port';
import type { TransactionRepositoryPort } from '../ports/transaction-repository.port';
import { TRANSACTION_CACHE } from '../ports/transaction-cache.port';
import type { TransactionCachePort } from '../ports/transaction-cache.port';

@Injectable()
export class UpdateTransactionStatusUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepositoryPort,
    @Inject(TRANSACTION_CACHE)
    private readonly cache: TransactionCachePort,
  ) {}

  async execute(transactionExternalId: string, status: TransactionStatus): Promise<void> {
    await this.transactions.updateStatusIfPending(transactionExternalId, status);
    const transaction = await this.transactions.findByExternalId(transactionExternalId);
    if (transaction && transaction.status !== TransactionStatus.PENDING) {
      await this.cache.setFinal(transaction);
    }
  }
}
