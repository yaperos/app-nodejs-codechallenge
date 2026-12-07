import { UnsupportedStatusError } from '../../domain/errors';
import { TransactionRepository } from '../../domain/ports/transaction.repository';
import { isValidatedStatus } from '../../domain/transaction-status';
import { TransactionCache } from '../ports/transaction.cache';
import {
  StatusUpdateOutcome,
  UpdateTransactionStatusCommand,
  UpdateTransactionStatusResult,
} from './update-transaction-status.command';

// Duplicated messages and unknown transactions return an outcome instead of
// throwing, otherwise the consumer would retry them forever.
export class UpdateTransactionStatusUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly cache: TransactionCache,
  ) {}

  async execute(command: UpdateTransactionStatusCommand): Promise<UpdateTransactionStatusResult> {
    const { transactionExternalId, status, eventId, reason } = command;
    if (!isValidatedStatus(status)) {
      throw new UnsupportedStatusError(status);
    }

    const updated = await this.transactions.updateStatusIfPending(transactionExternalId, status, {
      eventId,
      reason,
      changedAt: new Date(),
    });
    if (updated) {
      // the cached copy still says pending, the next read gets the new status
      await this.cache.delete(transactionExternalId);
      return { outcome: StatusUpdateOutcome.UPDATED, currentStatus: status };
    }

    // only when the update didn't apply
    const current = await this.transactions.findByExternalId(transactionExternalId);
    if (!current) {
      return { outcome: StatusUpdateOutcome.NOT_FOUND };
    }
    return { outcome: StatusUpdateOutcome.ALREADY_FINAL, currentStatus: current.status };
  }
}
