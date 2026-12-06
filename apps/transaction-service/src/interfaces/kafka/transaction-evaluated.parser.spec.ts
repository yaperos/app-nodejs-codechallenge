import { InvalidEventError } from '../../shared/invalid-event.error.js';
import { parseTransactionEvaluatedEvent } from './transaction-evaluated.parser.js';

const VALID_EVENT = {
  transaction_external_id: '01938f7e-8f2a-7c3b-9d4e-5f6a7b8c9d0e',
  decision: 'rejected',
  rules_version: '1.0.0',
  decided_at: '2026-12-06T12:00:00.000Z',
};

describe('parseTransactionEvaluatedEvent', () => {
  it('parses a valid event', () => {
    expect(parseTransactionEvaluatedEvent(JSON.stringify(VALID_EVENT))).toEqual(VALID_EVENT);
  });

  it.each([
    ['an empty message', null],
    ['malformed JSON', '{"decision":'],
    ['a JSON array', '[]'],
    ['an unknown decision', JSON.stringify({ ...VALID_EVENT, decision: 'pending' })],
    ['an invalid id', JSON.stringify({ ...VALID_EVENT, transaction_external_id: 'abc' })],
    ['a missing field', JSON.stringify({ ...VALID_EVENT, rules_version: undefined })],
    ['an invalid date', JSON.stringify({ ...VALID_EVENT, decided_at: 'yesterday' })],
  ])('rejects %s with InvalidEventError', (_case, raw) => {
    expect(() => parseTransactionEvaluatedEvent(raw)).toThrow(InvalidEventError);
  });
});
