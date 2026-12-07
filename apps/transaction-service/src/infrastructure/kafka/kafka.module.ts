import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';
import { kafkaClientOptions } from './kafka-client-options.js';

export const KAFKA_CLIENT = Symbol('KAFKA_CLIENT');

@Global()
@Module({
  providers: [
    {
      provide: KAFKA_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>): Kafka =>
        new Kafka(
          kafkaClientOptions({
            KAFKA_CLIENT_ID: config.get('KAFKA_CLIENT_ID', { infer: true }),
            KAFKA_BROKERS: config.get('KAFKA_BROKERS', { infer: true }),
            KAFKA_SSL: config.get('KAFKA_SSL', { infer: true }),
            KAFKA_SASL_MECHANISM: config.get('KAFKA_SASL_MECHANISM', { infer: true }),
            KAFKA_SASL_USERNAME: config.get('KAFKA_SASL_USERNAME', { infer: true }),
            KAFKA_SASL_PASSWORD: config.get('KAFKA_SASL_PASSWORD', { infer: true }),
          }),
        ),
    },
  ],
  exports: [KAFKA_CLIENT],
})
export class KafkaModule {}
