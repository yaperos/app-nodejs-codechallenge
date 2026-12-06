import { Inject, Injectable } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { EventMessage } from '../domain/ports/event-publisher.js';
import {
  TRANSACTION_CATALOG,
  type TransactionCatalog,
} from '../domain/ports/transaction-catalog.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import {
  TRANSACTION_VALUE_DECIMALS,
  Transaction,
  type NewTransaction,
} from '../domain/transaction.js';
import { TransactionTypeNotFoundError } from '../domain/transaction.errors.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { OutboxPublisher } from './outbox-publisher.js';

export type CreateTransactionCommand = NewTransaction;

@Injectable()
export class CreateTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
    @Inject(TRANSACTION_CATALOG) private readonly catalog: TransactionCatalog,
    private readonly outboxPublisher: OutboxPublisher,
  ) {}

  /**
   * Stores the transaction as `pending` together with its `transaction.created` event,
   * then tries to publish the event right away. It does not wait for the anti-fraud decision.
   */
  async execute(command: CreateTransactionCommand): Promise<TransactionView> {
    const type_name = this.catalog.findTypeName(command.transaction_type_id);
    if (type_name === undefined) {
      throw new TransactionTypeNotFoundError(command.transaction_type_id);
    }

    const transaction = Transaction.create(command);
    const event: EventMessage = {
      topic: TOPICS.TRANSACTION_CREATED,
      key: transaction.transaction_external_id,
      payload: transaction.toCreatedEvent(),
    };

    const outbox_event_id = await this.transactions.saveWithOutboxEvent(transaction, event);
    await this.outboxPublisher.tryPublishNow({ ...event, id: outbox_event_id });

    return {
      transaction_external_id: transaction.transaction_external_id,
      transaction_type_name: type_name,
      transaction_status_name: this.catalog.statusName(transaction.transaction_status_id),
      value: transaction.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      created_at: transaction.created_at.toISOString(),
    };
  }
}
