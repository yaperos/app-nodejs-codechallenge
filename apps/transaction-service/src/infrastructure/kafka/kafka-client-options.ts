import { logLevel, type KafkaConfig, type SASLOptions } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';

export type KafkaConnectionSettings = Pick<
  EnvironmentVariables,
  | 'KAFKA_CLIENT_ID'
  | 'KAFKA_BROKERS'
  | 'KAFKA_SSL'
  | 'KAFKA_SASL_MECHANISM'
  | 'KAFKA_SASL_USERNAME'
  | 'KAFKA_SASL_PASSWORD'
>;

/**
 * Kafka client configuration. TLS and SASL are optional: the local broker uses neither,
 * while managed clusters (e.g. Confluent Cloud, Amazon MSK) usually require both.
 */
export function kafkaClientOptions(settings: KafkaConnectionSettings): KafkaConfig {
  const options: KafkaConfig = {
    clientId: settings.KAFKA_CLIENT_ID,
    brokers: settings.KAFKA_BROKERS.split(',').map((broker) => broker.trim()),
    logLevel: logLevel.WARN,
  };

  if (settings.KAFKA_SSL) {
    options.ssl = true;
  }

  if (settings.KAFKA_SASL_MECHANISM) {
    options.sasl = {
      mechanism: settings.KAFKA_SASL_MECHANISM,
      username: settings.KAFKA_SASL_USERNAME ?? '',
      password: settings.KAFKA_SASL_PASSWORD ?? '',
    } as SASLOptions;
  }

  return options;
}
