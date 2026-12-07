import type { KafkaOptions } from '@nestjs/microservices';
import { createKafkaConsumerOptions, createKafkaProducerOptions } from '@app/common';
import type { KafkaEnv } from '../../../config/env.validation';

export const CONSUMER_GROUP_ID = 'transaction-service';

export function buildKafkaProducerOptions(env: KafkaEnv): KafkaOptions {
  return createKafkaProducerOptions({
    clientId: env.KAFKA_CLIENT_ID_TRANSACTION,
    brokers: env.KAFKA_BROKERS,
  });
}

export function buildKafkaConsumerOptions(env: KafkaEnv): KafkaOptions {
  return createKafkaConsumerOptions(
    { clientId: env.KAFKA_CLIENT_ID_TRANSACTION, brokers: env.KAFKA_BROKERS },
    CONSUMER_GROUP_ID,
  );
}
