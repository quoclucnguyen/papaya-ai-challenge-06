/**
 * Date helpers for ISO `YYYY-MM-DD` strings. All math is done in UTC
 * milliseconds so waiting-period comparisons are timezone-independent.
 */

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Parses an ISO date string to UTC ms, or null when malformed/invalid. */
export function parseIsoDate(value: string): number | null {
  if (!ISO_DATE_RE.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const ms = Date.UTC(year, month - 1, day);
  const roundTrip = new Date(ms);
  const valid =
    roundTrip.getUTCFullYear() === year &&
    roundTrip.getUTCMonth() === month - 1 &&
    roundTrip.getUTCDate() === day;
  return valid ? ms : null;
}

export function addDays(utcMs: number, days: number): number {
  return utcMs + days * 24 * 60 * 60 * 1000;
}

export function formatIsoDate(utcMs: number): string {
  return new Date(utcMs).toISOString().slice(0, 10);
}
