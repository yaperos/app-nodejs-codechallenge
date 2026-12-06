import { TOPICS, type Topic } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import type { EventMessage } from '../../domain/ports/event-publisher.js';
import { IdempotencyKeyTakenError } from '../../domain/ports/transaction.repository.js';
import { Transaction } from '../../domain/transaction.js';
import { TRANSACTION_STATUS_ID } from '../../domain/transaction-status.js';
import { fakeConfig, startPostgres, type PostgresFixture } from '../../test/containers.js';
import { PrismaTransactionRepository } from './prisma-transaction.repository.js';
import { PrismaService } from './prisma.service.js';

function newTransaction(value = '120'): Transaction {
  return Transaction.create({
    account_external_id_debit: crypto.randomUUID(),
    account_external_id_credit: crypto.randomUUID(),
    transaction_type_id: 1,
    value: new Decimal(value),
  });
}

function createdEvent(transaction: Transaction, topic: Topic = TOPICS.TRANSACTION_CREATED) {
  return {
    topic,
    key: transaction.transaction_external_id,
    payload: transaction.toCreatedEvent(),
  } satisfies EventMessage;
}

describe('PrismaTransactionRepository (Postgres)', () => {
  let postgres: PostgresFixture;
  let prisma: PrismaService;
  let repository: PrismaTransactionRepository;

  beforeAll(async () => {
    postgres = await startPostgres();
    prisma = new PrismaService(fakeConfig({ DATABASE_URL: postgres.databaseUrl }));
    await prisma.$connect();
    repository = new PrismaTransactionRepository(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await postgres.container.stop();
  });

  it('runs the real migrations, including the catalog rows', async () => {
    await expect(prisma.transactionStatus.findMany({ orderBy: { id: 'asc' } })).resolves.toEqual([
      { id: 1, name: 'pending' },
      { id: 2, name: 'approved' },
      { id: 3, name: 'rejected' },
    ]);
    await expect(prisma.transactionType.findMany()).resolves.toEqual([
      { id: 1, name: 'Transferencia' },
    ]);
  });

  it('stores the transaction and its outbox event together', async () => {
    const transaction = newTransaction('1000.01');

    const outbox_event_id = await repository.saveWithOutboxEvent(
      transaction,
      createdEvent(transaction),
    );

    await expect(repository.findView(transaction.transaction_external_id)).resolves.toEqual({
      transaction_external_id: transaction.transaction_external_id,
      transaction_type_name: 'Transferencia',
      transaction_status_name: 'pending',
      value: '1000.01',
      created_at: transaction.created_at.toISOString(),
    });
    const outbox = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: outbox_event_id } });
    expect(outbox.event_key).toBe(transaction.transaction_external_id);
  });

  it('stores neither row when the outbox insert fails (single database transaction)', async () => {
    const transaction = newTransaction();
    // Longer than the VARCHAR(100) column: the second INSERT fails.
    const invalidTopic = 'x'.repeat(101) as Topic;

    await expect(
      repository.saveWithOutboxEvent(transaction, createdEvent(transaction, invalidTopic)),
    ).rejects.toThrow();

    await expect(repository.findView(transaction.transaction_external_id)).resolves.toBeNull();
  });

  it('changes the status only while the transaction is pending', async () => {
    const transaction = newTransaction();
    await repository.saveWithOutboxEvent(transaction, createdEvent(transaction));
    const id = transaction.transaction_external_id;

    await expect(
      repository.updateStatusIfPending(id, TRANSACTION_STATUS_ID.APPROVED),
    ).resolves.toBe(true);
    // Already final: a duplicate or late decision changes nothing.
    await expect(
      repository.updateStatusIfPending(id, TRANSACTION_STATUS_ID.REJECTED),
    ).resolves.toBe(false);
    await expect(repository.findView(id)).resolves.toMatchObject({
      transaction_status_name: 'approved',
    });
  });

  it('maps a duplicated Idempotency-Key (unique violation) to IdempotencyKeyTakenError', async () => {
    const idempotency = { key: `key-${crypto.randomUUID()}`, request_hash: 'a'.repeat(64) };
    const first = newTransaction();
    const second = newTransaction();
    await repository.saveWithOutboxEvent(first, createdEvent(first), idempotency);

    await expect(
      repository.saveWithOutboxEvent(second, createdEvent(second), idempotency),
    ).rejects.toBeInstanceOf(IdempotencyKeyTakenError);
    await expect(repository.findByIdempotencyKey(idempotency.key)).resolves.toEqual({
      transaction_external_id: first.transaction_external_id,
      request_hash: idempotency.request_hash,
    });
  });

  it('rejects a non-positive value through the CHECK constraint', async () => {
    await expect(
      prisma.$executeRaw`
        INSERT INTO transactions (transaction_external_id, account_external_id_debit,
          account_external_id_credit, transaction_type_id, value)
        VALUES (${crypto.randomUUID()}::uuid, ${crypto.randomUUID()}::uuid,
          ${crypto.randomUUID()}::uuid, 1, 0)`,
    ).rejects.toThrow(/transactions_value_positive_check/);
  });
});
