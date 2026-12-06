import { Injectable } from '@nestjs/common';
import type { EventMessage } from '../../domain/ports/event-publisher.js';
import type { OutboxEventId } from '../../domain/ports/outbox.repository.js';
import {
  IdempotencyKeyTakenError,
  type IdempotencyRecord,
  type IdempotentTransactionRef,
  type TransactionRepository,
} from '../../domain/ports/transaction.repository.js';
import { TRANSACTION_VALUE_DECIMALS, type Transaction } from '../../domain/transaction.js';
import {
  TRANSACTION_STATUS_ID,
  type TransactionStatusId,
} from '../../domain/transaction-status.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaTransactionRepository implements TransactionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async saveWithOutboxEvent(
    transaction: Transaction,
    event: EventMessage,
    idempotency?: IdempotencyRecord,
  ): Promise<OutboxEventId> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.transaction.create({
          data: {
            transaction_external_id: transaction.transaction_external_id,
            account_external_id_debit: transaction.account_external_id_debit,
            account_external_id_credit: transaction.account_external_id_credit,
            transaction_type_id: transaction.transaction_type_id,
            transaction_status_id: transaction.transaction_status_id,
            value: transaction.value.toFixed(TRANSACTION_VALUE_DECIMALS),
            idempotency_key: idempotency?.key ?? null,
            request_hash: idempotency?.request_hash ?? null,
            // Same instant as the event payload.
            created_at: transaction.created_at,
            updated_at: transaction.created_at,
          },
        });

        const outbox_event = await tx.outboxEvent.create({
          data: {
            topic: event.topic,
            event_key: event.key,
            payload: event.payload,
          },
          select: { id: true },
        });

        return outbox_event.id;
      });
    } catch (error) {
      // The only other unique constraint of `transactions` is its primary key, an
      // application-generated UUIDv7 that cannot collide in practice. So a unique violation
      // here means the Idempotency-Key, without parsing the error metadata (its shape varies
      // with the driver adapter).
      if (idempotency && isUniqueConstraintViolation(error)) {
        throw new IdempotencyKeyTakenError(idempotency.key);
      }
      throw error;
    }
  }

  async findByIdempotencyKey(key: string): Promise<IdempotentTransactionRef | null> {
    const row = await this.prisma.transaction.findUnique({
      where: { idempotency_key: key },
      select: { transaction_external_id: true, request_hash: true },
    });

    return row?.request_hash
      ? { transaction_external_id: row.transaction_external_id, request_hash: row.request_hash }
      : null;
  }

  async findView(transaction_external_id: string): Promise<TransactionView | null> {
    const row = await this.prisma.transaction.findUnique({
      where: { transaction_external_id },
      include: { transaction_type: true, transaction_status: true },
    });

    if (!row) {
      return null;
    }

    return {
      transaction_external_id: row.transaction_external_id,
      transaction_type_name: row.transaction_type.name,
      transaction_status_name: row.transaction_status.name,
      value: row.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      created_at: row.created_at.toISOString(),
    };
  }

  async updateStatusIfPending(
    transaction_external_id: string,
    transaction_status_id: TransactionStatusId,
  ): Promise<boolean> {
    // Conditional UPDATE: a duplicate decision or a transaction already in a final status
    // updates 0 rows, with no locks and no read-before-write.
    const result = await this.prisma.transaction.updateMany({
      where: { transaction_external_id, transaction_status_id: TRANSACTION_STATUS_ID.PENDING },
      data: { transaction_status_id, updated_at: new Date() },
    });
    return result.count === 1;
  }
}

const UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_CONSTRAINT_VIOLATION
  );
}
