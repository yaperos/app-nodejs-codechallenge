export interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

export function check(name: string, ok: boolean, detail: string): Check {
  return { name, ok, detail };
}

export function printChecks(checks: readonly Check[]): void {
  for (const item of checks) {
    console.log(`  ${item.ok ? '✅' : '❌'} ${item.name} — ${item.detail}`);
  }
}
