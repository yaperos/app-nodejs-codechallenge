import { Injectable } from '@nestjs/common';
import type { OutboxEventId, OutboxRepository } from '../../domain/ports/outbox.repository.js';
import { PrismaService } from './prisma.service.js';

@Injectable()
export class PrismaOutboxRepository implements OutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  async delete(id: OutboxEventId): Promise<void> {
    // deleteMany does not fail when the row is already gone (e.g. the relay published it).
    await this.prisma.outboxEvent.deleteMany({ where: { id } });
  }
}
