import type { ClientKafka } from '@nestjs/microservices';
import { Topics, TransactionStatus } from '@app/contracts';
import { of, throwError } from 'rxjs';
import { APPROVED, rejected } from '../../../../../src/anti-fraud/domain/fraud-decision';
import { KafkaValidationResultPublisher } from '../../../../../src/anti-fraud/infrastructure/messaging/kafka-validation-result.publisher';

const TRANSACTION_ID = '01a2494a-93e9-7837-a0be-977f7a750646';
const UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('KafkaValidationResultPublisher', () => {
  let kafka: { connect: jest.Mock; emit: jest.Mock };
  let publisher: KafkaValidationResultPublisher;

  beforeEach(() => {
    kafka = {
      connect: jest.fn().mockResolvedValue(undefined),
      emit: jest.fn().mockReturnValue(of([])),
    };
    publisher = new KafkaValidationResultPublisher(kafka as unknown as ClientKafka);
  });

  it('connects to the broker at startup', async () => {
    await publisher.onModuleInit();

    expect(kafka.connect).toHaveBeenCalledTimes(1);
  });

  it('publishes an approval keyed by the transaction id, without a reason', async () => {
    const occurredAt = new Date('2026-12-06T15:00:01.000Z');
    jest.useFakeTimers({ now: occurredAt });

    try {
      await publisher.publish({ transactionExternalId: TRANSACTION_ID, decision: APPROVED });
    } finally {
      jest.useRealTimers();
    }

    expect(kafka.emit).toHaveBeenCalledWith(Topics.TRANSACTION_VALIDATED, {
      key: TRANSACTION_ID,
      value: {
        eventId: expect.stringMatching(UUID_V7),
        occurredAt: occurredAt.toISOString(),
        transactionExternalId: TRANSACTION_ID,
        status: TransactionStatus.APPROVED,
      },
    });
  });

  it('publishes a rejection with its reason but not the internal rule name', async () => {
    await publisher.publish({
      transactionExternalId: TRANSACTION_ID,
      decision: rejected('max-amount', 'value exceeds limit of 1000'),
    });

    const [, { value }] = kafka.emit.mock.calls[0] as [string, { value: Record<string, unknown> }];
    expect(value).toMatchObject({
      status: TransactionStatus.REJECTED,
      reason: 'value exceeds limit of 1000',
    });
    expect(value).not.toHaveProperty('rule');
  });

  it('gives every message its own event id', async () => {
    const validation = { transactionExternalId: TRANSACTION_ID, decision: APPROVED };

    await publisher.publish(validation);
    await publisher.publish(validation);

    const ids = kafka.emit.mock.calls.map(
      ([, message]: [string, { value: { eventId: string } }]) => message.value.eventId,
    );
    expect(new Set(ids).size).toBe(2);
  });

  it('rejects when the broker does not acknowledge the message', async () => {
    kafka.emit.mockReturnValue(throwError(() => new Error('broker unavailable')));

    await expect(
      publisher.publish({ transactionExternalId: TRANSACTION_ID, decision: APPROVED }),
    ).rejects.toThrow('broker unavailable');
  });
});
