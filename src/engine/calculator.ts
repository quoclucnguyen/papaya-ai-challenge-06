import type { ZodError } from 'zod';
import { policySchema } from '../schemas/policySchema';
import { expenseListSchema } from '../schemas/expenseSchema';
import { parseIsoDate } from '../utils/dates';
import { round2 } from '../utils/money';
import { formatIsoDate } from '../utils/dates';
import { matchExclusion } from './rules/exclusion';
import { coveredFromMs } from './rules/waiting';
import { findBenefit, findSubBenefit, normalizeKey, subKey } from './rules/matching';
import { benefitPool, perVisitCap, subYearLimit, visitsPerYear } from './rules/limits';
import { computeCopay, copayRuleFor, deductibleTake } from './rules/costSharing';
import {
  annualCapNote,
  annualExhaustedReason,
  benefitNotCoveredReason,
  copayConsumedAllReason,
  copayNote,
  deductibleConsumedAllReason,
  deductibleNote,
  excludedReason,
  fullyCoveredReason,
  moneyFormatter,
  partialReason,
  perVisitCapNote,
  subNotCoveredReason,
  subYearCapNote,
  subYearExhaustedReason,
  visitLimitReason,
  waitingPeriodReason,
} from './reasons';
import type {
  AdjudicationOutcome,
  AdjudicationResult,
  AdjudicationSummary,
  Benefit,
  BenefitSummary,
  EngineState,
  Expense,
  Policy,
  SubBenefit,
  ValidationIssue,
} from './types';

/**
 * Pure, reusable adjudication engine.
 *
 * adjudicateExpenses(policyJson, expensesJson):
 *   - validates both inputs with zod (never trusts the caller),
 *   - sorts expenses chronologically (date, then expense_id for stable ties),
 *   - folds limit-consumption state across claims,
 *   - returns per-expense decisions with explanations plus a final summary.
 *
 * Pipeline per expense (see README for the full convention):
 *   exclusion → benefit match → waiting period → sub-benefit match →
 *   visit count → per-visit cap → deductible → copay →
 *   sub-benefit annual limit → benefit annual limit
 */
export function adjudicateExpenses(
  policyInput: unknown,
  expensesInput: unknown,
): AdjudicationOutcome {
  const policyParse = policySchema.safeParse(policyInput);
  const expensesParse = expenseListSchema.safeParse(expensesInput);
  if (!policyParse.success || !expensesParse.success) {
    const errors: ValidationIssue[] = [
      ...(policyParse.success ? [] : toIssues('policy', policyParse.error)),
      ...(expensesParse.success ? [] : toIssues('expenses', expensesParse.error)),
    ];
    return { ok: false, errors };
  }

  const policy = policyParse.data;
  const expenses = [...expensesParse.data].sort(
    (a, b) =>
      (parseIsoDate(a.date) ?? 0) - (parseIsoDate(b.date) ?? 0) ||
      a.expense_id.localeCompare(b.expense_id),
  );

  const state: EngineState = {
    benefitConsumed: new Map(),
    subYearConsumed: new Map(),
    visitsUsed: new Map(),
    deductiblePaid: 0,
  };

  const results = expenses.map((expense) => adjudicateOne(policy, expense, state));
  return { ok: true, results, summary: buildSummary(policy, state, results) };
}

function toIssues(source: ValidationIssue['source'], error: ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    source,
    path: issue.path.length > 0 ? issue.path.map(String).join('.') : source,
    message: issue.message,
  }));
}

// ---- per-expense adjudication -------------------------------------------------

interface ClaimContext {
  policy: Policy;
  expense: Expense;
  state: EngineState;
  benefit: Benefit | null;
  sub: SubBenefit | null;
}

function adjudicateOne(policy: Policy, expense: Expense, state: EngineState): AdjudicationResult {
  const money = moneyFormatter(policy.plan.currency ?? null);
  const benefit = findBenefit(policy, expense.benefit_type);
  const sub =
    benefit && expense.sub_benefit ? findSubBenefit(benefit, expense.sub_benefit) : null;
  const ctx: ClaimContext = { policy, expense, state, benefit, sub };

  // 1. Exclusions are policy-wide and beat everything else.
  const excludedTerm = matchExclusion(policy, expense.diagnosis);
  if (excludedTerm) {
    return deny(ctx, excludedReason(expense.diagnosis ?? '', excludedTerm));
  }

  // 2. The benefit type must exist on the policy.
  if (!benefit) {
    return deny(ctx, benefitNotCoveredReason(expense.benefit_type));
  }

  // 3. Waiting period, counted from the plan's effective date.
  const coveredFrom = coveredFromMs(policy, benefit);
  const expenseMs = parseIsoDate(expense.date) ?? 0;
  if (coveredFrom != null && expenseMs < coveredFrom) {
    return deny(
      ctx,
      waitingPeriodReason(benefit.type, benefit.waiting_period_days ?? 0, coveredFrom, expense.date),
    );
  }

  // 4. A named sub-benefit must exist under the matched benefit.
  if (expense.sub_benefit && !sub) {
    return deny(ctx, subNotCoveredReason(expense.sub_benefit, benefit.type));
  }

  // 5. Visit allowance (visits_per_year on the sub-benefit).
  const visitKey = sub ? subKey(benefit.type, sub.name) : null;
  const visitAllowance = sub ? visitsPerYear(sub) : null;
  if (sub && visitKey && visitAllowance != null) {
    const used = state.visitsUsed.get(visitKey) ?? 0;
    if (used >= visitAllowance) {
      return deny(ctx, visitLimitReason(sub.name, used, visitAllowance));
    }
  }

  // 6. Pools already drained get an explicit "exhausted" denial.
  const pool = benefitPool(benefit);
  const benefitKey = normalizeKey(benefit.type);
  const poolRemaining =
    pool != null ? Math.max(pool.amount - (state.benefitConsumed.get(benefitKey) ?? 0), 0) : null;
  if (poolRemaining != null && poolRemaining <= 0) {
    return deny(ctx, annualExhaustedReason(benefit.type, money));
  }
  const subPool = sub ? subYearLimit(sub) : null;
  const subPoolRemaining =
    sub && visitKey && subPool != null
      ? Math.max(subPool - (state.subYearConsumed.get(visitKey) ?? 0), 0)
      : null;
  if (sub && subPoolRemaining != null && subPoolRemaining <= 0) {
    return deny(ctx, subYearExhaustedReason(sub.name, money));
  }

  // 7. Per-visit cap on the eligible base.
  const notes: string[] = [];
  let base = expense.amount;
  const cap = sub ? perVisitCap(sub) : null;
  if (cap != null && base > cap.amount) {
    base = cap.amount;
    notes.push(perVisitCapNote(cap, expense.amount, money));
  }

  // 8. Deductible — member pays first, accumulating across the year.
  const deductible = deductibleTake(policy, benefit.type, state, base);
  if (deductible > 0) {
    state.deductiblePaid += deductible; // member payments count even if nothing remains
    base -= deductible;
    notes.push(deductibleNote(deductible, money));
    if (base <= 0) {
      return deny(ctx, deductibleConsumedAllReason(deductible, money), { deductible });
    }
  }

  // 9. Copay on the post-deductible base.
  const copay = computeCopay(copayRuleFor(policy, benefit.type), base);
  if (copay.amount > 0) {
    if (copay.amount >= base) {
      return deny(ctx, copayConsumedAllReason(copay.amount, base, money), { deductible });
    }
    notes.push(copayNote(copay.amount, copay.percentage, copay.fixed, money));
    base -= copay.amount;
  }

  // 10. Annual pools cap what is actually paid out (consumed by covered amount).
  let covered = base;
  if (sub && subPoolRemaining != null && covered > subPoolRemaining) {
    covered = subPoolRemaining;
    notes.push(subYearCapNote(sub.name, subPoolRemaining, money));
  }
  if (poolRemaining != null && covered > poolRemaining) {
    covered = poolRemaining;
    notes.push(annualCapNote(benefit.type, poolRemaining, money));
  }
  covered = round2(covered);

  // Consume limits — only paid claims use up pools and visit counts.
  state.benefitConsumed.set(benefitKey, (state.benefitConsumed.get(benefitKey) ?? 0) + covered);
  if (sub && visitKey) {
    if (subPool != null) {
      state.subYearConsumed.set(visitKey, (state.subYearConsumed.get(visitKey) ?? 0) + covered);
    }
    if (visitAllowance != null) {
      state.visitsUsed.set(visitKey, (state.visitsUsed.get(visitKey) ?? 0) + 1);
    }
  }

  const memberPays = round2(expense.amount - covered);
  const fullyCovered = covered >= round2(expense.amount);
  return {
    ...resultBase(ctx),
    covered_amount: covered,
    copay_amount: round2(copay.amount),
    deductible_amount: round2(deductible),
    member_pays: memberPays,
    decision: fullyCovered ? 'COVERED' : 'PARTIALLY_COVERED',
    reason: fullyCovered
      ? fullyCoveredReason(benefit.type, sub?.name ?? null)
      : partialReason(notes, covered, memberPays, money),
    ...remainders(ctx),
  };
}

/** Shared denial shape: nothing covered, limits untouched (except deductible). */
function deny(
  ctx: ClaimContext,
  reason: string,
  extra: { deductible?: number } = {},
): AdjudicationResult {
  return {
    ...resultBase(ctx),
    covered_amount: 0,
    copay_amount: 0,
    deductible_amount: round2(extra.deductible ?? 0),
    member_pays: round2(ctx.expense.amount),
    decision: 'DENIED',
    reason,
    ...remainders(ctx),
  };
}

function resultBase(ctx: ClaimContext) {
  const { expense } = ctx;
  return {
    expense_id: expense.expense_id,
    date: expense.date,
    benefit_type: expense.benefit_type,
    sub_benefit: expense.sub_benefit ?? null,
    submitted_amount: round2(expense.amount),
  };
}

/** Remaining limits as of the current state (call after consumption). */
function remainders(ctx: ClaimContext): {
  remaining_annual_limit: number | null;
  remaining_visit_limit: number | null;
} {
  const { benefit, sub, state } = ctx;
  let remainingAnnual: number | null = null;
  if (benefit) {
    const pool = benefitPool(benefit);
    if (pool != null) {
      const consumed = state.benefitConsumed.get(normalizeKey(benefit.type)) ?? 0;
      remainingAnnual = round2(Math.max(pool.amount - consumed, 0));
    }
  }
  let remainingVisits: number | null = null;
  if (benefit && sub) {
    const allowance = visitsPerYear(sub);
    if (allowance != null) {
      const used = state.visitsUsed.get(subKey(benefit.type, sub.name)) ?? 0;
      remainingVisits = Math.max(allowance - used, 0);
    }
  }
  return { remaining_annual_limit: remainingAnnual, remaining_visit_limit: remainingVisits };
}

// ---- summary -------------------------------------------------------------------

function buildSummary(
  policy: Policy,
  state: EngineState,
  results: AdjudicationResult[],
): AdjudicationSummary {
  const effective = parseIsoDate(policy.plan.effective_date);

  const benefits: BenefitSummary[] = (policy.benefits ?? []).map((benefit) => {
    const pool = benefitPool(benefit);
    const consumed = round2(state.benefitConsumed.get(normalizeKey(benefit.type)) ?? 0);
    const coveredFrom =
      effective != null && benefit.waiting_period_days != null && benefit.waiting_period_days > 0
        ? formatIsoDate(effective + benefit.waiting_period_days * 24 * 60 * 60 * 1000)
        : null;
    return {
      type: benefit.type,
      limit: pool?.amount ?? null,
      limit_kind: pool?.kind ?? null,
      consumed,
      remaining: pool != null ? round2(Math.max(pool.amount - consumed, 0)) : null,
      covered_from: coveredFrom,
      sub_benefits: (benefit.sub_benefits ?? []).map((sub) => {
        const key = subKey(benefit.type, sub.name);
        const allowance = visitsPerYear(sub);
        const used = state.visitsUsed.get(key) ?? 0;
        const yearLimit = subYearLimit(sub);
        const yearConsumed = round2(state.subYearConsumed.get(key) ?? 0);
        return {
          name: sub.name,
          visits_used: allowance != null ? used : null,
          visits_remaining: allowance != null ? Math.max(allowance - used, 0) : null,
          annual_limit: yearLimit,
          annual_consumed: yearLimit != null ? yearConsumed : null,
          annual_remaining: yearLimit != null ? round2(Math.max(yearLimit - yearConsumed, 0)) : null,
        };
      }),
    };
  });

  const deductible = policy.deductible
    ? {
        annual: policy.deductible.annual,
        paid: round2(state.deductiblePaid),
        remaining: round2(Math.max(policy.deductible.annual - state.deductiblePaid, 0)),
        applies_to: policy.deductible.applies_to ?? null,
      }
    : null;

  const totals = results.reduce(
    (acc, r) => {
      acc.submitted = round2(acc.submitted + r.submitted_amount);
      acc.covered = round2(acc.covered + r.covered_amount);
      acc.member_pays = round2(acc.member_pays + r.member_pays);
      if (r.decision === 'COVERED') acc.covered_count += 1;
      else if (r.decision === 'PARTIALLY_COVERED') acc.partially_covered_count += 1;
      else acc.denied_count += 1;
      return acc;
    },
    {
      submitted: 0,
      covered: 0,
      member_pays: 0,
      covered_count: 0,
      partially_covered_count: 0,
      denied_count: 0,
    },
  );

  return { currency: policy.plan.currency ?? null, benefits, deductible, totals };
}
