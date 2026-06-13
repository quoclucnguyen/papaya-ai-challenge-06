import { z } from 'zod';
import { parseIsoDate } from '../utils/dates';

/**
 * Zod schemas for the policy JSON — single source of truth for both runtime
 * validation and TypeScript types (via z.infer in src/engine/types.ts).
 *
 * Inherited from challenge-05's open-ended schema (dynamic member keys,
 * benefit types, sub-benefit limit keys, copay categories), with two
 * calculator-specific changes:
 *   1. `plan.effective_date` is REQUIRED — waiting periods are counted from it.
 *   2. `deductible` is new — an annual amount the member pays first, optionally
 *      scoped to specific benefit types via `applies_to`.
 */

const nonEmptyString = z.string().trim().min(1, 'Required non-empty string');
const nonNegativeNumber = z.number().finite().nonnegative('Must be zero or greater');

export const isoDateSchema = z
  .string()
  .refine((value) => parseIsoDate(value) !== null, 'Expected a valid ISO date (YYYY-MM-DD)');

export const policyholderSchema = z.object({
  name: nonEmptyString,
  type: nonEmptyString.optional(),
  industry: nonEmptyString.optional(),
  employee_count: nonNegativeNumber.optional(),
});

export const planInfoSchema = z.object({
  name: nonEmptyString.optional(),
  tier: nonEmptyString.optional(),
  // Required: the anchor date for every waiting-period calculation.
  effective_date: isoDateSchema,
  expiry_date: isoDateSchema.optional(),
  currency: z
    .string()
    .trim()
    .length(3, 'Currency should be a 3-letter ISO code, e.g. THB, SGD, VND')
    .transform((currency) => currency.toUpperCase())
    .optional(),
});

export const memberBreakdownSchema = z.record(z.string(), nonNegativeNumber);

export const subBenefitSchema = z
  .object({
    name: nonEmptyString,
  })
  .catchall(z.union([z.string(), nonNegativeNumber]));

export const benefitSchema = z.object({
  type: nonEmptyString,
  annual_limit: nonNegativeNumber.optional(),
  lifetime_limit: nonNegativeNumber.optional(),
  waiting_period_days: nonNegativeNumber.optional(),
  sub_benefits: z.array(subBenefitSchema).optional(),
});

/** Copay rule: open record — `percentage`, `fixed_amount`, `max_per_visit`, ... */
export const copayRuleSchema = z.record(z.string(), nonNegativeNumber);

export const deductibleSchema = z.object({
  annual: nonNegativeNumber,
  /** Benefit types the deductible applies to; omitted = every benefit. */
  applies_to: z.array(nonEmptyString).optional(),
});

export const networkInfoSchema = z.object({
  type: nonEmptyString.optional(),
  hospital_count: nonNegativeNumber.optional(),
  countries: z.array(nonEmptyString).optional(),
});

export const policySchema = z.object({
  policy_number: nonEmptyString,
  policyholder: policyholderSchema.optional(),
  plan: planInfoSchema,
  members: memberBreakdownSchema.optional(),
  benefits: z.array(benefitSchema).optional(),
  exclusions: z.array(nonEmptyString).optional(),
  copay: z.record(z.string(), copayRuleSchema).optional(),
  deductible: deductibleSchema.optional(),
  network: networkInfoSchema.optional(),
});

export type PolicyInput = z.input<typeof policySchema>;
export type PolicyOutput = z.output<typeof policySchema>;
