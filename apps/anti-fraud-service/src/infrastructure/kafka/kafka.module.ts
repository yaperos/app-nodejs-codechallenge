import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Kafka, logLevel } from 'kafkajs';
import type { EnvironmentVariables } from '../../config/environment.js';

export const KAFKA_CLIENT = Symbol('KAFKA_CLIENT');

@Global()
@Module({
  providers: [
    {
      provide: KAFKA_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>): Kafka =>
        new Kafka({
          clientId: config.get('KAFKA_CLIENT_ID', { infer: true }),
          brokers: config
            .get('KAFKA_BROKERS', { infer: true })
            .split(',')
            .map((broker) => broker.trim()),
          logLevel: logLevel.WARN,
        }),
    },
  ],
  exports: [KAFKA_CLIENT],
})
export class KafkaModule {}
