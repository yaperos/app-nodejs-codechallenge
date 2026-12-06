/**
 * Kafka topics. Each event is keyed by its `transactionExternalId`, which keeps
 * the events of a transaction ordered within a partition.
 *
 * Keep in sync with docker/kafka/create-topics.sh, which creates them.
 */
export const TOPICS = {
  TRANSACTION_CREATED: 'transaction.created',
  TRANSACTION_CREATED_DLQ: 'transaction.created.dlq',
  TRANSACTION_EVALUATED: 'anti-fraud.transaction-evaluated',
  TRANSACTION_EVALUATED_DLQ: 'anti-fraud.transaction-evaluated.dlq',
} as const;

export type Topic = (typeof TOPICS)[keyof typeof TOPICS];
