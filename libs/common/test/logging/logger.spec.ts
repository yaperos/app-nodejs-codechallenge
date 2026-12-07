import { ConsoleLogger } from '@nestjs/common';
import { buildLogger, logLevelsFrom } from '../../src/logging/logger';

describe('logLevelsFrom', () => {
  it.each([
    ['verbose', ['verbose', 'debug', 'log', 'warn', 'error', 'fatal']],
    ['log', ['log', 'warn', 'error', 'fatal']],
    ['fatal', ['fatal']],
  ] as const)('from %s writes %p', (minimum, expected) => {
    expect(logLevelsFrom(minimum)).toEqual(expected);
  });
});

describe('buildLogger', () => {
  let stdout: jest.SpyInstance;

  beforeEach(() => {
    stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const written = (): string => stdout.mock.calls.map(([chunk]) => String(chunk)).join('');

  it('writes one JSON object per line in production', () => {
    const logger = buildLogger('some-service', { NODE_ENV: 'production', LOG_LEVEL: 'log' });

    logger.log('Listening on port 3000', 'Bootstrap');

    expect(JSON.parse(written().trim())).toMatchObject({
      level: 'log',
      context: 'Bootstrap',
      message: 'Listening on port 3000',
    });
  });

  it('writes readable text outside production', () => {
    const logger = buildLogger('some-service', { NODE_ENV: 'development', LOG_LEVEL: 'log' });

    logger.log('Listening on port 3000', 'Bootstrap');

    expect(written()).toContain('[some-service]');
    expect(written()).toContain('[Bootstrap] Listening on port 3000');
  });

  it('skips the levels below LOG_LEVEL', () => {
    const logger = buildLogger('some-service', { NODE_ENV: 'production', LOG_LEVEL: 'warn' });

    logger.log('ignored');
    logger.debug('ignored');

    expect(stdout).not.toHaveBeenCalled();
    expect(logger).toBeInstanceOf(ConsoleLogger);
  });
});
