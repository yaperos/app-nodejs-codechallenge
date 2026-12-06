import { TOPICS } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import type { EventMessage } from '../../domain/ports/event-publisher.js';
import { IdempotencyKeyTakenError } from '../../domain/ports/transaction.repository.js';
import { Transaction } from '../../domain/transaction.js';
import { TRANSACTION_STATUS_ID } from '../../domain/transaction-status.js';
import { fakeConfig, startPostgres, type PostgresFixture } from '../../test/containers.js';
import { PrismaTransactionCatalog } from './prisma-transaction.catalog.js';
import { PrismaTransactionRepository } from './prisma-transaction.repository.js';
import { PrismaService } from './prisma.service.js';

function newTransaction(value = '120'): Transaction {
  return Transaction.create({
    accountExternalIdDebit: crypto.randomUUID(),
    accountExternalIdCredit: crypto.randomUUID(),
    transactionTypeId: 1,
    value: new Decimal(value),
  });
}

function createdEvent(transaction: Transaction): EventMessage {
  return {
    topic: TOPICS.TRANSACTION_CREATED,
    key: transaction.transactionExternalId,
    payload: transaction.toCreatedEvent(),
  };
}

describe('PrismaTransactionRepository (Postgres)', () => {
  let postgres: PostgresFixture;
  let prisma: PrismaService;
  let repository: PrismaTransactionRepository;

  beforeAll(async () => {
    postgres = await startPostgres();
    prisma = new PrismaService(fakeConfig({ DATABASE_URL: postgres.databaseUrl }));
    await prisma.$connect();
    const catalog = new PrismaTransactionCatalog(prisma);
    await catalog.onModuleInit();
    repository = new PrismaTransactionRepository(prisma, catalog);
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

    const outboxEventId = await repository.saveWithOutboxEvent(
      transaction,
      createdEvent(transaction),
    );

    await expect(repository.findView(transaction.transactionExternalId)).resolves.toEqual({
      transactionExternalId: transaction.transactionExternalId,
      transactionTypeName: 'Transferencia',
      transactionStatusName: 'pending',
      value: '1000.01',
      createdAt: transaction.createdAt.toISOString(),
    });
    const outbox = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: outboxEventId } });
    expect(outbox.eventKey).toBe(transaction.transactionExternalId);
  });

  it('stores neither row when the outbox insert fails (single database transaction)', async () => {
    const transaction = newTransaction();
    // A key longer than the VARCHAR(100) column: the second INSERT fails.
    const event = { ...createdEvent(transaction), key: 'x'.repeat(101) };

    await expect(repository.saveWithOutboxEvent(transaction, event)).rejects.toThrow();

    await expect(repository.findView(transaction.transactionExternalId)).resolves.toBeNull();
  });

  it('changes the status only while the transaction is pending', async () => {
    const transaction = newTransaction();
    await repository.saveWithOutboxEvent(transaction, createdEvent(transaction));
    const id = transaction.transactionExternalId;

    // The updated view comes back from the UPDATE itself.
    await expect(
      repository.updateStatusIfPending(id, TRANSACTION_STATUS_ID.APPROVED),
    ).resolves.toEqual({
      transactionExternalId: id,
      transactionTypeName: 'Transferencia',
      transactionStatusName: 'approved',
      value: '120.00',
      createdAt: transaction.createdAt.toISOString(),
    });
    // Already final: a duplicate or late decision changes nothing.
    await expect(
      repository.updateStatusIfPending(id, TRANSACTION_STATUS_ID.REJECTED),
    ).resolves.toBeNull();
    await expect(repository.findView(id)).resolves.toMatchObject({
      transactionStatusName: 'approved',
    });
  });

  it('maps a duplicated Idempotency-Key (unique violation) to IdempotencyKeyTakenError', async () => {
    const idempotency = { key: `key-${crypto.randomUUID()}`, requestHash: 'a'.repeat(64) };
    const first = newTransaction();
    const second = newTransaction();
    await repository.saveWithOutboxEvent(first, createdEvent(first), idempotency);

    await expect(
      repository.saveWithOutboxEvent(second, createdEvent(second), idempotency),
    ).rejects.toBeInstanceOf(IdempotencyKeyTakenError);
    await expect(repository.findByIdempotencyKey(idempotency.key)).resolves.toEqual({
      transactionExternalId: first.transactionExternalId,
      requestHash: idempotency.requestHash,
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

  it('rejects a transfer between the same account through the CHECK constraint', async () => {
    const account = crypto.randomUUID();

    await expect(
      prisma.$executeRaw`
        INSERT INTO transactions (transaction_external_id, account_external_id_debit,
          account_external_id_credit, transaction_type_id, value)
        VALUES (${crypto.randomUUID()}::uuid, ${account}::uuid, ${account}::uuid, 1, 10)`,
    ).rejects.toThrow(/transactions_distinct_accounts_check/);
  });
});
