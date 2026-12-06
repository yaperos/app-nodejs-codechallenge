import { BadRequestException, Catch } from '@nestjs/common';
import type { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { DomainError } from '../../domain/domain.error.js';
import { IdempotencyKeyConflictError } from '../../domain/transaction.errors.js';

export const BAD_USER_INPUT = 'BAD_USER_INPUT';
export const IDEMPOTENCY_KEY_CONFLICT = 'IDEMPOTENCY_KEY_CONFLICT';

/**
 * Maps client errors to GraphQL error codes: input validation failures (BadRequestException
 * from the pipes) and business rule violations (DomainError) are `BAD_USER_INPUT`, except a
 * reused Idempotency-Key, which has its own code. Any other error is left untouched and
 * reported as an internal error.
 */
@Catch()
export class GraphqlExceptionFilter implements GqlExceptionFilter {
  catch(exception: unknown): unknown {
    if (exception instanceof BadRequestException) {
      const response = exception.getResponse();
      const details =
        typeof response === 'object' && 'message' in response ? response.message : response;
      return new GraphQLError('Invalid input', { extensions: { code: BAD_USER_INPUT, details } });
    }

    if (exception instanceof IdempotencyKeyConflictError) {
      return new GraphQLError(exception.message, {
        extensions: { code: IDEMPOTENCY_KEY_CONFLICT },
      });
    }

    if (exception instanceof DomainError) {
      return new GraphQLError(exception.message, { extensions: { code: BAD_USER_INPUT } });
    }

    return exception;
  }
}
