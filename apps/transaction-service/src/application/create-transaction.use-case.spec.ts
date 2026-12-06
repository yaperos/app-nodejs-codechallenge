import { jest } from '@jest/globals';
import { TOPICS, type TransactionCreatedEvent } from '@yape-transactions/event-contracts';
import { Decimal } from 'decimal.js';
import type { TransactionCatalog } from '../domain/ports/transaction-catalog.js';
import {
  IdempotencyKeyTakenError,
  type IdempotentTransactionRef,
  type TransactionRepository,
} from '../domain/ports/transaction.repository.js';
import {
  IdempotencyKeyConflictError,
  TransactionTypeNotFoundError,
} from '../domain/transaction.errors.js';
import type { TransactionView } from '../domain/transaction-view.js';
import {
  CreateTransactionUseCase,
  type CreateTransactionCommand,
} from './create-transaction.use-case.js';
import type { OutboxPublisher } from './outbox-publisher.js';
import { requestHash } from './request-hash.js';

const OUTBOX_EVENT_ID = 7n;
const STATUS_NAMES: Record<number, string> = { 1: 'pending', 2: 'approved', 3: 'rejected' };
const IDEMPOTENCY_KEY = 'client-retry-123';

const COMMAND: CreateTransactionCommand = {
  account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transaction_type_id: 1,
  value: new Decimal('120'),
};

const EXISTING_VIEW: TransactionView = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  transaction_type_name: 'Transferencia',
  transaction_status_name: 'approved',
  value: '120.00',
  created_at: '2026-12-06T12:00:00.000Z',
};

function existingRef(request_hash = requestHash(COMMAND)): IdempotentTransactionRef {
  return { transaction_external_id: EXISTING_VIEW.transaction_external_id, request_hash };
}

function setup() {
  const repository = {
    saveWithOutboxEvent: jest.fn<TransactionRepository['saveWithOutboxEvent']>(() =>
      Promise.resolve(OUTBOX_EVENT_ID),
    ),
    findView: jest.fn<TransactionRepository['findView']>(() => Promise.resolve(EXISTING_VIEW)),
    findByIdempotencyKey: jest.fn<TransactionRepository['findByIdempotencyKey']>(() =>
      Promise.resolve(null),
    ),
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

    const [transaction, event, idempotency] = repository.saveWithOutboxEvent.mock.calls[0];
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
    expect(idempotency).toBeUndefined();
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

  describe('with an Idempotency-Key', () => {
    it('stores a new key together with the request hash', async () => {
      const { repository, useCase } = setup();

      await useCase.execute(COMMAND, IDEMPOTENCY_KEY);

      expect(repository.saveWithOutboxEvent).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { key: IDEMPOTENCY_KEY, request_hash: requestHash(COMMAND) },
      );
    });

    it('returns the existing transaction for a retry, without creating or publishing', async () => {
      const { repository, outboxPublisher, useCase } = setup();
      repository.findByIdempotencyKey.mockResolvedValueOnce(existingRef());

      await expect(useCase.execute(COMMAND, IDEMPOTENCY_KEY)).resolves.toEqual(EXISTING_VIEW);

      expect(repository.findView).toHaveBeenCalledWith(EXISTING_VIEW.transaction_external_id);
      expect(repository.saveWithOutboxEvent).not.toHaveBeenCalled();
      expect(outboxPublisher.tryPublishNow).not.toHaveBeenCalled();
    });

    it('rejects a key reused with a different request', async () => {
      const { repository, useCase } = setup();
      repository.findByIdempotencyKey.mockResolvedValueOnce(existingRef('another-request-hash'));

      await expect(useCase.execute(COMMAND, IDEMPOTENCY_KEY)).rejects.toThrow(
        IdempotencyKeyConflictError,
      );
      expect(repository.saveWithOutboxEvent).not.toHaveBeenCalled();
    });

    it('answers like a retry when a concurrent request stored the same key first', async () => {
      const { repository, outboxPublisher, useCase } = setup();
      repository.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingRef());
      repository.saveWithOutboxEvent.mockRejectedValueOnce(
        new IdempotencyKeyTakenError(IDEMPOTENCY_KEY),
      );

      await expect(useCase.execute(COMMAND, IDEMPOTENCY_KEY)).resolves.toEqual(EXISTING_VIEW);
      expect(outboxPublisher.tryPublishNow).not.toHaveBeenCalled();
    });

    it('rejects the loser of a race whose request differs from the winner', async () => {
      const { repository, useCase } = setup();
      repository.findByIdempotencyKey
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existingRef('another-request-hash'));
      repository.saveWithOutboxEvent.mockRejectedValueOnce(
        new IdempotencyKeyTakenError(IDEMPOTENCY_KEY),
      );

      await expect(useCase.execute(COMMAND, IDEMPOTENCY_KEY)).rejects.toThrow(
        IdempotencyKeyConflictError,
      );
    });
  });
});
