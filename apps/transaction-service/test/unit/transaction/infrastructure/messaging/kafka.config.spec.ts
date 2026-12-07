import {
  buildKafkaConsumerOptions,
  buildKafkaProducerOptions,
} from '../../../../../src/transaction/infrastructure/messaging/kafka.config';

const env = {
  KAFKA_BROKERS: 'kafka-1:9092, kafka-2:9092',
  KAFKA_CLIENT_ID_TRANSACTION: 'transaction-service',
};

describe('transaction-service Kafka options', () => {
  it('publishes with the transaction-service client id', () => {
    expect(buildKafkaProducerOptions(env).options).toMatchObject({
      client: { clientId: 'transaction-service', brokers: ['kafka-1:9092', 'kafka-2:9092'] },
      producerOnlyMode: true,
    });
  });

  it('consumes in the transaction-service group', () => {
    expect(buildKafkaConsumerOptions(env).options).toMatchObject({
      client: { clientId: 'transaction-service-consumer' },
      consumer: { groupId: 'transaction-service' },
    });
  });
});
