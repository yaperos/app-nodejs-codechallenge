import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import type {
  StatusChangeMeta,
  TransactionRepository,
} from '../../domain/ports/transaction.repository';
import type { Transaction } from '../../domain/transaction';
import type { ValidatedTransactionStatus } from '../../domain/transaction-status';
import { TransactionOrmEntity } from './entities';
import { toDomain, toPersistence } from './transaction.mapper';
import { TransactionStatusId, toStatusId } from './transaction-status-id';

const UNIQUE_VIOLATION = '23505';
const SOURCE_EVENT_CONSTRAINT = 'uq_tsh_source_event';

// Update and history insert in a single statement.
// The status filter in the WHERE makes it idempotent: if the transaction is no
// longer pending nothing is updated or inserted.
const UPDATE_STATUS_IF_PENDING_SQL = `
  WITH updated AS (
    UPDATE transactions
       SET transaction_status_id = $2, updated_at = $5
     WHERE transaction_external_id = $1
       AND transaction_status_id = $6
    RETURNING id
  )
  INSERT INTO transaction_status_history
    (transaction_id, from_status_id, to_status_id, reason, source_event_id, changed_at)
  SELECT id, $6, $2, $3, $4, $5 FROM updated
  RETURNING transaction_id
`;

@Injectable()
export class TypeOrmTransactionRepository implements TransactionRepository {
  constructor(
    @InjectRepository(TransactionOrmEntity)
    private readonly transactions: Repository<TransactionOrmEntity>,
  ) {}

  async save(transaction: Transaction): Promise<Transaction> {
    await this.transactions.insert(toPersistence(transaction));
    return transaction;
  }

  async findByExternalId(transactionExternalId: string): Promise<Transaction | null> {
    const entity = await this.transactions.findOne({
      where: { transactionExternalId },
      relations: { transactionType: true },
    });
    return entity ? toDomain(entity) : null;
  }

  async updateStatusIfPending(
    transactionExternalId: string,
    status: ValidatedTransactionStatus,
    meta: StatusChangeMeta,
  ): Promise<boolean> {
    try {
      const inserted: unknown[] = await this.transactions.query(UPDATE_STATUS_IF_PENDING_SQL, [
        transactionExternalId,
        toStatusId(status),
        meta.reason ?? null,
        meta.eventId,
        meta.changedAt,
        TransactionStatusId.PENDING,
      ]);
      return inserted.length > 0;
    } catch (error) {
      // eventId already applied, nothing was changed
      if (isUniqueViolation(error, SOURCE_EVENT_CONSTRAINT)) {
        return false;
      }
      throw error;
    }
  }
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError = error.driverError as { code?: unknown; constraint?: unknown };
  return driverError.code === UNIQUE_VIOLATION && driverError.constraint === constraint;
}
