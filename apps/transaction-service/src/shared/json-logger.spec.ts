import { jest } from '@jest/globals';
import { JsonLogger, toLogRecord } from './json-logger.js';

describe('toLogRecord', () => {
  it('lifts the fields of a structured message to the top level', () => {
    const record = toLogRecord(
      {
        level: 'log',
        pid: 1,
        timestamp: Date.UTC(2026, 11, 6, 12),
        message: { message: 'Transaction evaluated', transactionExternalId: 'id-1' },
        context: 'EvaluateTransactionUseCase',
      },
      'some-service',
    );

    expect(record).toEqual({
      level: 'info',
      timestamp: '2026-12-06T12:00:00.000Z',
      service: 'some-service',
      context: 'EvaluateTransactionUseCase',
      message: 'Transaction evaluated',
      transactionExternalId: 'id-1',
    });
  });

  it('keeps a plain text message and the other levels as they are', () => {
    expect(toLogRecord({ level: 'warn', timestamp: 0, message: 'careful' }, 'svc')).toMatchObject({
      level: 'warn',
      message: 'careful',
    });
  });
});

describe('JsonLogger', () => {
  afterEach(() => jest.restoreAllMocks());

  function written(log: (logger: JsonLogger) => void, level: 'info' | 'warn' = 'info'): string[] {
    const lines: string[] = [];
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    jest.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      lines.push(String(chunk));
      return true;
    });
    log(new JsonLogger('some-service', level));
    return lines;
  }

  it('writes one flat JSON record per line', () => {
    const [line] = written((logger) => logger.log({ message: 'Created', id: 7 }, 'Context'));

    expect(JSON.parse(line ?? '')).toMatchObject({
      level: 'info',
      service: 'some-service',
      context: 'Context',
      message: 'Created',
      id: 7,
    });
  });

  it('drops the records below the configured level', () => {
    const lines = written((logger) => {
      logger.log('routine');
      logger.warn('unusual');
    }, 'warn');

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? '')).toMatchObject({ level: 'warn', message: 'unusual' });
  });
});
