import type { Topic } from '@yape-transactions/event-contracts';

export const EVENT_PUBLISHER = Symbol('EVENT_PUBLISHER');

export interface EventMessage {
  topic: Topic;
  /** Kafka key (`transaction_external_id`): keeps the events of a transaction ordered. */
  key: string;
  payload: object;
}

export interface EventPublisher {
  publish(message: EventMessage): Promise<void>;

  /** Publishes several messages in a single request to the broker. */
  publishBatch(messages: readonly EventMessage[]): Promise<void>;
}
