import { Transport, type KafkaOptions } from '@nestjs/microservices';
import { Partitioners, type ProducerConfig, type RetryOptions } from 'kafkajs';

export const KAFKA_PRODUCER = Symbol('KAFKA_PRODUCER');

export interface KafkaClientSettings {
  clientId: string;
  // host:port,host:port
  brokers: string;
}

export function parseBrokers(brokers: string): string[] {
  return brokers.split(',').map((broker) => broker.trim());
}

// DefaultPartitioner uses the same hash as the Java client (and removes the kafkajs warning).
// Topics are created by kafka-init, so auto creation is off.
const PRODUCER_DEFAULTS: ProducerConfig = {
  createPartitioner: Partitioners.DefaultPartitioner,
  allowAutoTopicCreation: false,
};

// Reconnection of the consumer when the broker is down: kafkajs doubles the wait each time
// (1 s, 2 s, 4 s... up to 30 s). If it still fails, kafkajs restarts the consumer.
const CONSUMER_RETRY: RetryOptions = { initialRetryTime: 1000, retries: 10 };

// By default kafkajs handles one message at a time for the whole consumer. With this,
// each assigned partition is handled in parallel (up to 3, the partitions of each topic),
// and the messages of one partition keep their order. A message waiting for a retry
// only holds back its own partition.
const PARTITIONS_CONSUMED_CONCURRENTLY = 3;

// producerOnlyMode: without it ClientKafka also starts a consumer for replies.
// idempotent + acks -1 to avoid duplicates and lost messages.
// The producer keeps the kafkajs retries: limiting them on an idempotent producer
// can drop messages (kafkajs warns about it).
export function createKafkaProducerOptions({
  clientId,
  brokers,
}: KafkaClientSettings): KafkaOptions {
  return {
    transport: Transport.KAFKA,
    options: {
      client: { clientId, brokers: parseBrokers(brokers) },
      producerOnlyMode: true,
      producer: { ...PRODUCER_DEFAULTS, idempotent: true },
      send: { acks: -1 },
    },
  };
}

// postfixId '' because Nest adds "-server" to the group id by default.
// The retry goes on the consumer, not the client: kafkajs ignores the client retries there.
// fromBeginning only applies the first time the group starts.
export function createKafkaConsumerOptions(
  { clientId, brokers }: KafkaClientSettings,
  groupId: string,
): KafkaOptions {
  return {
    transport: Transport.KAFKA,
    options: {
      postfixId: '',
      client: { clientId: `${clientId}-consumer`, brokers: parseBrokers(brokers) },
      consumer: { groupId, allowAutoTopicCreation: false, retry: CONSUMER_RETRY },
      producer: PRODUCER_DEFAULTS,
      run: { partitionsConsumedConcurrently: PARTITIONS_CONSUMED_CONCURRENTLY },
      subscribe: { fromBeginning: true },
    },
  };
}
