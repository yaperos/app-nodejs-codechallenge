import { jest } from '@jest/globals';
import type { TransactionRepository } from '../domain/ports/transaction.repository.js';
import type { TransactionView } from '../domain/transaction-view.js';
import { GetTransactionUseCase } from './get-transaction.use-case.js';

const VIEW: TransactionView = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  transaction_type_name: 'Transferencia',
  transaction_status_name: 'pending',
  value: '120.00',
  created_at: '2026-12-06T12:00:00.000Z',
};

function createUseCase(view: TransactionView | null): GetTransactionUseCase {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(),
    findView: jest.fn<TransactionRepository['findView']>(() => Promise.resolve(view)),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(),
  };
  return new GetTransactionUseCase(repository);
}

describe('GetTransactionUseCase', () => {
  it('returns the transaction view', async () => {
    await expect(createUseCase(VIEW).execute(VIEW.transaction_external_id)).resolves.toEqual(VIEW);
  });

  it('returns null when the transaction does not exist', async () => {
    await expect(createUseCase(null).execute(VIEW.transaction_external_id)).resolves.toBeNull();
  });
});
