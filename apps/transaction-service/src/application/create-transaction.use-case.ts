import { Inject, Injectable } from '@nestjs/common';
import { TOPICS } from '@yape-transactions/event-contracts';
import type { EventMessage } from '../domain/ports/event-publisher.js';
import {
  TRANSACTION_CATALOG,
  type TransactionCatalog,
} from '../domain/ports/transaction-catalog.js';
import {
  IdempotencyKeyTakenError,
  TRANSACTION_REPOSITORY,
  type IdempotencyRecord,
  type IdempotentTransactionRef,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import {
  TRANSACTION_VALUE_DECIMALS,
  Transaction,
  type NewTransaction,
} from '../domain/transaction.js';
import {
  IdempotencyKeyConflictError,
  TransactionTypeNotFoundError,
} from '../domain/transaction.errors.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { OutboxPublisher } from './outbox-publisher.js';
import { requestHash } from './request-hash.js';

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
   * then hands the event to the micro-batch publisher. It waits neither for Kafka nor for the
   * anti-fraud decision.
   *
   * With an Idempotency-Key, a retry of the same request returns the transaction created the
   * first time (with its current status) instead of creating a duplicate.
   */
  async execute(
    command: CreateTransactionCommand,
    idempotency_key?: string,
  ): Promise<TransactionView> {
    const type_name = this.catalog.findTypeName(command.transaction_type_id);
    if (type_name === undefined) {
      throw new TransactionTypeNotFoundError(command.transaction_type_id);
    }

    if (idempotency_key === undefined) {
      return this.create(command, type_name);
    }

    const idempotency: IdempotencyRecord = {
      key: idempotency_key,
      request_hash: requestHash(command),
    };

    const previous = await this.transactions.findByIdempotencyKey(idempotency_key);
    if (previous) {
      return this.replay(previous, idempotency);
    }

    try {
      return await this.create(command, type_name, idempotency);
    } catch (error) {
      // A concurrent request with the same key was stored first: answer like a retry.
      if (error instanceof IdempotencyKeyTakenError) {
        const winner = await this.transactions.findByIdempotencyKey(idempotency_key);
        if (winner) {
          return this.replay(winner, idempotency);
        }
      }
      throw error;
    }
  }

  private async create(
    command: CreateTransactionCommand,
    type_name: string,
    idempotency?: IdempotencyRecord,
  ): Promise<TransactionView> {
    const transaction = Transaction.create(command);
    const event: EventMessage = {
      topic: TOPICS.TRANSACTION_CREATED,
      key: transaction.transaction_external_id,
      payload: transaction.toCreatedEvent(),
    };

    const outbox_event_id = await this.transactions.saveWithOutboxEvent(
      transaction,
      event,
      idempotency,
    );
    // The event is committed in the outbox: publishing it never delays the response.
    this.outboxPublisher.enqueue({ ...event, id: outbox_event_id });

    return {
      transaction_external_id: transaction.transaction_external_id,
      transaction_type_name: type_name,
      transaction_status_name: this.catalog.statusName(transaction.transaction_status_id),
      value: transaction.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      created_at: transaction.created_at.toISOString(),
    };
  }

  /** Same request → the existing transaction; same key with another request → conflict. */
  private async replay(
    previous: IdempotentTransactionRef,
    idempotency: IdempotencyRecord,
  ): Promise<TransactionView> {
    if (previous.request_hash !== idempotency.request_hash) {
      throw new IdempotencyKeyConflictError();
    }

    const view = await this.transactions.findView(previous.transaction_external_id);
    if (!view) {
      throw new Error(`Transaction ${previous.transaction_external_id} disappeared`);
    }
    return view;
  }
}
