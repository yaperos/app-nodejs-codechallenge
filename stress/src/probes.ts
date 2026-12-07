import { TOPICS } from '@yape-transactions/event-contracts';
import { Redis } from 'ioredis';
import { Kafka, logLevel, type Admin } from 'kafkajs';
import { Pool } from 'pg';
import { config } from './config.js';

/** Read-only access to the infrastructure, used to verify the results of a run. */
export interface Probes {
  transactionsDb: Pool;
  antiFraudDb: Pool;
  kafkaAdmin: Admin;
  redis: Redis;
}

export async function openProbes(): Promise<Probes> {
  const kafkaAdmin = new Kafka({
    clientId: 'stress-tests',
    brokers: [...config.kafkaBrokers],
    logLevel: logLevel.NOTHING,
  }).admin();
  await kafkaAdmin.connect();

  return {
    transactionsDb: new Pool({ connectionString: config.transactionsDatabaseUrl }),
    antiFraudDb: new Pool({ connectionString: config.antiFraudDatabaseUrl }),
    kafkaAdmin,
    redis: new Redis(config.redisUrl),
  };
}

export async function closeProbes(probes: Probes): Promise<void> {
  await Promise.all([
    probes.transactionsDb.end(),
    probes.antiFraudDb.end(),
    probes.kafkaAdmin.disconnect(),
  ]);
  probes.redis.disconnect();
}

/** Total number of messages ever written to the dead-letter topics. */
export async function deadLetterCount(admin: Admin): Promise<number> {
  const topics = [TOPICS.TRANSACTION_CREATED_DLQ, TOPICS.TRANSACTION_EVALUATED_DLQ];
  let total = 0;
  for (const topic of topics) {
    const offsets = await admin.fetchTopicOffsets(topic);
    total += offsets.reduce((sum, partition) => sum + Number(partition.high), 0);
  }
  return total;
}

export interface CacheCounters {
  hits: number;
  misses: number;
}

export async function cacheCounters(redis: Redis): Promise<CacheCounters> {
  const info = await redis.info('stats');
  const read = (name: string): number => Number(new RegExp(`${name}:(\\d+)`).exec(info)?.[1] ?? 0);
  return { hits: read('keyspace_hits'), misses: read('keyspace_misses') };
}
