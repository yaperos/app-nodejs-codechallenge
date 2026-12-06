import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Transaction } from '../../domain/transaction';
import { TRANSACTION_REPOSITORY } from '../ports/transaction-repository.port';
import type { TransactionRepositoryPort } from '../ports/transaction-repository.port';
import { TRANSACTION_CACHE } from '../ports/transaction-cache.port';
import type { TransactionCachePort } from '../ports/transaction-cache.port';
import { TransactionStatus } from '../../domain/transaction';

@Injectable()
export class GetTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepositoryPort,
    @Inject(TRANSACTION_CACHE)
    private readonly cache: TransactionCachePort,
  ) {}

  async execute(transactionExternalId: string): Promise<Transaction> {
    const cached = await this.cache.getFinal(transactionExternalId);
    if (cached) return cached;

    const transaction = await this.transactions.findByExternalId(transactionExternalId);
    if (!transaction) {
      throw new NotFoundException(`Transaction ${transactionExternalId} was not found`);
    }
    if (transaction.status !== TransactionStatus.PENDING) {
      await this.cache.setFinal(transaction);
    }
    return transaction;
  }
}
