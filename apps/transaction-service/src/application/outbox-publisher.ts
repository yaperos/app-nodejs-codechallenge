import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { EVENT_PUBLISHER, type EventPublisher } from '../domain/ports/event-publisher.js';
import {
  OUTBOX_REPOSITORY,
  type OutboxEvent,
  type OutboxRepository,
} from '../domain/ports/outbox.repository.js';
import { errorMessage } from '../shared/error-message.js';
import { withTimeout } from '../shared/with-timeout.js';

/** Time events wait to be grouped with others before a batch is sent. */
export const PUBLISH_LINGER_MS = 5;
export const PUBLISH_BATCH_SIZE = 500;
/**
 * Bound on the events kept in memory. Only reached when Kafka is down or very slow: further
 * events are not buffered and stay in the outbox for the relay.
 */
export const MAX_BUFFERED_EVENTS = 5_000;
export const SHUTDOWN_FLUSH_TIMEOUT_MS = 2_000;
const BUFFER_FULL_WARNING_INTERVAL_MS = 10_000;

/**
 * Publishes the outbox events of new transactions right after their commit, in micro-batches
 * (like Kafka's `linger.ms`): requests drop their event in a buffer and return without waiting
 * for Kafka, and a single publisher sends the buffered events with one request per batch. While
 * a batch is in flight new events accumulate, so batches grow with the load.
 *
 * It is only an optimization of the happy path: the event is already committed in the outbox,
 * so whatever this publisher does not deliver (failure, full buffer, shutdown) is published by
 * the outbox relay. Nothing is lost.
 */
@Injectable()
export class OutboxPublisher implements OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisher.name);
  private buffer: OutboxEvent[] = [];
  private lingerTimer?: NodeJS.Timeout;
  /** The running drain: a single batch is in flight at a time (idempotent producer, order). */
  private draining?: Promise<void>;
  private accepting = true;
  private lastBufferFullWarningAt = 0;

  constructor(
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
    @Inject(OUTBOX_REPOSITORY) private readonly outbox: OutboxRepository,
  ) {}

  /** Synchronous: the caller (the request) never waits for Kafka. */
  enqueue(event: OutboxEvent): void {
    if (!this.accepting) {
      return;
    }
    if (this.buffer.length >= MAX_BUFFERED_EVENTS) {
      this.warnBufferFull(event);
      return;
    }
    this.buffer.push(event);
    this.scheduleDrain();
  }

  /** Stops accepting events and tries a last, time-bounded flush. */
  async onModuleDestroy(): Promise<void> {
    this.accepting = false;
    clearTimeout(this.lingerTimer);
    this.lingerTimer = undefined;
    try {
      await withTimeout(this.flushRemaining(), SHUTDOWN_FLUSH_TIMEOUT_MS);
    } catch {
      this.logger.warn({
        message: 'Shutdown flush timed out; the outbox relay will publish the remaining events',
        events: this.buffer.length,
      });
    }
  }

  private scheduleDrain(): void {
    // A running drain picks up new events by itself.
    if (this.lingerTimer || this.draining) {
      return;
    }
    this.lingerTimer = setTimeout(() => {
      this.lingerTimer = undefined;
      this.draining = this.drain().finally(() => {
        this.draining = undefined;
        // Events may have arrived between the end of the drain and this point.
        if (this.buffer.length > 0 && this.accepting) {
          this.scheduleDrain();
        }
      });
    }, PUBLISH_LINGER_MS);
  }

  private async flushRemaining(): Promise<void> {
    await this.draining;
    await this.drain();
  }

  /** Sends batch after batch until the buffer is empty. Never rejects. */
  private async drain(): Promise<void> {
    while (this.buffer.length > 0) {
      const batch = this.buffer.splice(0, PUBLISH_BATCH_SIZE);
      await this.publishBatch(batch);
    }
  }

  private async publishBatch(batch: OutboxEvent[]): Promise<void> {
    try {
      await this.publisher.publishBatch(batch);
    } catch (error) {
      this.logger.warn({
        message: 'Batch publish failed; the outbox relay will publish these events',
        events: batch.length,
        error: errorMessage(error),
      });
      return;
    }

    try {
      await this.outbox.deleteMany(batch.map((event) => event.id));
    } catch (error) {
      this.logger.warn({
        message:
          'Batch published but not deleted from the outbox; the relay will publish it again ' +
          '(consumers are idempotent)',
        events: batch.length,
        error: errorMessage(error),
      });
    }
  }

  private warnBufferFull(event: OutboxEvent): void {
    const now = Date.now();
    if (now - this.lastBufferFullWarningAt < BUFFER_FULL_WARNING_INTERVAL_MS) {
      return;
    }
    this.lastBufferFullWarningAt = now;
    this.logger.warn({
      message: 'Publish buffer full; events stay in the outbox for the relay',
      transactionExternalId: event.key,
      maxBufferedEvents: MAX_BUFFERED_EVENTS,
    });
  }
}
