import type { Benefit, Policy, SubBenefit } from '../types';

/** Benefit/sub-benefit names match case-insensitively, ignoring outer spaces. */
export function normalizeKey(value: string): string {
  return value.trim().toLowerCase();
}

export function findBenefit(policy: Policy, benefitType: string): Benefit | null {
  return (
    (policy.benefits ?? []).find((b) => normalizeKey(b.type) === normalizeKey(benefitType)) ?? null
  );
}

export function findSubBenefit(benefit: Benefit, subName: string): SubBenefit | null {
  return (
    (benefit.sub_benefits ?? []).find((s) => normalizeKey(s.name) === normalizeKey(subName)) ?? null
  );
}

/** State-map key for visit counts and sub-benefit annual pools. */
export function subKey(benefitType: string, subName: string): string {
  return `${normalizeKey(benefitType)}|${normalizeKey(subName)}`;
}
