import type { HealthIndicatorResult } from '@nestjs/terminus';

export type ComponentHealth = HealthIndicatorResult[string];

/**
 * Runs a health indicator for information only: its status is reported in the details but never
 * changes the response code (terminus would answer 503 for any indicator that is down).
 */
export async function informational(
  key: string,
  check: () => Promise<HealthIndicatorResult>,
): Promise<ComponentHealth> {
  try {
    const result = await check();
    return result[key] ?? { status: 'down' };
  } catch {
    return { status: 'down' };
  }
}
