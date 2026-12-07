import { Logger } from '@nestjs/common';
import { MessageRetrier, type KafkaDeadLetterPublisher } from '@app/common';
import { Topics, TransactionStatus } from '@app/contracts';
import { EvaluateTransactionUseCase } from '../../../../../src/anti-fraud/application/evaluate-transaction/evaluate-transaction.use-case';
import { FraudEvaluator } from '../../../../../src/anti-fraud/domain/fraud-evaluator';
import { MaxAmountRule } from '../../../../../src/anti-fraud/domain/rules/max-amount.rule';
import { TransactionCreatedConsumer } from '../../../../../src/anti-fraud/infrastructure/messaging/transaction-created.consumer';
import { kafkaContext } from '../../../../../../../libs/common/test/doubles/kafka-context';
import { RecordingValidationResultPublisher } from '../../../../doubles/recording-validation-result.publisher';

const TRANSACTION_ID = '01a2494a-93e9-7837-a0be-977f7a750646';
const EVENT_ID = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';

describe('TransactionCreatedConsumer', () => {
  let results: RecordingValidationResultPublisher;
  let deadLetters: { publish: jest.Mock };
  let consumer: TransactionCreatedConsumer;
  let log: jest.SpyInstance;
  let warn: jest.SpyInstance;
  let waits: number[];

  const payload = (value: unknown): Record<string, unknown> => ({
    eventId: EVENT_ID,
    occurredAt: '2026-12-06T15:00:00.000Z',
    transactionExternalId: TRANSACTION_ID,
    value,
  });

  const handle = (message: unknown): Promise<void> =>
    consumer.handle(message, kafkaContext(message, Topics.TRANSACTION_CREATED));

  beforeEach(() => {
    results = new RecordingValidationResultPublisher();
    deadLetters = { publish: jest.fn().mockResolvedValue(undefined) };
    waits = [];
    consumer = new TransactionCreatedConsumer(
      new EvaluateTransactionUseCase(new FraudEvaluator([new MaxAmountRule(1000)]), results),
      new MessageRetrier(
        deadLetters as unknown as KafkaDeadLetterPublisher,
        [1000, 2000, 4000],
        (ms) => {
          waits.push(ms);
          return Promise.resolve();
        },
      ),
    );
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('approves a transaction within the limit', async () => {
    await handle(payload(120));

    expect(results.published).toEqual([
      { transactionExternalId: TRANSACTION_ID, decision: { status: TransactionStatus.APPROVED } },
    ]);
    expect(log).toHaveBeenCalledWith(`Transaction ${TRANSACTION_ID} approved (event ${EVENT_ID})`);
  });

  it('rejects a transaction above the limit and logs the rule and reason', async () => {
    await handle(payload(1500));

    expect(results.published[0]?.decision).toMatchObject({ status: TransactionStatus.REJECTED });
    expect(log).toHaveBeenCalledWith(
      `Transaction ${TRANSACTION_ID} rejected by max-amount: value exceeds limit of 1000 (event ${EVENT_ID})`,
    );
  });

  it.each([
    ['broken JSON', '{oops', 'payload must be a JSON object'],
    ['a value that is not a number', payload('1500'), 'value must be a positive number'],
  ])('moves %s to the dead-letter topic without evaluating it', async (_, message, error) => {
    await handle(message);

    expect(results.published).toEqual([]);
    expect(deadLetters.publish).toHaveBeenCalledWith(
      expect.anything(),
      Topics.TRANSACTION_CREATED_DLT,
      error,
      1,
    );
    expect(waits).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      `Message moved to ${Topics.TRANSACTION_CREATED_DLT} (partition 2, offset 42): ${error}`,
    );
  });

  it('retries when the result cannot be published and sends it once Kafka answers', async () => {
    jest
      .spyOn(results, 'publish')
      .mockRejectedValueOnce(new Error('broker unavailable'))
      .mockRejectedValueOnce(new Error('broker unavailable'));

    await handle(payload(120));

    expect(waits).toEqual([1000, 2000]);
    expect(results.published).toHaveLength(1);
    expect(deadLetters.publish).not.toHaveBeenCalled();
  });

  it('moves the message to the dead-letter topic when the result still cannot be published', async () => {
    results.failWith(new Error('broker unavailable'));

    await handle(payload(120));

    expect(waits).toEqual([1000, 2000, 4000]);
    expect(deadLetters.publish).toHaveBeenCalledWith(
      expect.anything(),
      Topics.TRANSACTION_CREATED_DLT,
      'broker unavailable',
      4,
    );
  });

  it('throws when the dead-letter topic cannot be written, so nothing is lost', async () => {
    deadLetters.publish.mockRejectedValue(new Error('broker unavailable'));

    await expect(handle('{oops')).rejects.toThrow('broker unavailable');
  });
});
