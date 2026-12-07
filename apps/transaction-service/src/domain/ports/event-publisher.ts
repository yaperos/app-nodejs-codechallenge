import type { EventTopic, TopicPayloads } from '@yape-transactions/event-contracts';

export const EVENT_PUBLISHER = Symbol('EVENT_PUBLISHER');

/**
 * An event and its topic. A union with one member per topic, so the payload always matches its
 * topic: publishing a payload to the wrong topic does not compile.
 */
export type EventMessage<T extends EventTopic = EventTopic> = {
  [K in T]: {
    topic: K;
    /** Kafka key (`transactionExternalId`): keeps the events of a transaction ordered. */
    key: string;
    payload: TopicPayloads[K];
  };
}[T];

export interface EventPublisher {
  publish(message: EventMessage): Promise<void>;

  /** Publishes several messages in a single request to the broker. */
  publishBatch(messages: readonly EventMessage[]): Promise<void>;
}
