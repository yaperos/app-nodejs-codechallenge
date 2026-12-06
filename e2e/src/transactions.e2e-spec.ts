import {
  CREATE_TRANSACTION,
  GET_TRANSACTION,
  graphql,
  validInput,
  type CreateTransactionInput,
  type TransactionResult,
} from './support/graphql.js';

const BAD_USER_INPUT = 'BAD_USER_INPUT';

function createTransaction(input: CreateTransactionInput) {
  return graphql<{ createTransaction: TransactionResult }>(CREATE_TRANSACTION, { input });
}

function getTransaction(id: string) {
  return graphql<{ transaction: TransactionResult | null }>(GET_TRANSACTION, { id });
}

describe('Transactions', () => {
  describe('createTransaction', () => {
    it('creates the transaction as pending', async () => {
      const response = await createTransaction(validInput({ value: 120 }));

      expect(response.errors).toBeUndefined();
      const transaction = response.data!.createTransaction;
      expect(transaction).toEqual({
        transactionExternalId: expect.any(String) as string,
        transactionType: { name: 'Transferencia' },
        transactionStatus: { name: 'pending' },
        value: 120,
        createdAt: expect.any(String) as string,
      });
      expect(Number.isNaN(Date.parse(transaction.createdAt))).toBe(false);
    });

    it.each([
      ['a malformed account id', { accountExternalIdDebit: 'not-a-uuid' }],
      ['a zero value', { value: 0 }],
      ['a negative value', { value: -10 }],
      ['more than 2 decimals', { value: 1.135 }],
      ['an unknown transaction type', { tranferTypeId: 99 }],
    ])('rejects %s with BAD_USER_INPUT', async (_case, overrides) => {
      const response = await createTransaction(validInput(overrides));

      expect(response.data).toBeNull();
      expect(response.errors?.[0]?.extensions?.code).toBe(BAD_USER_INPUT);
    });

    it('rejects a transfer between the same account with BAD_USER_INPUT', async () => {
      const account = crypto.randomUUID();

      const response = await createTransaction(
        validInput({ accountExternalIdDebit: account, accountExternalIdCredit: account }),
      );

      expect(response.data).toBeNull();
      expect(response.errors?.[0]?.extensions?.code).toBe(BAD_USER_INPUT);
    });
  });

  describe('transaction', () => {
    it('returns a created transaction', async () => {
      const created = await createTransaction(validInput({ value: 250.75 }));
      const { transactionExternalId } = created.data!.createTransaction;

      const response = await getTransaction(transactionExternalId);

      expect(response.errors).toBeUndefined();
      // The anti-fraud decision may already have been applied when the query runs.
      expect(response.data!.transaction).toEqual({
        ...created.data!.createTransaction,
        transactionStatus: { name: expect.stringMatching(/^(pending|approved)$/) as string },
      });
    });

    it('returns null for a transaction that does not exist', async () => {
      const response = await getTransaction(crypto.randomUUID());

      expect(response.errors).toBeUndefined();
      expect(response.data!.transaction).toBeNull();
    });

    it('rejects an id that is not a UUID with BAD_USER_INPUT', async () => {
      const response = await getTransaction('not-a-uuid');

      expect(response.errors?.[0]?.extensions?.code).toBe(BAD_USER_INPUT);
    });
  });
});
