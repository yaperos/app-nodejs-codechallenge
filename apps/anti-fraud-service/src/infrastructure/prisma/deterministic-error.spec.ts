import { Prisma } from '../../generated/prisma/client.js';
import { isDeterministicError } from './deterministic-error.js';

function knownRequestError(code: string): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('failed', { code, clientVersion: 'test' });
}

describe('isDeterministicError', () => {
  it.each(['P2000', 'P2003', 'P2004', 'P2011', 'P2025'])(
    'is true for the data error %s',
    (code) => {
      expect(isDeterministicError(knownRequestError(code))).toBe(true);
    },
  );

  it('is true for an invalid query and for programming errors', () => {
    const invalidQuery = new Prisma.PrismaClientValidationError('invalid', {
      clientVersion: 'test',
    });

    expect(isDeterministicError(invalidQuery)).toBe(true);
    expect(isDeterministicError(new TypeError('x is undefined'))).toBe(true);
    expect(isDeterministicError(new RangeError('invalid date'))).toBe(true);
    expect(isDeterministicError(new SyntaxError('bad JSON'))).toBe(true);
  });

  it.each([
    ['an unreachable database', knownRequestError('P1001')],
    ['an exhausted connection pool', knownRequestError('P2024')],
    ['a unique violation (handled by the use cases)', knownRequestError('P2002')],
    ['any other error', new Error('broker not available')],
    ['a value that is not an error', 'oops'],
  ])('is false for %s', (_case, error) => {
    expect(isDeterministicError(error)).toBe(false);
  });
});
