const KAFKAJS_FRAME = /[\\/]kafkajs[\\/]/;

function warningType(warning: string | Error, args: unknown[]): string | undefined {
  if (warning instanceof Error) {
    return warning.name;
  }
  const [typeOrOptions] = args;
  if (typeof typeOrOptions === 'string') {
    return typeOrOptions;
  }
  if (typeof typeOrOptions === 'object' && typeOrOptions !== null && 'type' in typeOrOptions) {
    return String(typeOrOptions.type);
  }
  return undefined;
}

// kafkajs 2.2.4 calls setTimeout with a negative delay and Node prints a
// TimeoutNegativeWarning every time. Only the ones coming from kafkajs are hidden.
export function ignoreKafkajsNegativeTimeoutWarning(): void {
  const emitWarning = process.emitWarning.bind(process) as (...args: unknown[]) => void;

  process.emitWarning = (warning: string | Error, ...args: unknown[]): void => {
    if (
      warningType(warning, args) === 'TimeoutNegativeWarning' &&
      KAFKAJS_FRAME.test(new Error().stack ?? '')
    ) {
      return;
    }
    emitWarning(warning, ...args);
  };
}
