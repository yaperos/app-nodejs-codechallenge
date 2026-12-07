import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { toTransactionToEvaluate } from './transaction-created.handler.js';
import { parseTransactionCreatedEvent } from './transaction-created.parser.js';

const VALID_EVENT = {
  transactionExternalId: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  accountExternalIdDebit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  accountExternalIdCredit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transactionTypeId: 1,
  value: '1000.01',
  createdAt: '2026-12-06T12:00:00.000Z',
};

describe('parseTransactionCreatedEvent', () => {
  it('parses a valid event', () => {
    expect(parseTransactionCreatedEvent(JSON.stringify(VALID_EVENT))).toEqual(VALID_EVENT);
  });

  // Only the shape is checked: business rules on the amount belong to the originating system.
  it.each(['0', '0.00', '-5', '120.5'])('accepts the amount %s', (value) => {
    expect(parseTransactionCreatedEvent(JSON.stringify({ ...VALID_EVENT, value })).value).toBe(
      value,
    );
  });

  it.each([
    ['an empty message', null],
    ['malformed JSON', '{"value":'],
    ['an invalid id', JSON.stringify({ ...VALID_EVENT, transactionExternalId: 'abc' })],
    ['a numeric value', JSON.stringify({ ...VALID_EVENT, value: 1000.01 })],
    ['a value with 3 decimals', JSON.stringify({ ...VALID_EVENT, value: '1.135' })],
    ['a value that is not a number', JSON.stringify({ ...VALID_EVENT, value: 'abc' })],
    ['an infinite value', JSON.stringify({ ...VALID_EVENT, value: 'Infinity' })],
    ['a value in exponent notation', JSON.stringify({ ...VALID_EVENT, value: '1e3' })],
    ['a non-integer type', JSON.stringify({ ...VALID_EVENT, transactionTypeId: 1.5 })],
    ['a missing date', JSON.stringify({ ...VALID_EVENT, createdAt: undefined })],
  ])('rejects %s with InvalidEventError', (_case, raw) => {
    expect(() => parseTransactionCreatedEvent(raw)).toThrow(InvalidEventError);
  });

  it('maps the event to the domain with an exact decimal value', () => {
    const transaction = toTransactionToEvaluate(
      parseTransactionCreatedEvent(JSON.stringify(VALID_EVENT)),
    );

    expect(transaction.value.toFixed(2)).toBe('1000.01');
    expect(transaction.transactionExternalId).toBe(VALID_EVENT.transactionExternalId);
  });
});
