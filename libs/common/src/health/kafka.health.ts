import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { type HealthIndicatorResult, HealthIndicatorService } from '@nestjs/terminus';
import { type Admin, Kafka, logLevel } from 'kafkajs';
import { type KafkaClientSettings, parseBrokers } from '../kafka/kafka-options';

export const KAFKA_HEALTH_ADMIN = Symbol('KAFKA_HEALTH_ADMIN');

// No retries and a short timeout so the check fails fast when Kafka is down.
// Logs are off because the error is already in the health response.
export function createKafkaHealthAdmin({ clientId, brokers }: KafkaClientSettings): Admin {
  return new Kafka({
    clientId: `${clientId}-health`,
    brokers: parseBrokers(brokers),
    connectionTimeout: 1000,
    retry: { retries: 0 },
    logLevel: logLevel.NOTHING,
  }).admin();
}

// Kafka is up if a broker answers a metadata request.
@Injectable()
export class KafkaHealthIndicator implements OnApplicationShutdown {
  constructor(
    private readonly health: HealthIndicatorService,
    @Inject(KAFKA_HEALTH_ADMIN) private readonly admin: Admin,
  ) {}

  async pingCheck<const Key extends string>(
    key: Key,
    timeoutMs: number,
  ): Promise<HealthIndicatorResult<Key>> {
    return this.health
      .check(key)
      .attempt(async () => {
        // does nothing if it is already connected
        await this.admin.connect();
        return this.admin.describeCluster();
      })
      .withSuccessData(({ brokers }) => ({ brokers: brokers.length }))
      .withTimeout(timeoutMs);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.admin.disconnect();
  }
}
