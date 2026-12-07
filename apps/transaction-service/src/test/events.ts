import type { TransactionCreatedEvent } from '@yape-transactions/event-contracts';

/** A valid `transaction.created` payload for tests; override only what the test is about. */
export function createdEventPayload(
  overrides: Partial<TransactionCreatedEvent> = {},
): TransactionCreatedEvent {
  return {
    transactionExternalId: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
    accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
    accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
    transactionTypeId: 1,
    value: '120.00',
    createdAt: '2026-12-06T12:00:00.000Z',
    ...overrides,
  };
}
