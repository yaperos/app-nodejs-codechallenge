import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { TOPICS, type TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import { EvaluateTransactionUseCase } from '../../application/evaluate-transaction.use-case.js';
import type { TransactionToEvaluate } from '../../domain/transaction-to-evaluate.js';
import { KafkaSubscriber } from '../../infrastructure/kafka/kafka-subscriber.js';
import { parseTransactionCreatedEvent } from './transaction-created.parser.js';

/** Entry point of the anti-fraud flow: every created transaction is evaluated. */
@Injectable()
export class TransactionCreatedHandler implements OnApplicationBootstrap {
  constructor(
    private readonly subscriber: KafkaSubscriber,
    private readonly evaluateTransaction: EvaluateTransactionUseCase,
  ) {}

  onApplicationBootstrap(): void {
    this.subscriber.subscribe(TOPICS.TRANSACTION_CREATED, (message) => this.handle(message.value));
  }

  async handle(raw: string | null): Promise<void> {
    const event = parseTransactionCreatedEvent(raw);
    await this.evaluateTransaction.execute(toTransactionToEvaluate(event));
  }
}

/** Event contract → domain: the value becomes an exact decimal. */
export function toTransactionToEvaluate(event: TransactionCreatedEvent): TransactionToEvaluate {
  return {
    transaction_external_id: event.transaction_external_id,
    account_external_id_debit: event.account_external_id_debit,
    account_external_id_credit: event.account_external_id_credit,
    transaction_type_id: event.transaction_type_id,
    value: new Decimal(event.value),
    created_at: event.created_at,
  };
}
