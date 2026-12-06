import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { toTransactionToEvaluate } from './transaction-created.handler.js';
import { parseTransactionCreatedEvent } from './transaction-created.parser.js';

const VALID_EVENT = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  account_external_id_debit: '0b5f4a1e-5d0c-4c7a-9d3e-1f2a3b4c5d6e',
  account_external_id_credit: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  transaction_type_id: 1,
  value: '1000.01',
  created_at: '2026-12-06T12:00:00.000Z',
};

describe('parseTransactionCreatedEvent', () => {
  it('parses a valid event', () => {
    expect(parseTransactionCreatedEvent(JSON.stringify(VALID_EVENT))).toEqual(VALID_EVENT);
  });

  it.each([
    ['an empty message', null],
    ['malformed JSON', '{"value":'],
    ['an invalid id', JSON.stringify({ ...VALID_EVENT, transaction_external_id: 'abc' })],
    ['a numeric value', JSON.stringify({ ...VALID_EVENT, value: 1000.01 })],
    ['a value with 3 decimals', JSON.stringify({ ...VALID_EVENT, value: '1.135' })],
    ['a negative value', JSON.stringify({ ...VALID_EVENT, value: '-5' })],
    ['a non-integer type', JSON.stringify({ ...VALID_EVENT, transaction_type_id: 1.5 })],
    ['a missing date', JSON.stringify({ ...VALID_EVENT, created_at: undefined })],
  ])('rejects %s with InvalidEventError', (_case, raw) => {
    expect(() => parseTransactionCreatedEvent(raw)).toThrow(InvalidEventError);
  });

  it('maps the event to the domain with an exact decimal value', () => {
    const transaction = toTransactionToEvaluate(
      parseTransactionCreatedEvent(JSON.stringify(VALID_EVENT)),
    );

    expect(transaction.value.toFixed(2)).toBe('1000.01');
    expect(transaction.transaction_external_id).toBe(VALID_EVENT.transaction_external_id);
  });
});
