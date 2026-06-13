import type { z } from 'zod';
import type {
  benefitSchema,
  copayRuleSchema,
  deductibleSchema,
  policySchema,
  subBenefitSchema,
} from '../schemas/policySchema';
import type { expenseSchema } from '../schemas/expenseSchema';
import type { adjudicationResultSchema, decisionSchema } from '../schemas/resultSchema';

/** Types are inferred from the Zod schemas so validation and TS stay in sync. */

export type Policy = z.infer<typeof policySchema>;
export type Benefit = z.infer<typeof benefitSchema>;
export type SubBenefit = z.infer<typeof subBenefitSchema>;
export type CopayRule = z.infer<typeof copayRuleSchema>;
export type Deductible = z.infer<typeof deductibleSchema>;
export type Expense = z.infer<typeof expenseSchema>;

export type Decision = z.infer<typeof decisionSchema>;
export type AdjudicationResult = z.infer<typeof adjudicationResultSchema>;

export interface SubBenefitSummary {
  name: string;
  visits_used: number | null;
  visits_remaining: number | null;
  annual_limit: number | null;
  annual_consumed: number | null;
  annual_remaining: number | null;
}

export interface BenefitSummary {
  type: string;
  limit: number | null;
  limit_kind: 'annual' | 'lifetime' | null;
  consumed: number;
  remaining: number | null;
  /** First date claims are payable (effective_date + waiting period), if any wait. */
  covered_from: string | null;
  sub_benefits: SubBenefitSummary[];
}

export interface DeductibleSummary {
  annual: number;
  paid: number;
  remaining: number;
  applies_to: string[] | null;
}

export interface SummaryTotals {
  submitted: number;
  covered: number;
  member_pays: number;
  covered_count: number;
  partially_covered_count: number;
  denied_count: number;
}

export interface AdjudicationSummary {
  currency: string | null;
  benefits: BenefitSummary[];
  deductible: DeductibleSummary | null;
  totals: SummaryTotals;
}

export interface ValidationIssue {
  source: 'policy' | 'expenses';
  path: string;
  message: string;
}

export type AdjudicationOutcome =
  | { ok: true; results: AdjudicationResult[]; summary: AdjudicationSummary }
  | { ok: false; errors: ValidationIssue[] };

/** Mutable limit-consumption state carried across chronologically ordered claims. */
export interface EngineState {
  /** keyed by normalized benefit type — amount consumed from annual/lifetime pool */
  benefitConsumed: Map<string, number>;
  /** keyed by `type|sub` — amount consumed from a sub-benefit's limit_per_year */
  subYearConsumed: Map<string, number>;
  /** keyed by `type|sub` — paid visits counted against visits_per_year */
  visitsUsed: Map<string, number>;
  deductiblePaid: number;
}
