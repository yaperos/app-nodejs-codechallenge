import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { EVENT_PUBLISHER, type EventPublisher } from '../domain/ports/event-publisher.js';
import { OUTBOX_REPOSITORY, type OutboxRepository } from '../domain/ports/outbox.repository.js';
import { errorMessage } from '../shared/error-message.js';

export const RELAY_INTERVAL_MS = 2_000;
/** After failed cycles (e.g. Kafka down) the interval doubles up to this limit. */
export const RELAY_MAX_INTERVAL_MS = 30_000;
/** Recent events are left to the immediate publish, so both do not race for the same row. */
export const RELAY_MIN_AGE_MS = 5_000;
export const RELAY_BATCH_SIZE = 1_000;

/**
 * Publishes the events that stayed in the outbox because the immediate publish failed
 * (e.g. Kafka was down). Published rows are deleted, so after an outage the backlog is
 * published once, not on every cycle.
 */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelay.name);
  private intervalMs = RELAY_INTERVAL_MS;
  private timer?: NodeJS.Timeout;
  private currentCycle?: Promise<void>;
  private stopped = false;

  constructor(
    @Inject(OUTBOX_REPOSITORY) private readonly outbox: OutboxRepository,
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
  ) {}

  onApplicationBootstrap(): void {
    this.scheduleNextCycle();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.currentCycle;
  }

  /** Publishes the whole backlog, batch by batch, and returns how many events were published. */
  async publishPending(): Promise<number> {
    let published = 0;
    for (;;) {
      const count = await this.outbox.processPendingBatch(
        { min_age_ms: RELAY_MIN_AGE_MS, limit: RELAY_BATCH_SIZE },
        (events) => this.publisher.publishBatch(events),
      );
      published += count;
      // A partial batch means the backlog is empty.
      if (count < RELAY_BATCH_SIZE || this.stopped) {
        return published;
      }
    }
  }

  /** Cycles are scheduled one after another, so they never overlap. */
  private scheduleNextCycle(): void {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(() => {
      this.currentCycle = this.runCycle();
    }, this.intervalMs);
  }

  private async runCycle(): Promise<void> {
    try {
      const published = await this.publishPending();
      if (published > 0) {
        this.logger.log({ message: `Outbox relay published ${published} events`, published });
      }
      this.intervalMs = RELAY_INTERVAL_MS;
    } catch (error) {
      this.intervalMs = Math.min(this.intervalMs * 2, RELAY_MAX_INTERVAL_MS);
      this.logger.warn({
        message: 'Outbox relay cycle failed; the events stay in the outbox',
        error: errorMessage(error),
        next_attempt_in_ms: this.intervalMs,
      });
    } finally {
      this.scheduleNextCycle();
    }
  }
}
