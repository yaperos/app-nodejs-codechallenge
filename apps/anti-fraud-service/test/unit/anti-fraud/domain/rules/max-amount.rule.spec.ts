import { TransactionStatus } from '@app/contracts';
import { MaxAmountRule } from '../../../../../src/anti-fraud/domain/rules/max-amount.rule';

describe('MaxAmountRule', () => {
  const rule = new MaxAmountRule(1000);

  it.each([0.01, 120, 999.99, 1000])('approves %p (up to the limit, included)', (value) => {
    expect(rule.evaluate({ value })).toEqual({ status: TransactionStatus.APPROVED });
  });

  it.each([1000.01, 1500])('rejects %p, above the limit', (value) => {
    expect(rule.evaluate({ value })).toEqual({
      status: TransactionStatus.REJECTED,
      rule: 'max-amount',
      reason: 'value exceeds limit of 1000',
    });
  });

  it('uses the configured limit', () => {
    const decision = new MaxAmountRule(2500.5).evaluate({ value: 2500.51 });

    expect(decision).toMatchObject({ reason: 'value exceeds limit of 2500.5' });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('refuses the limit %p', (maxValue) => {
    expect(() => new MaxAmountRule(maxValue)).toThrow(RangeError);
  });
});
