import {
  buildKafkaConsumerOptions,
  buildKafkaProducerOptions,
} from '../../../../../src/anti-fraud/infrastructure/messaging/kafka.config';

const env = {
  KAFKA_BROKERS: 'kafka-1:9092, kafka-2:9092',
  KAFKA_CLIENT_ID_ANTI_FRAUD: 'anti-fraud-service',
};

describe('anti-fraud-service Kafka options', () => {
  it('publishes with the anti-fraud-service client id', () => {
    expect(buildKafkaProducerOptions(env).options).toMatchObject({
      client: { clientId: 'anti-fraud-service', brokers: ['kafka-1:9092', 'kafka-2:9092'] },
      producerOnlyMode: true,
    });
  });

  it('consumes in the anti-fraud-service group', () => {
    expect(buildKafkaConsumerOptions(env).options).toMatchObject({
      client: { clientId: 'anti-fraud-service-consumer' },
      consumer: { groupId: 'anti-fraud-service' },
    });
  });
});
