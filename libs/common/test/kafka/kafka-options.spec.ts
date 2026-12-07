import { Transport } from '@nestjs/microservices';
import { Partitioners } from 'kafkajs';
import {
  createKafkaConsumerOptions,
  createKafkaProducerOptions,
  parseBrokers,
} from '../../src/kafka/kafka-options';

const settings = { clientId: 'some-service', brokers: 'kafka-1:9092, kafka-2:9092' };

describe('Kafka options', () => {
  it('splits the broker list and trims each entry', () => {
    expect(parseBrokers('kafka-1:9092, kafka-2:9092')).toEqual(['kafka-1:9092', 'kafka-2:9092']);
  });

  it('publishes with an idempotent producer that waits for every in-sync replica', () => {
    expect(createKafkaProducerOptions(settings)).toEqual({
      transport: Transport.KAFKA,
      options: {
        client: { clientId: 'some-service', brokers: ['kafka-1:9092', 'kafka-2:9092'] },
        producerOnlyMode: true,
        producer: {
          createPartitioner: Partitioners.DefaultPartitioner,
          allowAutoTopicCreation: false,
          idempotent: true,
        },
        send: { acks: -1 },
      },
    });
  });

  it('consumes in its group, without the Nest suffix, several partitions at once', () => {
    const { options } = createKafkaConsumerOptions(settings, 'some-group');

    expect(options).toEqual({
      postfixId: '',
      client: { clientId: 'some-service-consumer', brokers: ['kafka-1:9092', 'kafka-2:9092'] },
      consumer: {
        groupId: 'some-group',
        allowAutoTopicCreation: false,
        retry: { initialRetryTime: 1000, retries: 10 },
      },
      producer: {
        createPartitioner: Partitioners.DefaultPartitioner,
        allowAutoTopicCreation: false,
      },
      run: { partitionsConsumedConcurrently: 3 },
      subscribe: { fromBeginning: true },
    });
  });
});
