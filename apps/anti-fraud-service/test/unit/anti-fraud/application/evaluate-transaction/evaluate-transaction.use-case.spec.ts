import { TransactionStatus } from '@app/contracts';
import { EvaluateTransactionUseCase } from '../../../../../src/anti-fraud/application/evaluate-transaction/evaluate-transaction.use-case';
import { FraudEvaluator } from '../../../../../src/anti-fraud/domain/fraud-evaluator';
import { MaxAmountRule } from '../../../../../src/anti-fraud/domain/rules/max-amount.rule';
import { RecordingValidationResultPublisher } from '../../../../doubles/recording-validation-result.publisher';

const TRANSACTION_ID = '01a2494a-93e9-7837-a0be-977f7a750646';

describe('EvaluateTransactionUseCase', () => {
  let results: RecordingValidationResultPublisher;
  let useCase: EvaluateTransactionUseCase;

  beforeEach(() => {
    results = new RecordingValidationResultPublisher();
    useCase = new EvaluateTransactionUseCase(
      new FraudEvaluator([new MaxAmountRule(1000)]),
      results,
    );
  });

  it('publishes an approval for a value within the limit', async () => {
    const decision = await useCase.execute({ transactionExternalId: TRANSACTION_ID, value: 120 });

    expect(decision).toEqual({ status: TransactionStatus.APPROVED });
    expect(results.published).toEqual([
      { transactionExternalId: TRANSACTION_ID, decision: { status: TransactionStatus.APPROVED } },
    ]);
  });

  it('publishes a rejection with its reason for a value above the limit', async () => {
    await useCase.execute({ transactionExternalId: TRANSACTION_ID, value: 1500 });

    expect(results.published).toEqual([
      {
        transactionExternalId: TRANSACTION_ID,
        decision: {
          status: TransactionStatus.REJECTED,
          rule: 'max-amount',
          reason: 'value exceeds limit of 1000',
        },
      },
    ]);
  });

  it('gives the same result when the same transaction arrives again', async () => {
    const command = { transactionExternalId: TRANSACTION_ID, value: 1500 };

    await useCase.execute(command);
    await useCase.execute(command);

    expect(results.published[1]).toEqual(results.published[0]);
  });

  it('rejects when the result cannot be published, so the message is retried', async () => {
    results.failWith(new Error('broker unavailable'));

    await expect(
      useCase.execute({ transactionExternalId: TRANSACTION_ID, value: 120 }),
    ).rejects.toThrow('broker unavailable');
  });
});
