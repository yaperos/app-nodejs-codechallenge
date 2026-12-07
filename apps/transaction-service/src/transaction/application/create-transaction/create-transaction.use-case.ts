import { TransactionTypeNotFoundError } from '../../domain/errors';
import { TransactionEventPublisher } from '../../domain/ports/transaction-event.publisher';
import { TransactionTypeRepository } from '../../domain/ports/transaction-type.repository';
import { TransactionRepository } from '../../domain/ports/transaction.repository';
import { Transaction } from '../../domain/transaction';
import { TransactionResult, toTransactionResult } from '../transaction.result';
import { CreateTransactionCommand } from './create-transaction.command';

export class CreateTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly transactionTypes: TransactionTypeRepository,
    private readonly events: TransactionEventPublisher,
  ) {}

  async execute(command: CreateTransactionCommand): Promise<TransactionResult> {
    // validate before going to the database
    const transaction = Transaction.create(command);

    const type = await this.transactionTypes.findById(command.transactionTypeId);
    if (!type) {
      throw new TransactionTypeNotFoundError(command.transactionTypeId);
    }

    const saved = await this.transactions.save(transaction);
    // Publish after saving. If Kafka fails the transaction stays pending
    // and the POST still returns 201.
    await this.events.publishCreated(saved);

    return toTransactionResult(saved, type.name);
  }
}
