import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { EVENT_PUBLISHER } from '../application/ports/event-publisher.port';
import type { EventPublisherPort } from '../application/ports/event-publisher.port';
import { OUTBOX_REPOSITORY } from '../application/ports/outbox-repository.port';
import type { OutboxRepositoryPort } from '../application/ports/outbox-repository.port';

@Injectable()
export class OutboxPublisherService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private timer: NodeJS.Timeout;
  private publishing = false;

  constructor(
    @Inject(OUTBOX_REPOSITORY)
    private readonly outboxRepository: OutboxRepositoryPort,
    @Inject(EVENT_PUBLISHER)
    private readonly eventPublisher: EventPublisherPort,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.publishPending();
    this.timer = setInterval(() => void this.publishPending(), 500);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
  }

  private async publishPending(): Promise<void> {
    if (this.publishing) return;
    this.publishing = true;
    try {
      await this.outboxRepository.publishPendingBatch((message) =>
        this.eventPublisher.publish(message),
      );
    } catch (error) {
      this.logger.error('Could not publish the transaction outbox batch', error);
    } finally {
      this.publishing = false;
    }
  }
}
