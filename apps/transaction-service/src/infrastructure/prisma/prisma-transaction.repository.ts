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
            transactionExternalId: transaction.transactionExternalId,
            accountExternalIdDebit: transaction.accountExternalIdDebit,
            accountExternalIdCredit: transaction.accountExternalIdCredit,
            transactionTypeId: transaction.transactionTypeId,
            transactionStatusId: transaction.transactionStatusId,
            value: transaction.value.toFixed(TRANSACTION_VALUE_DECIMALS),
            idempotencyKey: idempotency?.key ?? null,
            requestHash: idempotency?.requestHash ?? null,
            // Same instant as the event payload.
            createdAt: transaction.createdAt,
            updatedAt: transaction.createdAt,
          },
        });

        const outboxEvent = await tx.outboxEvent.create({
          data: {
            topic: event.topic,
            eventKey: event.key,
            payload: event.payload,
          },
          select: { id: true },
        });

        return outboxEvent.id;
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
      where: { idempotencyKey: key },
      select: { transactionExternalId: true, requestHash: true },
    });

    return row?.requestHash
      ? { transactionExternalId: row.transactionExternalId, requestHash: row.requestHash }
      : null;
  }

  async findView(transactionExternalId: string): Promise<TransactionView | null> {
    const row = await this.prisma.transaction.findUnique({
      where: { transactionExternalId },
      include: { transactionType: true, transactionStatus: true },
    });

    if (!row) {
      return null;
    }

    return {
      transactionExternalId: row.transactionExternalId,
      transactionTypeName: row.transactionType.name,
      transactionStatusName: row.transactionStatus.name,
      value: row.value.toFixed(TRANSACTION_VALUE_DECIMALS),
      createdAt: row.createdAt.toISOString(),
    };
  }

  async updateStatusIfPending(
    transactionExternalId: string,
    transactionStatusId: TransactionStatusId,
  ): Promise<boolean> {
    // Conditional UPDATE: a duplicate decision or a transaction already in a final status
    // updates 0 rows, with no locks and no read-before-write.
    const result = await this.prisma.transaction.updateMany({
      where: { transactionExternalId, transactionStatusId: TRANSACTION_STATUS_ID.PENDING },
      data: { transactionStatusId, updatedAt: new Date() },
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
