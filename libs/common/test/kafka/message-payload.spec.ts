import { InvalidMessageError, requireObject, requireUuid } from '../../src/kafka/message-payload';

const ID = '01a2494a-93e9-7837-a0be-977f7a750646';

describe('requireObject', () => {
  it('returns a JSON object as is', () => {
    const payload = { transactionExternalId: ID };

    expect(requireObject(payload)).toBe(payload);
  });

  it.each([['{oops'], [null], [42], [[{ transactionExternalId: ID }]]])(
    'refuses %p, which is not a JSON object',
    (payload) => {
      expect(() => requireObject(payload)).toThrow(
        new InvalidMessageError('payload must be a JSON object'),
      );
    },
  );
});

describe('requireUuid', () => {
  it('returns the field when it is a UUID, whatever its case', () => {
    expect(requireUuid({ id: ID.toUpperCase() }, 'id')).toBe(ID.toUpperCase());
  });

  it.each([[undefined], ['not-a-uuid'], [42], [`${ID}0`]])('refuses %p', (value) => {
    expect(() => requireUuid({ id: value }, 'id')).toThrow(
      new InvalidMessageError('id must be a UUID'),
    );
  });

  it('marks the error as one a retry cannot fix', () => {
    expect(() => requireUuid({}, 'id')).toThrow(InvalidMessageError);
  });
});
