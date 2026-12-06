import { jest } from '@jest/globals';
import { TOPICS, type TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import type { TransactionCatalog } from '../domain/ports/transaction-catalog.js';
import type { TransactionRepository } from '../domain/ports/transaction.repository.js';
import { TransactionTypeNotFoundError } from '../domain/transaction.errors.js';
import {
  CreateTransactionUseCase,
  type CreateTransactionCommand,
} from './create-transaction.use-case.js';
import type { OutboxPublisher } from './outbox-publisher.js';

const OUTBOX_EVENT_ID = 7n;
const STATUS_NAMES: Record<number, string> = { 1: 'pending', 2: 'approved', 3: 'rejected' };

const COMMAND: CreateTransactionCommand = {
  account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transaction_type_id: 1,
  value: new Decimal('120'),
};

function setup() {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(() =>
      Promise.resolve(OUTBOX_EVENT_ID),
    ),
    findView: jest.fn<TransactionRepository['findView']>(),
    updateStatusIfPending: jest.fn<TransactionRepository['updateStatusIfPending']>(),
  };
  const catalog: TransactionCatalog = {
    findTypeName: (id) => (id === 1 ? 'Transferencia' : undefined),
    statusName: (id) => STATUS_NAMES[id] ?? 'unknown',
  };
  const outboxPublisher = {
    tryPublishNow: jest.fn<OutboxPublisher['tryPublishNow']>(() => Promise.resolve()),
  };
  const useCase = new CreateTransactionUseCase(
    repository,
    catalog,
    outboxPublisher as unknown as OutboxPublisher,
  );
  return { repository, outboxPublisher, useCase };
}

describe('CreateTransactionUseCase', () => {
  it('returns the new transaction as pending with the catalog names', async () => {
    const { useCase } = setup();

    const view = await useCase.execute(COMMAND);

    expect(view).toEqual({
      transaction_external_id: expect.any(String) as string,
      transaction_type_name: 'Transferencia',
      transaction_status_name: 'pending',
      value: '120.00',
      created_at: expect.any(String) as string,
    });
  });

  it('stores the transaction together with its transaction.created event', async () => {
    const { repository, useCase } = setup();

    const view = await useCase.execute(COMMAND);

    const [transaction, event] = repository.saveWithOutboxEvent.mock.calls[0];
    expect(transaction.transaction_external_id).toBe(view.transaction_external_id);
    expect(event.topic).toBe(TOPICS.TRANSACTION_CREATED);
    expect(event.key).toBe(view.transaction_external_id);
    expect(event.payload).toEqual<TransactionCreatedEvent>({
      transaction_external_id: view.transaction_external_id,
      account_external_id_debit: COMMAND.account_external_id_debit,
      account_external_id_credit: COMMAND.account_external_id_credit,
      transaction_type_id: 1,
      value: '120.00',
      created_at: view.created_at,
    });
  });

  it('publishes the stored outbox event right after saving it', async () => {
    const { outboxPublisher, useCase } = setup();

    const view = await useCase.execute(COMMAND);

    expect(outboxPublisher.tryPublishNow).toHaveBeenCalledWith(
      expect.objectContaining({ id: OUTBOX_EVENT_ID, key: view.transaction_external_id }),
    );
  });

  it('rejects an unknown transaction type without storing anything', async () => {
    const { repository, outboxPublisher, useCase } = setup();

    await expect(useCase.execute({ ...COMMAND, transaction_type_id: 99 })).rejects.toThrow(
      TransactionTypeNotFoundError,
    );
    expect(repository.saveWithOutboxEvent).not.toHaveBeenCalled();
    expect(outboxPublisher.tryPublishNow).not.toHaveBeenCalled();
  });
});
