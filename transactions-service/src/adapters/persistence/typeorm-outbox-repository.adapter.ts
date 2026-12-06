import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OutboxRepositoryPort } from '../../application/ports/outbox-repository.port';
import type { OutboxMessage } from '../../application/ports/event-publisher.port';
import { OutboxEventEntity } from '../../transactions/outbox-event.entity';

@Injectable()
export class TypeOrmOutboxRepositoryAdapter implements OutboxRepositoryPort {
  constructor(private readonly dataSource: DataSource) {}

  async publishPendingBatch(publish: (message: OutboxMessage) => Promise<void>): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const events = await manager
        .getRepository(OutboxEventEntity)
        .createQueryBuilder('event')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('event.publishedAt IS NULL')
        .orderBy('event.createdAt', 'ASC')
        .take(100)
        .getMany();

      for (const event of events) {
        await publish({
          topic: event.topic,
          messageKey: event.messageKey,
          payload: event.payload,
        });
        event.publishedAt = new Date();
        await manager.save(event);
      }
    });
  }
}
