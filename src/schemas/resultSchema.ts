import { z } from 'zod';
import { isoDateSchema } from './policySchema';

/**
 * Shape of one adjudication result. Also used by the integration test to
 * verify that data/expected-outputs.json itself is well-formed.
 */

export const decisionSchema = z.enum(['COVERED', 'PARTIALLY_COVERED', 'DENIED']);

const money = z.number().finite().nonnegative();

export const adjudicationResultSchema = z.object({
  expense_id: z.string().min(1),
  date: isoDateSchema,
  benefit_type: z.string().min(1),
  sub_benefit: z.string().min(1).nullable(),
  submitted_amount: money,
  covered_amount: money,
  copay_amount: money,
  deductible_amount: money,
  member_pays: money,
  decision: decisionSchema,
  reason: z.string().min(1),
  /** null when the matched benefit has no annual/lifetime pool (or no match). */
  remaining_annual_limit: money.nullable(),
  /** null when the matched sub-benefit has no visits_per_year (or no match). */
  remaining_visit_limit: z.number().finite().nonnegative().nullable(),
});

export const adjudicationResultListSchema = z.array(adjudicationResultSchema);
