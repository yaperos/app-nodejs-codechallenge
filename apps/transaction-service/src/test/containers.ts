import { execFileSync } from 'node:child_process';
import type { ConfigService } from '@nestjs/config';
import { KafkaContainer, type StartedKafkaContainer } from '@testcontainers/kafka';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { TOPICS } from '@yape-transactions/event-contracts';
import { Kafka, logLevel } from 'kafkajs';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import type { EnvironmentVariables } from '../config/environment.js';

export const POSTGRES_IMAGE = 'postgres:17-alpine';
/** Confluent Platform 7.9 ships Apache Kafka 3.9, the same line used in docker-compose. */
export const KAFKA_IMAGE = 'confluentinc/cp-kafka:7.9.5';
export const REDIS_IMAGE = 'redis:8.2-alpine';

const KAFKA_PLAINTEXT_PORT = 9093;
const REDIS_PORT = 6379;

export interface PostgresFixture {
  container: StartedPostgreSqlContainer;
  databaseUrl: string;
}

/** Starts Postgres and applies the real migrations (CHECK constraints and catalogs included). */
export async function startPostgres(): Promise<PostgresFixture> {
  const container = await new PostgreSqlContainer(POSTGRES_IMAGE).start();
  const databaseUrl = container.getConnectionUri();
  execFileSync('npx', ['--no', 'prisma', 'migrate', 'deploy'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
  return { container, databaseUrl };
}

export interface KafkaFixture {
  container: StartedKafkaContainer;
  brokers: string[];
  kafka: Kafka;
}

/** Starts a single-node KRaft broker and creates the application topics. */
export async function startKafka(): Promise<KafkaFixture> {
  const container = await new KafkaContainer(KAFKA_IMAGE).withKraft().start();
  const brokers = [`${container.getHost()}:${container.getMappedPort(KAFKA_PLAINTEXT_PORT)}`];
  const kafka = new Kafka({ clientId: 'integration-tests', brokers, logLevel: logLevel.NOTHING });

  const admin = kafka.admin();
  await admin.connect();
  await admin.createTopics({
    waitForLeaders: true,
    topics: Object.values(TOPICS).map((topic) => ({ topic, numPartitions: 1 })),
  });
  await admin.disconnect();

  return { container, brokers, kafka };
}

export interface RedisFixture {
  container: StartedTestContainer;
  url: string;
}

export async function startRedis(): Promise<RedisFixture> {
  const container = await new GenericContainer(REDIS_IMAGE)
    .withExposedPorts(REDIS_PORT)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();
  return {
    container,
    url: `redis://${container.getHost()}:${container.getMappedPort(REDIS_PORT)}`,
  };
}

/** Minimal ConfigService for building adapters outside the Nest container. */
export function fakeConfig(
  values: Partial<EnvironmentVariables>,
): ConfigService<EnvironmentVariables, true> {
  return {
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}

export interface ReceivedMessage {
  key: string | null;
  value: string | null;
  headers: Record<string, string>;
}

/** Reads messages from a topic (from the beginning) until `count` arrive or the time is up. */
export async function consumeMessages(
  kafka: Kafka,
  topic: string,
  count: number,
  timeoutMs = 20_000,
): Promise<ReceivedMessage[]> {
  const consumer = kafka.consumer({ groupId: `integration-${crypto.randomUUID()}` });
  const received: ReceivedMessage[] = [];
  await consumer.connect();
  await consumer.subscribe({ topics: [topic], fromBeginning: true });

  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    void consumer.run({
      eachMessage: ({ message }) => {
        received.push({
          key: message.key?.toString() ?? null,
          value: message.value?.toString() ?? null,
          headers: Object.fromEntries(
            Object.entries(message.headers ?? {}).map(([name, header]) => [name, String(header)]),
          ),
        });
        if (received.length >= count) {
          clearTimeout(timer);
          resolve();
        }
        return Promise.resolve();
      },
    });
  });

  await consumer.disconnect();
  return received;
}
