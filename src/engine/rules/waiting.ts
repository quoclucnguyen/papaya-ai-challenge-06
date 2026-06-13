import { addDays, parseIsoDate } from '../../utils/dates';
import type { Benefit, Policy } from '../types';

/**
 * First date (UTC ms) the benefit becomes payable: effective_date plus the
 * waiting period. Null when the benefit has no waiting period.
 * Boundary rule: an expense dated exactly on the covered-from date IS covered.
 */
export function coveredFromMs(policy: Policy, benefit: Benefit): number | null {
  const days = benefit.waiting_period_days;
  if (days == null || days <= 0) return null;
  const effective = parseIsoDate(policy.plan.effective_date);
  if (effective == null) return null; // schema guarantees validity; defensive only
  return addDays(effective, days);
}
