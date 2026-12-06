import { Inject, Injectable } from '@nestjs/common';
import { decideTransaction } from '../../domain/anti-fraud-rule';
import type {
  TransactionCreatedEvent,
  TransactionStatusUpdatedEvent,
} from '../transaction-events';
import { TRANSACTION_STATUS_PUBLISHER } from '../ports/transaction-status-publisher.port';
import type { TransactionStatusPublisherPort } from '../ports/transaction-status-publisher.port';

@Injectable()
export class ValidateTransactionUseCase {
  constructor(
    @Inject(TRANSACTION_STATUS_PUBLISHER)
    private readonly statusPublisher: TransactionStatusPublisherPort,
  ) {}

  async execute(event: TransactionCreatedEvent): Promise<TransactionStatusUpdatedEvent> {
    const result: TransactionStatusUpdatedEvent = {
      transactionExternalId: event.transactionExternalId,
      status: decideTransaction(Number(event.value)),
      decidedAt: new Date().toISOString(),
    };
    await this.statusPublisher.publish(result);
    return result;
  }
}
