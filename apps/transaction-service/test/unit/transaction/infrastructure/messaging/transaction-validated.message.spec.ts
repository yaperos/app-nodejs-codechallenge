import { InvalidMessageError } from '@app/common';
import { toUpdateTransactionStatusCommand } from '../../../../../src/transaction/infrastructure/messaging/transaction-validated.message';

const TRANSACTION_ID = '01a2494a-93e9-7837-a0be-977f7a750646';
const EVENT_ID = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';

const payload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  eventId: EVENT_ID,
  occurredAt: '2026-12-05T15:00:02.000Z',
  transactionExternalId: TRANSACTION_ID,
  status: 'approved',
  ...overrides,
});

describe('toUpdateTransactionStatusCommand', () => {
  it('maps a valid payload to the command', () => {
    expect(toUpdateTransactionStatusCommand(payload())).toEqual({
      transactionExternalId: TRANSACTION_ID,
      eventId: EVENT_ID,
      status: 'approved',
    });
  });

  it('keeps the rejection reason', () => {
    const command = toUpdateTransactionStatusCommand(
      payload({ status: 'rejected', reason: 'value exceeds limit of 1000' }),
    );

    expect(command.reason).toBe('value exceeds limit of 1000');
  });

  it('treats a null reason as absent', () => {
    expect(toUpdateTransactionStatusCommand(payload({ reason: null }))).not.toHaveProperty(
      'reason',
    );
  });

  it('ignores fields it does not use, so the producer can add new ones', () => {
    expect(() =>
      toUpdateTransactionStatusCommand(payload({ occurredAt: undefined, extra: 1 })),
    ).not.toThrow();
  });

  it('leaves the status values to the use case', () => {
    expect(toUpdateTransactionStatusCommand(payload({ status: 'pending' })).status).toBe('pending');
  });

  it.each([
    ['a string (JSON that did not parse)', '{oops'],
    ['null', null],
    ['an array', [payload()]],
  ])('refuses a payload that is %s', (_, value) => {
    expect(() => toUpdateTransactionStatusCommand(value)).toThrow(
      new InvalidMessageError('payload must be a JSON object'),
    );
  });

  it.each([
    ['transactionExternalId', undefined],
    ['transactionExternalId', 'not-a-uuid'],
    ['eventId', undefined],
    ['eventId', 42],
  ])('refuses %s = %p, which Postgres would reject on every redelivery', (field, value) => {
    expect(() => toUpdateTransactionStatusCommand(payload({ [field]: value }))).toThrow(
      new InvalidMessageError(`${field} must be a UUID`),
    );
  });

  it('refuses a status that is not a string', () => {
    expect(() => toUpdateTransactionStatusCommand(payload({ status: 1 }))).toThrow(
      new InvalidMessageError('status must be a string'),
    );
  });

  it('refuses a reason that is not a string', () => {
    expect(() => toUpdateTransactionStatusCommand(payload({ reason: { text: 'x' } }))).toThrow(
      new InvalidMessageError('reason must be a string'),
    );
  });

  it('accepts a reason up to the column length and refuses a longer one', () => {
    expect(() =>
      toUpdateTransactionStatusCommand(payload({ reason: 'x'.repeat(255) })),
    ).not.toThrow();
    expect(() => toUpdateTransactionStatusCommand(payload({ reason: 'x'.repeat(256) }))).toThrow(
      new InvalidMessageError('reason must not exceed 255 characters'),
    );
  });
});
