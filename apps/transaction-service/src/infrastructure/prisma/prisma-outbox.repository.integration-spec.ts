import { TOPICS } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import type { OutboxEvent } from '../../domain/ports/outbox.repository.js';
import { Transaction } from '../../domain/transaction.js';
import { sleep } from '../../shared/sleep.js';
import {
  consumeMessages,
  fakeConfig,
  startKafka,
  startPostgres,
  type KafkaFixture,
  type PostgresFixture,
} from '../../test/containers.js';
import { KafkaEventPublisher } from '../kafka/kafka-event-publisher.js';
import { PrismaOutboxRepository } from './prisma-outbox.repository.js';
import { PrismaTransactionCatalog } from './prisma-transaction.catalog.js';
import { PrismaTransactionRepository } from './prisma-transaction.repository.js';
import { PrismaService } from './prisma.service.js';

const NO_MIN_AGE = { minAgeMs: 0, limit: 100 };
/** Keeps the first batch's transaction open long enough for the second one to overlap. */
const SLOW_PUBLISH_MS = 500;

describe('Outbox relay batches (Postgres + Kafka)', () => {
  let postgres: PostgresFixture;
  let kafka: KafkaFixture;
  let prisma: PrismaService;
  let transactions: PrismaTransactionRepository;
  let outbox: PrismaOutboxRepository;
  let publisher: KafkaEventPublisher;

  beforeAll(async () => {
    [postgres, kafka] = await Promise.all([startPostgres(), startKafka()]);
    prisma = new PrismaService(fakeConfig({ DATABASE_URL: postgres.databaseUrl }));
    await prisma.$connect();
    transactions = new PrismaTransactionRepository(prisma, new PrismaTransactionCatalog(prisma));
    outbox = new PrismaOutboxRepository(prisma);
    publisher = new KafkaEventPublisher(kafka.kafka);
  });

  afterAll(async () => {
    await publisher.onModuleDestroy();
    await prisma.$disconnect();
    await Promise.all([postgres.container.stop(), kafka.container.stop()]);
  });

  beforeEach(async () => {
    await prisma.outboxEvent.deleteMany();
  });

  it('vacuums the outbox after a fixed number of dead rows, as a queue table', async () => {
    const [table] = await prisma.$queryRaw<{ options: string[] }[]>`
      SELECT reloptions AS options FROM pg_class WHERE relname = 'outbox_events'`;

    expect(table?.options).toEqual(
      expect.arrayContaining([
        'autovacuum_vacuum_scale_factor=0',
        'autovacuum_vacuum_threshold=1000',
      ]),
    );
  });

  /** Stores transactions with their outbox events, as the creation use case does. */
  async function storePendingEvents(count: number): Promise<string[]> {
    const keys: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const transaction = Transaction.create({
        accountExternalIdDebit: crypto.randomUUID(),
        accountExternalIdCredit: crypto.randomUUID(),
        transactionTypeId: 1,
        value: new Decimal('10'),
      });
      await transactions.saveWithOutboxEvent(transaction, {
        topic: TOPICS.TRANSACTION_CREATED,
        key: transaction.transactionExternalId,
        payload: transaction.toCreatedEvent(),
      });
      keys.push(transaction.transactionExternalId);
    }
    return keys;
  }

  it('publishes the pending events to Kafka and deletes them from the outbox', async () => {
    const keys = await storePendingEvents(3);

    const published = await outbox.processPendingBatch(NO_MIN_AGE, (events) =>
      publisher.publishBatch(events),
    );

    expect(published).toBe(3);
    await expect(prisma.outboxEvent.count()).resolves.toBe(0);
    const messages = await consumeMessages(kafka.kafka, TOPICS.TRANSACTION_CREATED, 3);
    expect(messages.map((message) => message.key).sort()).toEqual([...keys].sort());
  });

  it('leaves recent events to the immediate publish (minimum age)', async () => {
    await storePendingEvents(1);

    const published = await outbox.processPendingBatch({ minAgeMs: 60_000, limit: 100 }, () =>
      Promise.resolve(),
    );

    expect(published).toBe(0);
    await expect(prisma.outboxEvent.count()).resolves.toBe(1);
  });

  it('keeps the events in the outbox when publishing fails (rollback)', async () => {
    await storePendingEvents(2);

    await expect(
      outbox.processPendingBatch(NO_MIN_AGE, () =>
        Promise.reject(new Error('broker not available')),
      ),
    ).rejects.toThrow('broker not available');

    await expect(prisma.outboxEvent.count()).resolves.toBe(2);
  });

  it('never gives the same row to two concurrent relays (FOR UPDATE SKIP LOCKED)', async () => {
    const keys = await storePendingEvents(20);
    const publishedKeys: string[] = [];
    const slowPublish = async (events: OutboxEvent[]): Promise<void> => {
      await sleep(SLOW_PUBLISH_MS);
      publishedKeys.push(...events.map((event) => event.key));
    };

    const counts = await Promise.all([
      outbox.processPendingBatch({ minAgeMs: 0, limit: 15 }, slowPublish),
      outbox.processPendingBatch({ minAgeMs: 0, limit: 15 }, slowPublish),
    ]);

    // Both relays worked at the same time on disjoint rows: every event exactly once.
    expect(counts[0] + counts[1]).toBe(20);
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(new Set(publishedKeys).size).toBe(publishedKeys.length);
    expect([...publishedKeys].sort()).toEqual([...keys].sort());
    await expect(prisma.outboxEvent.count()).resolves.toBe(0);
  });
});
