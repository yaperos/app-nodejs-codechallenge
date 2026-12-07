import { TransactionStatus } from '@app/contracts';
import { APPROVED, rejected } from '../../../../src/anti-fraud/domain/fraud-decision';
import { FraudEvaluator } from '../../../../src/anti-fraud/domain/fraud-evaluator';
import type { FraudRule } from '../../../../src/anti-fraud/domain/fraud-rule';

function ruleThat(name: string, decide: (value: number) => boolean): FraudRule & { calls: number } {
  return {
    name,
    calls: 0,
    evaluate({ value }) {
      this.calls += 1;
      return decide(value) ? APPROVED : rejected(name, `${name} failed`);
    },
  };
}

describe('FraudEvaluator', () => {
  it('approves when every rule approves', () => {
    const evaluator = new FraudEvaluator([ruleThat('a', () => true), ruleThat('b', () => true)]);

    expect(evaluator.evaluate({ value: 120 })).toEqual({ status: TransactionStatus.APPROVED });
  });

  it('rejects when any rule rejects', () => {
    const evaluator = new FraudEvaluator([ruleThat('a', () => true), ruleThat('b', () => false)]);

    expect(evaluator.evaluate({ value: 120 })).toEqual({
      status: TransactionStatus.REJECTED,
      rule: 'b',
      reason: 'b failed',
    });
  });

  it('returns the first rejection and skips the remaining rules', () => {
    const first = ruleThat('first', () => false);
    const second = ruleThat('second', () => false);

    const decision = new FraudEvaluator([first, second]).evaluate({ value: 120 });

    expect(decision).toMatchObject({ rule: 'first' });
    expect(second.calls).toBe(0);
  });

  it('is not affected by later changes to the given list', () => {
    const rules = [ruleThat('a', () => true)];
    const evaluator = new FraudEvaluator(rules);

    rules.push(ruleThat('b', () => false));

    expect(evaluator.evaluate({ value: 120 }).status).toBe(TransactionStatus.APPROVED);
  });

  it('refuses to work without rules, which would approve everything', () => {
    expect(() => new FraudEvaluator([])).toThrow(RangeError);
  });
});
