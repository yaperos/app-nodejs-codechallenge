import { Inject, Injectable, Logger } from '@nestjs/common';
import type { FraudDecision } from '@yape-transactions/event-contracts';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import { TRANSACTION_STATUS_ID, type TransactionStatusId } from '../domain/transaction-status.js';

/**
 * Boundary between the services: the anti-fraud service issues a decision, and this service
 * owns the transaction status that the decision maps to.
 */
const STATUS_BY_DECISION: Record<FraudDecision, TransactionStatusId> = {
  approved: TRANSACTION_STATUS_ID.APPROVED,
  rejected: TRANSACTION_STATUS_ID.REJECTED,
};

export interface ApplyFraudDecisionCommand {
  transaction_external_id: string;
  decision: FraudDecision;
}

@Injectable()
export class ApplyFraudDecisionUseCase {
  private readonly logger = new Logger(ApplyFraudDecisionUseCase.name);

  constructor(
    @Inject(TRANSACTION_REPOSITORY) private readonly transactions: TransactionRepository,
  ) {}

  /** Idempotent: a duplicate decision, or one for a transaction already final, changes nothing. */
  async execute(command: ApplyFraudDecisionCommand): Promise<void> {
    const updated = await this.transactions.updateStatusIfPending(
      command.transaction_external_id,
      STATUS_BY_DECISION[command.decision],
    );

    if (updated) {
      this.logger.log({
        message: 'Transaction status updated',
        transaction_external_id: command.transaction_external_id,
        decision: command.decision,
      });
    } else {
      this.logger.log({
        message: 'Decision ignored: duplicate, or the transaction is not pending',
        transaction_external_id: command.transaction_external_id,
        decision: command.decision,
      });
    }
  }
}
