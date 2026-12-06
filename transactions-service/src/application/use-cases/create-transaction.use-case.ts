import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  getTransactionTypeName,
  Transaction,
  TransactionStatus,
} from '../../domain/transaction';
import type { TransactionCreatedEvent } from '../events/transaction-events';
import { TRANSACTION_REPOSITORY } from '../ports/transaction-repository.port';
import type { TransactionRepositoryPort } from '../ports/transaction-repository.port';

export interface CreateTransactionInput {
  accountExternalIdDebit: string;
  accountExternalIdCredit: string;
  tranferTypeId: number;
  value: number;
}

@Injectable()
export class CreateTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY)
    private readonly transactions: TransactionRepositoryPort,
  ) {}

  async execute(input: CreateTransactionInput): Promise<Transaction> {
    const createdAt = new Date();
    const transaction: Transaction = {
      transactionExternalId: randomUUID(),
      accountExternalIdDebit: input.accountExternalIdDebit,
      accountExternalIdCredit: input.accountExternalIdCredit,
      transferTypeId: input.tranferTypeId,
      transactionTypeName: getTransactionTypeName(input.tranferTypeId),
      value: input.value,
      status: TransactionStatus.PENDING,
      createdAt,
    };
    const event: TransactionCreatedEvent = {
      transactionExternalId: transaction.transactionExternalId,
      value: transaction.value,
      createdAt: createdAt.toISOString(),
    };

    await this.transactions.createWithOutbox(transaction, event);
    return transaction;
  }
}
