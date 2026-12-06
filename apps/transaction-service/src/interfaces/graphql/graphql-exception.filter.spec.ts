import { BadRequestException, NotFoundException } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import {
  IdempotencyKeyConflictError,
  TransactionTypeNotFoundError,
} from '../../domain/transaction.errors.js';
import {
  BAD_USER_INPUT,
  GraphqlExceptionFilter,
  IDEMPOTENCY_KEY_CONFLICT,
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

  it('leaves any other error untouched', () => {
    const unexpected = new Error('database is down');
    const notFound = new NotFoundException();

    expect(filter.catch(unexpected)).toBe(unexpected);
    expect(filter.catch(notFound)).toBe(notFound);
  });
});
