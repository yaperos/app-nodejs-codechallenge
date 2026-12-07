import { Transaction } from '../transaction';

export abstract class TransactionEventPublisher {
  // Should not throw: the transaction is already saved, so the request must not fail.
  // If the event can't be sent the transaction stays pending.
  abstract publishCreated(transaction: Transaction): Promise<void>;
}
