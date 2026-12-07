import { logLevel } from 'kafkajs';
import { kafkaClientOptions, type KafkaConnectionSettings } from './kafka-client-options.js';

const LOCAL: KafkaConnectionSettings = {
  KAFKA_CLIENT_ID: 'transaction-service',
  KAFKA_BROKERS: 'kafka-1:29092, kafka-2:29092',
};

describe('kafkaClientOptions', () => {
  it('connects without TLS nor SASL by default (local broker)', () => {
    expect(kafkaClientOptions(LOCAL)).toEqual({
      clientId: 'transaction-service',
      brokers: ['kafka-1:29092', 'kafka-2:29092'],
      logLevel: logLevel.WARN,
    });
  });

  it('enables TLS', () => {
    expect(kafkaClientOptions({ ...LOCAL, KAFKA_SSL: true })).toMatchObject({ ssl: true });
    expect(kafkaClientOptions({ ...LOCAL, KAFKA_SSL: false })).not.toHaveProperty('ssl');
  });

  it('authenticates with SASL for managed clusters', () => {
    const options = kafkaClientOptions({
      ...LOCAL,
      KAFKA_SSL: true,
      KAFKA_SASL_MECHANISM: 'scram-sha-512',
      KAFKA_SASL_USERNAME: 'api-key',
      KAFKA_SASL_PASSWORD: 'api-secret',
    });

    expect(options).toMatchObject({
      ssl: true,
      sasl: { mechanism: 'scram-sha-512', username: 'api-key', password: 'api-secret' },
    });
  });
});
