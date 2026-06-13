import type { Policy } from '../types';

/**
 * Case-insensitive substring match between the diagnosis and each exclusion
 * term, in both directions ("Cosmetic surgery consultation" hits the
 * "Cosmetic surgery" exclusion). Returns the matched term, or null.
 * Skipped entirely when the expense carries no diagnosis.
 */
export function matchExclusion(policy: Policy, diagnosis: string | undefined): string | null {
  if (!diagnosis) return null;
  const normalized = diagnosis.trim().toLowerCase();
  for (const term of policy.exclusions ?? []) {
    const exclusion = term.trim().toLowerCase();
    if (normalized.includes(exclusion) || exclusion.includes(normalized)) return term;
  }
  return null;
}
