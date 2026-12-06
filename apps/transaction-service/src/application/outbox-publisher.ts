import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  EVENT_PUBLISHER,
  type EventMessage,
  type EventPublisher,
} from '../domain/ports/event-publisher.js';
import {
  OUTBOX_REPOSITORY,
  type OutboxEventId,
  type OutboxRepository,
} from '../domain/ports/outbox.repository.js';
import { errorMessage } from '../shared/error-message.js';
import { withTimeout } from '../shared/with-timeout.js';

/**
 * Longest time a request waits for the immediate publish. Without this limit, when Kafka
 * is down the producer's internal retries could hold the request for tens of seconds.
 */
export const PUBLISH_NOW_TIMEOUT_MS = 1_000;

export interface PendingOutboxEvent extends EventMessage {
  id: OutboxEventId;
}

/**
 * Publishes an outbox event right after the database commit, so the happy path does not
 * wait for the outbox relay. It never fails the caller: if Kafka is slow or down, the row
 * stays in the outbox and the relay publishes it later.
 */
@Injectable()
export class OutboxPublisher {
  private readonly logger = new Logger(OutboxPublisher.name);

  constructor(
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
    @Inject(OUTBOX_REPOSITORY) private readonly outbox: OutboxRepository,
  ) {}

  async tryPublishNow(event: PendingOutboxEvent): Promise<void> {
    // Never rejects, so it keeps running safely in the background after a timeout.
    const publishing = this.publishAndDelete(event);

    try {
      await withTimeout(publishing, PUBLISH_NOW_TIMEOUT_MS);
    } catch {
      this.logger.warn({
        message: 'Immediate publish is taking too long; it continues in the background',
        transaction_external_id: event.key,
        timeout_ms: PUBLISH_NOW_TIMEOUT_MS,
      });
    }
  }

  private async publishAndDelete(event: PendingOutboxEvent): Promise<void> {
    try {
      await this.publisher.publish(event);
      await this.outbox.delete(event.id);
    } catch (error) {
      this.logger.warn({
        message: 'Immediate publish failed; the outbox relay will publish the event',
        transaction_external_id: event.key,
        error: errorMessage(error),
      });
    }
  }
}
