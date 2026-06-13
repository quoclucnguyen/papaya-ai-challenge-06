import { normalizeKey } from './matching';
import type { CopayRule, EngineState, Policy } from '../types';

/**
 * Deductible: the member pays the first `annual` amount of eligible expenses
 * each policy year, before copay. `applies_to` scopes it to benefit types;
 * omitted means it applies to every benefit.
 * Returns how much of `base` goes to the deductible (0 when met or N/A).
 */
export function deductibleTake(
  policy: Policy,
  benefitType: string,
  state: EngineState,
  base: number,
): number {
  const deductible = policy.deductible;
  if (!deductible || deductible.annual <= 0) return 0;
  if (deductible.applies_to) {
    const applies = deductible.applies_to.some(
      (type) => normalizeKey(type) === normalizeKey(benefitType),
    );
    if (!applies) return 0;
  }
  const remaining = Math.max(deductible.annual - state.deductiblePaid, 0);
  return Math.min(remaining, base);
}

export function copayRuleFor(policy: Policy, benefitType: string): CopayRule | null {
  const rules = policy.copay;
  if (!rules) return null;
  const wanted = normalizeKey(benefitType);
  for (const [key, rule] of Object.entries(rules)) {
    if (normalizeKey(key) === wanted) return rule ?? null;
  }
  return null;
}

export interface CopayResult {
  amount: number;
  percentage: number;
  fixed: number;
}

/**
 * Copay on the post-deductible eligible base: percentage of base plus a fixed
 * amount per visit, optionally capped by max_per_visit, never above base.
 */
export function computeCopay(rule: CopayRule | null, base: number): CopayResult {
  const percentage = rule?.percentage ?? 0;
  const fixed = rule?.fixed_amount ?? 0;
  let amount = (base * percentage) / 100 + fixed;
  const cap = rule?.max_per_visit;
  if (typeof cap === 'number') amount = Math.min(amount, cap);
  amount = Math.min(amount, base);
  return { amount, percentage, fixed };
}
