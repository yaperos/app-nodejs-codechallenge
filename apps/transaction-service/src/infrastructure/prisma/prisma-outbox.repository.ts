import { Injectable } from '@nestjs/common';
import type { Topic } from '@yape-transactions/event-contracts';
import type {
  OutboxEvent,
  OutboxEventId,
  OutboxRepository,
  PendingBatchOptions,
} from '../../domain/ports/outbox.repository.js';
import { PrismaService } from './prisma.service.js';

/**
 * The batch transaction stays open while the events are published to Kafka. Prisma's default
 * (5 s) is too short when Kafka is slow; if this limit is hit, the transaction is rolled back
 * and the events stay in the outbox.
 */
const RELAY_TRANSACTION_TIMEOUT_MS = 30_000;

interface OutboxRow {
  id: bigint;
  topic: string;
  eventKey: string;
  payload: object;
}

@Injectable()
export class PrismaOutboxRepository implements OutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async deleteMany(ids: readonly OutboxEventId[]): Promise<void> {
    // One DELETE per batch. Rows already gone (e.g. published by the relay) are ignored.
    await this.prisma.outboxEvent.deleteMany({ where: { id: { in: [...ids] } } });
  }

  processPendingBatch(
    options: PendingBatchOptions,
    publish: (events: OutboxEvent[]) => Promise<void>,
  ): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        // SKIP LOCKED: concurrent relays (several instances) share the backlog without ever
        // publishing the same row twice.
        const rows = await tx.$queryRaw<OutboxRow[]>`
          SELECT id, topic, event_key AS "eventKey", payload
          FROM outbox_events
          WHERE created_at < now() - (${options.minAgeMs}::int * interval '1 millisecond')
          ORDER BY id
          LIMIT ${options.limit}::int
          FOR UPDATE SKIP LOCKED`;

        if (rows.length === 0) {
          return 0;
        }

        await publish(
          rows.map((row) => ({
            id: row.id,
            topic: row.topic as Topic,
            key: row.eventKey,
            payload: row.payload,
          })),
        );
        await tx.outboxEvent.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });

        return rows.length;
      },
      { timeout: RELAY_TRANSACTION_TIMEOUT_MS },
    );
  }
}
