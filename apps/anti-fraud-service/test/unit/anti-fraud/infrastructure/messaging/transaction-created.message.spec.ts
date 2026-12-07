import { InvalidMessageError } from '@app/common';
import { toTransactionCreatedMessage } from '../../../../../src/anti-fraud/infrastructure/messaging/transaction-created.message';

const TRANSACTION_ID = '01a2494a-93e9-7837-a0be-977f7a750646';
const EVENT_ID = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';

const payload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
  eventId: EVENT_ID,
  occurredAt: '2026-12-06T15:00:00.000Z',
  transactionExternalId: TRANSACTION_ID,
  value: 120.5,
  ...overrides,
});

describe('toTransactionCreatedMessage', () => {
  it('reads the event id and the command of the check', () => {
    expect(toTransactionCreatedMessage(payload())).toEqual({
      eventId: EVENT_ID,
      command: { transactionExternalId: TRANSACTION_ID, value: 120.5 },
    });
  });

  it('ignores fields it does not use', () => {
    expect(() =>
      toTransactionCreatedMessage(payload({ occurredAt: undefined, extra: true })),
    ).not.toThrow();
  });

  it('refuses a payload that is not a JSON object', () => {
    expect(() => toTransactionCreatedMessage('{oops')).toThrow(
      new InvalidMessageError('payload must be a JSON object'),
    );
  });

  it.each(['transactionExternalId', 'eventId'])('refuses a missing or malformed %s', (field) => {
    expect(() => toTransactionCreatedMessage(payload({ [field]: 'abc' }))).toThrow(
      new InvalidMessageError(`${field} must be a UUID`),
    );
  });

  it.each([[undefined], ['120'], [0], [-5], [Number.NaN], [null]])(
    'refuses the value %p',
    (value) => {
      expect(() => toTransactionCreatedMessage(payload({ value }))).toThrow(
        new InvalidMessageError('value must be a positive number'),
      );
    },
  );
});
