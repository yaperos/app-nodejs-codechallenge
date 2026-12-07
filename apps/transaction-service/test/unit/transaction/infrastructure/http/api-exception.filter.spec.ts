import {
  type ArgumentsHost,
  BadRequestException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  InvalidStatusTransitionError,
  InvalidTransactionError,
  TransactionNotFoundError,
  TransactionTypeNotFoundError,
} from '../../../../../src/transaction/domain/errors';
import { TransactionStatus } from '../../../../../src/transaction/domain/transaction-status';
import { ApiExceptionFilter } from '../../../../../src/transaction/infrastructure/http/api-exception.filter';

const ID = '01a2494a-93e9-7837-a0be-977f7a750646';

describe('ApiExceptionFilter', () => {
  let status: jest.Mock;
  let json: jest.Mock;
  let host: ArgumentsHost;
  let logError: jest.SpyInstance;

  const handle = (exception: unknown): void => new ApiExceptionFilter().catch(exception, host);

  beforeEach(() => {
    json = jest.fn();
    status = jest.fn().mockReturnValue({ json });
    const request = { method: 'POST', originalUrl: '/api/v1/transactions?debug=1' };
    host = {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ status }) }),
    } as unknown as ArgumentsHost;
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    jest.useFakeTimers({ now: new Date('2026-12-05T15:04:05.123Z') });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it.each([
    [new TransactionNotFoundError(ID), 404, 'Not Found'],
    [new TransactionTypeNotFoundError(3), 400, 'Bad Request'],
    [new InvalidTransactionError('value must be a number greater than 0'), 400, 'Bad Request'],
  ])('maps %p to %i', (error, code, reason) => {
    handle(error);

    expect(status).toHaveBeenCalledWith(code);
    expect(json).toHaveBeenCalledWith({
      statusCode: code,
      error: reason,
      message: [error.message],
      path: '/api/v1/transactions',
      timestamp: '2026-12-05T15:04:05.123Z',
    });
    expect(logError).not.toHaveBeenCalled();
  });

  it('keeps the list of validation messages', () => {
    handle(new BadRequestException(['value must be a positive number', 'x must be a UUID']));

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        message: ['value must be a positive number', 'x must be a UUID'],
      }),
    );
  });

  it('turns a single message into a list', () => {
    handle(new NotFoundException('Cannot GET /api/v1/nothing'));

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 404, message: ['Cannot GET /api/v1/nothing'] }),
    );
  });

  it('sends an HTTP exception without a message, such as the health report, as it is', () => {
    const report = { status: 'error', info: {}, error: { database: { status: 'down' } } };

    handle(new ServiceUnavailableException(report));

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(report);
  });

  it.each([
    ['an unexpected error', new Error('connection terminated')],
    [
      'a domain error no request can cause',
      new InvalidStatusTransitionError(ID, TransactionStatus.APPROVED, TransactionStatus.REJECTED),
    ],
    ['a thrown value that is not an Error', 'boom'],
  ])('answers 500 without details for %s, and logs it', (_, error) => {
    handle(error);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 500,
        error: 'Internal Server Error',
        message: ['Internal server error'],
      }),
    );
    expect(logError).toHaveBeenCalledWith('POST /api/v1/transactions failed', expect.any(String));
  });
});
