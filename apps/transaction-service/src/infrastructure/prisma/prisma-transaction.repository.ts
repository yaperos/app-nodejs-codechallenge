import { Injectable } from '@nestjs/common';
import type { EventMessage } from '../../domain/ports/event-publisher.js';
import type { OutboxEventId } from '../../domain/ports/outbox.repository.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { TRANSACTION_VALUE_DECIMALS, type Transaction } from '../../domain/transaction.js';
import type { TransactionView } from '../../domain/transaction-view.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaTransactionRepository implements TransactionRepository {
  constructor(private readonly prisma: PrismaService) {}

  saveWithOutboxEvent(transaction: Transaction, event: EventMessage): Promise<OutboxEventId> {
    return this.prisma.$transaction(async (tx) => {
      await tx.transaction.create({
        data: {
          transaction_external_id: transaction.transaction_external_id,
          account_external_id_debit: transaction.account_external_id_debit,
          account_external_id_credit: transaction.account_external_id_credit,
          transaction_type_id: transaction.transaction_type_id,
          transaction_status_id: transaction.transaction_status_id,
          value: transaction.value.toFixed(TRANSACTION_VALUE_DECIMALS),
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
}
