import type { Benefit, SubBenefit } from '../types';

/**
 * Limit-key conventions on the open sub-benefit schema. Keys the calculator
 * does not understand (limit_per_day, max_days, ...) are ignored gracefully —
 * the expense model has no day count to apply them to.
 */

function numberField(sub: SubBenefit, key: string): number | null {
  const value = sub[key];
  return typeof value === 'number' ? value : null;
}

export interface PerClaimCap {
  amount: number;
  kind: 'visit' | 'event';
}

/** Cap on a single claim: limit_per_visit, falling back to limit_per_event. */
export function perVisitCap(sub: SubBenefit): PerClaimCap | null {
  const perVisit = numberField(sub, 'limit_per_visit');
  if (perVisit != null) return { amount: perVisit, kind: 'visit' };
  const perEvent = numberField(sub, 'limit_per_event');
  if (perEvent != null) return { amount: perEvent, kind: 'event' };
  return null;
}

export function visitsPerYear(sub: SubBenefit): number | null {
  return numberField(sub, 'visits_per_year');
}

/** Annual pool scoped to one sub-benefit (limit_per_year). */
export function subYearLimit(sub: SubBenefit): number | null {
  return numberField(sub, 'limit_per_year');
}

/** The benefit-level pool every covered amount is drawn from. */
export function benefitPool(
  benefit: Benefit,
): { amount: number; kind: 'annual' | 'lifetime' } | null {
  if (typeof benefit.annual_limit === 'number') {
    return { amount: benefit.annual_limit, kind: 'annual' };
  }
  if (typeof benefit.lifetime_limit === 'number') {
    return { amount: benefit.lifetime_limit, kind: 'lifetime' };
  }
  return null;
}
