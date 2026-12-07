import { runInThisContext } from 'node:vm';
import { ignoreKafkajsNegativeTimeoutWarning } from '../../src/kafka/kafkajs-warnings';

type Emit = (warning: string | Error, type?: string) => void;

const CALLER_SOURCE = '(function (emit, type) { emit("-5 is a negative number.", type); })';

// Calls emit with a stack that points to the given file.
function callFrom(filename: string, emit: Emit, type: string): void {
  const caller = runInThisContext(CALLER_SOURCE, { filename }) as (emit: Emit, t: string) => void;
  caller(emit, type);
}

const KAFKAJS_FILE = '/app/node_modules/kafkajs/src/network/requestQueue/index.js';
const APP_FILE = '/app/dist/apps/transaction-service/src/main.js';

describe('ignoreKafkajsNegativeTimeoutWarning', () => {
  const originalEmitWarning = process.emitWarning;
  let emitted: jest.Mock;

  beforeEach(() => {
    emitted = jest.fn();
    process.emitWarning = emitted;
    ignoreKafkajsNegativeTimeoutWarning();
  });

  afterEach(() => {
    process.emitWarning = originalEmitWarning;
  });

  const emit: Emit = (warning, type) => process.emitWarning(warning, type);

  it('drops the negative timeout warning raised from kafkajs', () => {
    callFrom(KAFKAJS_FILE, emit, 'TimeoutNegativeWarning');

    expect(emitted).not.toHaveBeenCalled();
  });

  it('keeps the same warning when it comes from any other code', () => {
    callFrom(APP_FILE, emit, 'TimeoutNegativeWarning');

    expect(emitted).toHaveBeenCalledWith('-5 is a negative number.', 'TimeoutNegativeWarning');
  });

  it('keeps other warnings raised from kafkajs', () => {
    callFrom(KAFKAJS_FILE, emit, 'DeprecationWarning');

    expect(emitted).toHaveBeenCalledWith('-5 is a negative number.', 'DeprecationWarning');
  });

  it('recognizes the type given in an options object or by an Error', () => {
    const fromOptions: Emit = (warning, type) =>
      process.emitWarning(warning, { type } as NodeJS.EmitWarningOptions);
    const fromError: Emit = (warning, type) =>
      process.emitWarning(Object.assign(new Error(String(warning)), { name: type }));

    callFrom(KAFKAJS_FILE, fromOptions, 'TimeoutNegativeWarning');
    callFrom(KAFKAJS_FILE, fromError, 'TimeoutNegativeWarning');

    expect(emitted).not.toHaveBeenCalled();
  });
});
