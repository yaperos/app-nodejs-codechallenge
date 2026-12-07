import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { toTransactionResponse } from '../../../../../src/transaction/infrastructure/http/transaction-response.mapper';

describe('toTransactionResponse', () => {
  it('returns only the fields of the public contract', () => {
    const response = toTransactionResponse({
      transactionExternalId: '01a2494a-93e9-7837-a0be-977f7a750646',
      accountExternalIdDebit: '3f2b8c1a-6d4e-4f7a-9b0c-1d2e3f4a5b6c',
      accountExternalIdCredit: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
      transactionTypeId: 1,
      transactionTypeName: 'IMMEDIATE',
      value: 120.5,
      status: TransactionStatus.APPROVED,
      createdAt: new Date('2026-12-05T15:04:05.123Z'),
      updatedAt: new Date('2026-12-05T15:04:06.000Z'),
    });

    expect(response).toEqual({
      transactionExternalId: '01a2494a-93e9-7837-a0be-977f7a750646',
      transactionType: { name: 'IMMEDIATE' },
      transactionStatus: { name: 'approved' },
      value: 120.5,
      createdAt: '2026-12-05T15:04:05.123Z',
    });
  });
});
