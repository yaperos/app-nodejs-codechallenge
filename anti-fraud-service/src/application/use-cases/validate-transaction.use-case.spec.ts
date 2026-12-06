import { ValidateTransactionUseCase } from './validate-transaction.use-case';
import type { TransactionStatusPublisherPort } from '../ports/transaction-status-publisher.port';

describe('ValidateTransactionUseCase', () => {
  let publisher: jest.Mocked<TransactionStatusPublisherPort>;

  beforeEach(() => {
    publisher = { publish: jest.fn().mockResolvedValue(undefined) };
  });

  it.each([
    [120, 'approved'],
    [1000, 'approved'],
    [1200, 'rejected'],
  ] as const)('publishes %s as %s', async (value, status) => {
    const useCase = new ValidateTransactionUseCase(publisher);
    const result = await useCase.execute({
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      value,
      createdAt: '2026-12-06T00:00:00.000Z',
    });

    expect(result).toEqual({
      transactionExternalId: '3c30ea61-da4a-4751-8ae5-bf470c469365',
      status,
      decidedAt: expect.any(String),
    });
    expect(publisher.publish).toHaveBeenCalledWith(result);
  });
});
