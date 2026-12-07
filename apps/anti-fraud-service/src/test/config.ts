import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/environment.js';

/** Minimal ConfigService for building adapters outside the Nest container. */
export function fakeConfig(
  values: Partial<EnvironmentVariables>,
): ConfigService<EnvironmentVariables, true> {
  return {
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}
