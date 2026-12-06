import { decideTransaction } from './anti-fraud-rule';

describe('decideTransaction', () => {
  it('approves a transaction at the 1000 threshold', () => {
    expect(decideTransaction(1000)).toBe('approved');
  });

  it('rejects a transaction greater than 1000', () => {
    expect(decideTransaction(1000.01)).toBe('rejected');
  });
});
