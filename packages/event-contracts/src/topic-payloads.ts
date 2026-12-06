import { TOPICS } from './topics.js';
import type { TransactionCreatedEvent } from './transaction-created.event.js';
import type { TransactionEvaluatedEvent } from './transaction-evaluated.event.js';

/**
 * Payload carried by each event topic, so a message can only be published with the payload of
 * its topic. The dead-letter topics are not here: they carry the failed message as it arrived.
 */
export interface TopicPayloads {
  [TOPICS.TRANSACTION_CREATED]: TransactionCreatedEvent;
  [TOPICS.TRANSACTION_EVALUATED]: TransactionEvaluatedEvent;
}

export type EventTopic = keyof TopicPayloads;
