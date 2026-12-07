import { Prisma } from '../../generated/prisma/client.js';

/**
 * Prisma errors caused by the data or the query itself (value too long, foreign key, constraint,
 * null in a required column, record not found): the same message fails the same way every time.
 */
const DETERMINISTIC_PRISMA_CODES = new Set(['P2000', 'P2003', 'P2004', 'P2011', 'P2025']);

/**
 * True for errors that retrying can never fix: the data violates a database rule, the query is
 * invalid, or the code has a bug (TypeError, RangeError, SyntaxError). The message handlers do
 * not use fetch, whose network failures would also be TypeErrors.
 *
 * Anything else (database or Kafka unreachable, pool exhausted, timeouts, unknown errors) is
 * treated as transient, because sending a valid event to the DLQ by mistake would leave its
 * transaction pending.
 */
export function isDeterministicError(error: unknown): error is Error {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return DETERMINISTIC_PRISMA_CODES.has(error.code);
  }
  return (
    error instanceof Prisma.PrismaClientValidationError ||
    error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof SyntaxError
  );
}
