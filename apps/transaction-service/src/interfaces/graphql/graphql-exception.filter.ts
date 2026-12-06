import { BadRequestException, Catch } from '@nestjs/common';
import type { GqlExceptionFilter } from '@nestjs/graphql';
import { GraphQLError } from 'graphql';
import { DomainError } from '../../domain/domain.error.js';

export const BAD_USER_INPUT = 'BAD_USER_INPUT';

/**
 * Maps client errors to the GraphQL `BAD_USER_INPUT` code: input validation failures
 * (BadRequestException from the pipes) and business rule violations (DomainError).
 * Any other error is left untouched and reported as an internal error.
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

    if (exception instanceof DomainError) {
      return new GraphQLError(exception.message, { extensions: { code: BAD_USER_INPUT } });
    }

    return exception;
  }
}
