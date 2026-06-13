/** Rounds to 2 decimals — applied once at result boundaries, not mid-pipeline. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** "2,000 THB" / "2,000" when the policy has no currency. */
export function formatMoney(value: number, currency?: string | null): string {
  const formatted = round2(value).toLocaleString('en-US');
  return currency ? `${formatted} ${currency}` : formatted;
}
