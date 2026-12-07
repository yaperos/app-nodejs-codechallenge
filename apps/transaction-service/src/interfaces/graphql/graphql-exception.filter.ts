import { BadRequestException, Catch, HttpException, Logger } from '@nestjs/common';
import type { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { DomainError } from '../../domain/domain.error.js';
import { IdempotencyKeyConflictError } from '../../domain/transaction.errors.js';
import { errorMessage } from '../../shared/error-message.js';

export const BAD_USER_INPUT = 'BAD_USER_INPUT';
export const IDEMPOTENCY_KEY_CONFLICT = 'IDEMPOTENCY_KEY_CONFLICT';
export const INTERNAL_SERVER_ERROR = 'INTERNAL_SERVER_ERROR';

/**
 * Maps client errors to GraphQL error codes: input validation failures (BadRequestException
 * from the pipes) and business rule violations (DomainError) are `BAD_USER_INPUT`, except a
 * reused Idempotency-Key, which has its own code. GraphQL errors and other 4xx HTTP errors are
 * already meant for the client and pass through. Anything else is unexpected: it is logged in
 * full and the client only gets a generic internal error, so internals (SQL, driver messages,
 * hosts) never leak.
 */
@Catch()
export class GraphqlExceptionFilter implements GqlExceptionFilter {
  private readonly logger = new Logger(GraphqlExceptionFilter.name);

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

    if (
      exception instanceof GraphQLError ||
      (exception instanceof HttpException && exception.getStatus() < 500)
    ) {
      return exception;
    }

    this.logger.error({
      message: 'Unexpected error while resolving a GraphQL operation',
      error: errorMessage(exception),
      stack: exception instanceof Error ? exception.stack : undefined,
    });
    return new GraphQLError('Internal server error', {
      extensions: { code: INTERNAL_SERVER_ERROR },
    });
  }
}
