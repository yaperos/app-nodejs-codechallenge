import { TransactionEventPublisher } from '../../src/transaction/domain/ports/transaction-event.publisher';
import { Transaction } from '../../src/transaction/domain/transaction';

export class RecordingTransactionEventPublisher extends TransactionEventPublisher {
  readonly published: Transaction[] = [];

  publishCreated(transaction: Transaction): Promise<void> {
    this.published.push(transaction);
    return Promise.resolve();
  }
}
