import { Inject, Injectable } from '@nestjs/common';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import type { TransactionView } from '../domain/transaction-view.js';

@Injectable()
export class GetTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
  ) {}

  /** Returns null when the transaction does not exist. */
  execute(transaction_external_id: string): Promise<TransactionView | null> {
    return this.transactions.findView(transaction_external_id);
  }
}
