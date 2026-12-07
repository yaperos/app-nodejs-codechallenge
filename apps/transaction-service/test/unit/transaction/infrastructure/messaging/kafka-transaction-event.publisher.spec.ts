import { Logger } from '@nestjs/common';
import type { ClientKafka } from '@nestjs/microservices';
import { Topics } from '@app/contracts';
import { of, throwError } from 'rxjs';
import { Transaction } from '../../../../../src/transaction/domain/transaction';
import { KafkaTransactionEventPublisher } from '../../../../../src/transaction/infrastructure/messaging/kafka-transaction-event.publisher';

const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('KafkaTransactionEventPublisher', () => {
  let kafka: { connect: jest.Mock; emit: jest.Mock };
  let publisher: KafkaTransactionEventPublisher;

  const transaction = Transaction.create({
    accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
    accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
    transactionTypeId: 1,
    value: 120.5,
  });

  beforeEach(() => {
    kafka = {
      connect: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn().mockReturnValue(of([])),
    };
    publisher = new KafkaTransactionEventPublisher(kafka as unknown as ClientKafka);
  });

  it('connects when the module starts', async () => {
    await publisher.onModuleInit();

    expect(kafka.connect).toHaveBeenCalledTimes(1);
  });

  it('publishes transaction.created keyed by the transaction id', async () => {
    const occurredAt = new Date('2026-12-05T15:00:00.000Z');
    jest.useFakeTimers({ now: occurredAt });

    try {
      await publisher.publishCreated(transaction);
    } finally {
      jest.useRealTimers();
    }

    expect(kafka.emit).toHaveBeenCalledWith(Topics.TRANSACTION_CREATED, {
      key: transaction.transactionExternalId,
      value: {
        eventId: expect.stringMatching(UUID_V7),
        occurredAt: occurredAt.toISOString(),
        transactionExternalId: transaction.transactionExternalId,
        value: 120.5,
      },
    });
  });

  it('gives every event its own id', async () => {
    await publisher.publishCreated(transaction);
    await publisher.publishCreated(transaction);

    const [first, second] = kafka.emit.mock.calls.map(
      ([, message]: [string, { value: { eventId: string } }]) => message.value.eventId,
    );
    expect(first).not.toBe(second);
  });

  it('only logs when the broker does not acknowledge the message, so the POST does not fail', async () => {
    const failure = new Error('broker unavailable');
    kafka.emit.mockReturnValue(throwError(() => failure));
    const error = jest.spyOn(Logger.prototype, 'error').mockImplementation();

    try {
      await expect(publisher.publishCreated(transaction)).resolves.toBeUndefined();
      expect(error).toHaveBeenCalledWith(
        `Could not publish ${Topics.TRANSACTION_CREATED} for transaction ${transaction.transactionExternalId}, it stays pending: broker unavailable`,
        failure.stack,
      );
    } finally {
      error.mockRestore();
    }
  });
});
