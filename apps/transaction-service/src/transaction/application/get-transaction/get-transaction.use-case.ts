import { TransactionNotFoundError } from '../../domain/errors';
import { TransactionRepository } from '../../domain/ports/transaction.repository';
import { TransactionCache } from '../ports/transaction.cache';
import { TransactionResult, toTransactionResult } from '../transaction.result';
import { GetTransactionQuery } from './get-transaction.query';

// Cache-aside: the cache first, the database on a miss, then the result goes to the cache.
export class GetTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly cache: TransactionCache,
  ) {}

  async execute(query: GetTransactionQuery): Promise<TransactionResult> {
    const cached = await this.cache.get(query.transactionExternalId);
    if (cached) {
      return cached;
    }

    const transaction = await this.transactions.findByExternalId(query.transactionExternalId);
    if (!transaction) {
      throw new TransactionNotFoundError(query.transactionExternalId);
    }

    // should not happen, the repository always loads the type name
    if (transaction.transactionTypeName === undefined) {
      throw new Error(
        `transaction ${transaction.transactionExternalId} was loaded without its type name`,
      );
    }

    const result = toTransactionResult(transaction, transaction.transactionTypeName);
    await this.cache.set(result);
    return result;
  }
}
