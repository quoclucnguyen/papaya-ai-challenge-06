import { formatIsoDate } from '../utils/dates';
import { formatMoney } from '../utils/money';

/**
 * Human-readable explanation strings. All money values are formatted with the
 * policy currency so the reason is self-contained.
 */

type Money = (value: number) => string;

export function moneyFormatter(currency: string | null): Money {
  return (value) => formatMoney(value, currency);
}

// ---- hard denials -----------------------------------------------------------

export function excludedReason(diagnosis: string, term: string): string {
  return `Denied: diagnosis "${diagnosis}" matches policy exclusion "${term}".`;
}

export function benefitNotCoveredReason(benefitType: string): string {
  return `Denied: benefit type "${benefitType}" is not covered by this policy.`;
}

export function subNotCoveredReason(subName: string, benefitType: string): string {
  return `Denied: sub-benefit "${subName}" is not covered under ${benefitType}.`;
}

export function waitingPeriodReason(
  benefitType: string,
  waitingDays: number,
  coveredFrom: number,
  expenseDate: string,
): string {
  return (
    `Denied: ${benefitType} has a ${waitingDays}-day waiting period — ` +
    `covered from ${formatIsoDate(coveredFrom)} (expense dated ${expenseDate}).`
  );
}

export function visitLimitReason(subName: string, used: number, max: number): string {
  return `Denied: visit limit reached for ${subName} (${used} of ${max} visits used this year).`;
}

export function annualExhaustedReason(benefitType: string, money: Money): string {
  return `Denied: the annual limit for ${benefitType} is exhausted (${money(0)} remaining).`;
}

export function subYearExhaustedReason(subName: string, money: Money): string {
  return `Denied: the annual limit for ${subName} is exhausted (${money(0)} remaining).`;
}

export function deductibleConsumedAllReason(taken: number, money: Money): string {
  return (
    `Denied: the full eligible amount (${money(taken)}) was applied to the annual deductible — ` +
    `nothing payable remains.`
  );
}

export function copayConsumedAllReason(copay: number, eligible: number, money: Money): string {
  return (
    `Denied: the copay (${money(copay)}) meets or exceeds the eligible amount ` +
    `(${money(eligible)}) — nothing payable remains.`
  );
}

// ---- reduction notes (partial coverage) -------------------------------------

export function perVisitCapNote(
  cap: { amount: number; kind: 'visit' | 'event' },
  submitted: number,
  money: Money,
): string {
  return `Per-${cap.kind} limit of ${money(cap.amount)} applied (submitted ${money(submitted)}).`;
}

export function deductibleNote(taken: number, money: Money): string {
  return `Annual deductible applied: ${money(taken)}.`;
}

export function copayNote(
  amount: number,
  percentage: number,
  fixed: number,
  money: Money,
): string {
  if (percentage > 0 && fixed > 0) {
    return `Copay applied: ${money(amount)} (${percentage}% + ${money(fixed)} fixed).`;
  }
  if (percentage > 0) return `${percentage}% copay applied: ${money(amount)}.`;
  return `Fixed copay of ${money(amount)} applied.`;
}

export function subYearCapNote(subName: string, remaining: number, money: Money): string {
  return `Annual limit for ${subName} applied — only ${money(remaining)} remained.`;
}

export function annualCapNote(benefitType: string, remaining: number, money: Money): string {
  return `Remaining annual limit applied — only ${money(remaining)} left for ${benefitType}.`;
}

// ---- final assembly ----------------------------------------------------------

export function fullyCoveredReason(benefitType: string, subName: string | null): string {
  const target = subName ? `${benefitType} › ${subName}` : benefitType;
  return `Fully covered under ${target}.`;
}

export function partialReason(
  notes: string[],
  covered: number,
  memberPays: number,
  money: Money,
): string {
  return [...notes, `Covered: ${money(covered)}. Member pays: ${money(memberPays)}.`].join(' ');
}
