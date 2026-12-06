import { jest } from '@jest/globals';
import { BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import {
  IdempotencyKeyConflictError,
  TransactionTypeNotFoundError,
} from '../../domain/transaction.errors.js';
import {
  BAD_USER_INPUT,
  GraphqlExceptionFilter,
  IDEMPOTENCY_KEY_CONFLICT,
  INTERNAL_SERVER_ERROR,
} from './graphql-exception.filter.js';

describe('GraphqlExceptionFilter', () => {
  const filter = new GraphqlExceptionFilter();

  it('maps validation errors to BAD_USER_INPUT with their details', () => {
    const result = filter.catch(
      new BadRequestException(['accountExternalIdDebit must be a UUID']),
    ) as GraphQLError;

    expect(result).toBeInstanceOf(GraphQLError);
    expect(result.extensions).toEqual({
      code: BAD_USER_INPUT,
      details: ['accountExternalIdDebit must be a UUID'],
    });
  });

  it('maps domain errors to BAD_USER_INPUT with their message', () => {
    const result = filter.catch(new TransactionTypeNotFoundError(99)) as GraphQLError;

    expect(result.message).toBe('Transaction type 99 does not exist');
    expect(result.extensions).toEqual({ code: BAD_USER_INPUT });
  });

  it('maps a reused Idempotency-Key to its own code', () => {
    const result = filter.catch(new IdempotencyKeyConflictError()) as GraphQLError;

    expect(result.extensions).toEqual({ code: IDEMPOTENCY_KEY_CONFLICT });
  });

  it('lets GraphQL errors and other client HTTP errors through', () => {
    const graphqlError = new GraphQLError('Cannot query field "x"');
    const notFound = new NotFoundException();

    expect(filter.catch(graphqlError)).toBe(graphqlError);
    expect(filter.catch(notFound)).toBe(notFound);
  });

  describe('an unexpected error', () => {
    afterEach(() => jest.restoreAllMocks());

    it('reaches the client as a generic internal error, without its message', () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const internal = new Error('Invalid `prisma.transaction.findUnique()` invocation: timeout');

      const result = filter.catch(internal) as GraphQLError;

      expect(result).toBeInstanceOf(GraphQLError);
      expect(result.message).toBe('Internal server error');
      expect(result.extensions).toEqual({ code: INTERNAL_SERVER_ERROR });
    });

    it('is logged in full', () => {
      const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const internal = new Error('connection refused');

      filter.catch(internal);

      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({ error: 'connection refused', stack: internal.stack }),
      );
    });
  });
});
