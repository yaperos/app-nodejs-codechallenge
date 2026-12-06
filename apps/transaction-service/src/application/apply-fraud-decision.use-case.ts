import { Inject, Injectable, Logger } from '@nestjs/common';
import type { FraudDecision } from '@yape-transactions/event-contracts';
import { TRANSACTION_CACHE, type TransactionCache } from '../domain/ports/transaction-cache.js';
import {
  TRANSACTION_REPOSITORY,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import { TRANSACTION_STATUS_ID, type TransactionStatusId } from '../domain/transaction-status.js';
import { errorMessage } from '../shared/error-message.js';
import { CACHE_TTL_SECONDS } from './transaction-cache.policy.js';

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
    @Inject(TRANSACTION_CACHE) private readonly cache: TransactionCache,
  ) {}

  /** Idempotent: a duplicate decision, or one for a transaction already final, changes nothing. */
  async execute(command: ApplyFraudDecisionCommand): Promise<void> {
    const updated = await this.transactions.updateStatusIfPending(
      command.transaction_external_id,
      STATUS_BY_DECISION[command.decision],
    );

    if (!updated) {
      this.logger.log({
        message: 'Decision ignored: duplicate, or the transaction is not pending',
        transaction_external_id: command.transaction_external_id,
        decision: command.decision,
      });
      return;
    }

    this.logger.log({
      message: 'Transaction status updated',
      transaction_external_id: command.transaction_external_id,
      decision: command.decision,
    });
    await this.refreshCache(command.transaction_external_id);
  }

  /**
   * Best effort: the status is already stored. Rethrowing would make the consumer retry the
   * message (blocking its partition) for as long as Redis is down; a stale `pending` entry
   * expires on its own within its short TTL.
   */
  private async refreshCache(transaction_external_id: string): Promise<void> {
    try {
      const view = await this.transactions.findView(transaction_external_id);
      if (view) {
        await this.cache.refreshIfPresent(view, CACHE_TTL_SECONDS.final);
      }
    } catch (error) {
      this.logger.warn({
        message: 'Cache refresh failed; the cached entry expires on its own',
        transaction_external_id,
        error: errorMessage(error),
      });
    }
  }
}
