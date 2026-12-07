import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  DomainError,
  InvalidTransactionError,
  TransactionNotFoundError,
  TransactionTypeNotFoundError,
} from '../../domain/errors';
import type { ErrorResponse } from './dto/error.response';

const DOMAIN_ERROR_STATUS = new Map<abstract new (...args: never[]) => DomainError, HttpStatus>([
  [TransactionNotFoundError, HttpStatus.NOT_FOUND],
  // 400 and not 404 because the type comes in the body
  [TransactionTypeNotFoundError, HttpStatus.BAD_REQUEST],
  [InvalidTransactionError, HttpStatus.BAD_REQUEST],
]);

type Resolved = { status: number; message: string[] } | { status: number; body: object };

// request.path doesn't include the global prefix when the route doesn't exist.
function pathOf(request: Request): string {
  return request.originalUrl.split('?', 1)[0];
}

// Same error body for every HTTP error. Unexpected errors return a generic 500
// and the details are only logged.
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const resolved = this.resolve(exception, request);
    if ('body' in resolved) {
      response.status(resolved.status).json(resolved.body);
      return;
    }

    const body: ErrorResponse = {
      statusCode: resolved.status,
      error: STATUS_CODES[resolved.status] ?? 'Error',
      message: resolved.message,
      path: pathOf(request),
      timestamp: new Date().toISOString(),
    };
    response.status(resolved.status).json(body);
  }

  private resolve(exception: unknown, request: Request): Resolved {
    if (exception instanceof DomainError) {
      const status = [...DOMAIN_ERROR_STATUS].find(([type]) => exception instanceof type)?.[1];
      if (status !== undefined) {
        return { status, message: [exception.message] };
      }
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        return { status, message: [body] };
      }
      if (!('message' in body)) {
        return { status, body };
      }
      const { message } = body;
      return { status, message: Array.isArray(message) ? message.map(String) : [String(message)] };
    }

    this.logger.error(
      `${request.method} ${pathOf(request)} failed`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    return { status: HttpStatus.INTERNAL_SERVER_ERROR, message: ['Internal server error'] };
  }
}
