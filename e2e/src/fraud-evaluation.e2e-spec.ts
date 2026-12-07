import {
  CREATE_TRANSACTION,
  graphql,
  validInput,
  type TransactionResult,
} from './support/graphql.js';
import { waitForFinalStatus } from './support/polling.js';

describe('Anti-fraud evaluation', () => {
  it.each([
    [120, 'approved'],
    [1500, 'rejected'],
    // Boundaries: only values strictly greater than 1000 are rejected.
    [1000, 'approved'],
    [1000.01, 'rejected'],
  ])('a transaction of %s ends up %s', async (value, expectedStatus) => {
    const created = await graphql<{ createTransaction: TransactionResult }>(CREATE_TRANSACTION, {
      input: validInput({ value }),
    });
    expect(created.errors).toBeUndefined();
    const { transactionExternalId, transactionStatus } = created.data!.createTransaction;
    expect(transactionStatus.name).toBe('pending');

    const final = await waitForFinalStatus(transactionExternalId);

    expect(final.transactionStatus.name).toBe(expectedStatus);
    expect(final.value).toBe(value);
  });
});
