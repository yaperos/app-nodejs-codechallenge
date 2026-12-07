import { Logger } from '@nestjs/common';
import { MessageRetrier, type KafkaDeadLetterPublisher } from '@app/common';
import { Topics } from '@app/contracts';
import { UpdateTransactionStatusUseCase } from '../../../../../src/transaction/application/update-transaction-status/update-transaction-status.use-case';
import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';

import { TransactionValidatedConsumer } from '../../../../../src/transaction/infrastructure/messaging/transaction-validated.consumer';
import { InMemoryTransactionCache } from '../../../../doubles/in-memory-transaction.cache';
import { InMemoryTransactionRepository } from '../../../../doubles/in-memory-transaction.repository';
import { kafkaContext } from '../../../../../../../libs/common/test/doubles/kafka-context';

const EVENT_ID = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';
const MISSING_ID = 'b2c9e1f0-0d4a-4c8e-8f37-2a6b5c4d3e21';

describe('TransactionValidatedConsumer', () => {
  let transactions: InMemoryTransactionRepository;
  let deadLetters: { publish: jest.Mock };
  let consumer: TransactionValidatedConsumer;
  let transactionExternalId: string;
  let log: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let waits: number[];

  const payload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    eventId: EVENT_ID,
    occurredAt: '2026-12-05T15:00:02.000Z',
    transactionExternalId,
    status: TransactionStatus.APPROVED,
    ...overrides,
  });

  const handle = (value: unknown): Promise<void> => consumer.handle(value, kafkaContext(value));

  const currentStatus = async (): Promise<TransactionStatus | undefined> =>
    (await transactions.findByExternalId(transactionExternalId))?.status;

  beforeEach(async () => {
    transactions = new InMemoryTransactionRepository();
    deadLetters = { publish: jest.fn().mockResolvedValue(undefined) };
    waits = [];
    consumer = new TransactionValidatedConsumer(
      new UpdateTransactionStatusUseCase(transactions, new InMemoryTransactionCache()),
      new MessageRetrier(
        deadLetters as unknown as KafkaDeadLetterPublisher,
        [1000, 2000, 4000],
        (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      ),
    );
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();

    const stored = await transactions.save(
      Transaction.create({
        accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
        accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        transactionTypeId: 1,
        value: 1500,
      }),
    );
    transactionExternalId = stored.transactionExternalId;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('applies the result and logs the new status', async () => {
    await handle(
      payload({ status: TransactionStatus.REJECTED, reason: 'value exceeds limit of 1000' }),
    );

    expect(await currentStatus()).toBe(TransactionStatus.REJECTED);
    expect(transactions.history[0]).toMatchObject({
      reason: 'value exceeds limit of 1000',
      eventId: EVENT_ID,
    });
    expect(log).toHaveBeenCalledWith(
      `Transaction ${transactionExternalId} is now rejected (event ${EVENT_ID})`,
    );
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('logs a redelivered event as a duplicate and changes nothing', async () => {
    await handle(payload());
    await handle(payload());

    expect(transactions.history).toHaveLength(1);
    expect(log).toHaveBeenLastCalledWith(
      `Ignored duplicate event ${EVENT_ID}: transaction ${transactionExternalId} is already approved`,
    );
  });

  it('warns about an event for an unknown transaction', async () => {
    await handle(payload({ transactionExternalId: MISSING_ID }));

    expect(warn).toHaveBeenCalledWith(
      `Ignored event ${EVENT_ID}: transaction ${MISSING_ID} does not exist`,
    );
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it.each([
    ['a payload that is not JSON', '{oops', 'payload must be a JSON object'],
    ['a malformed id', { eventId: 'x' }, 'eventId must be a UUID'],
  ])(
    'moves %s to the dead-letter topic without touching the transaction',
    async (_, value, error) => {
      const message = typeof value === 'string' ? value : payload(value);
      const context = kafkaContext(message);

      await consumer.handle(message, context);

      expect(deadLetters.publish).toHaveBeenCalledWith(
        context,
        Topics.TRANSACTION_VALIDATED_DLT,
        error,
        1,
      );
      expect(waits).toEqual([]);
      expect(await currentStatus()).toBe(TransactionStatus.PENDING);
      expect(warn).toHaveBeenCalledWith(
        `Message moved to ${Topics.TRANSACTION_VALIDATED_DLT} (partition 2, offset 42): ${error}`,
      );
    },
  );

  it('moves a status other than approved or rejected to the dead-letter topic', async () => {
    await handle(payload({ status: TransactionStatus.PENDING }));

    expect(deadLetters.publish).toHaveBeenCalledWith(
      expect.anything(),
      Topics.TRANSACTION_VALIDATED_DLT,
      'status pending is not a valid validation result (expected approved or rejected)',
      1,
    );
    expect(transactions.history).toHaveLength(0);
  });

  it('retries when the database fails and applies the result once it is back', async () => {
    const update = transactions.updateStatusIfPending.bind(transactions);
    jest
      .spyOn(transactions, 'updateStatusIfPending')
      .mockRejectedValueOnce(new Error('connection terminated'))
      .mockImplementation(update);

    await handle(payload());

    expect(waits).toEqual([1000]);
    expect(await currentStatus()).toBe(TransactionStatus.APPROVED);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('moves the message to the dead-letter topic when the database is still down after the retries', async () => {
    jest
      .spyOn(transactions, 'updateStatusIfPending')
      .mockRejectedValue(new Error('connection terminated'));

    await handle(payload());

    expect(waits).toEqual([1000, 2000, 4000]);
    expect(deadLetters.publish).toHaveBeenCalledWith(
      expect.anything(),
      Topics.TRANSACTION_VALIDATED_DLT,
      'connection terminated',
      4,
    );
    expect(await currentStatus()).toBe(TransactionStatus.PENDING);
  });

  it('throws when the dead-letter topic cannot be written, so the message is not lost', async () => {
    deadLetters.publish.mockRejectedValue(new Error('broker unavailable'));

    await expect(handle('{oops')).rejects.toThrow('broker unavailable');
  });
});
