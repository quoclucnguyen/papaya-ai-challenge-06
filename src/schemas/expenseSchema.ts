import { z } from 'zod';
import { isoDateSchema } from './policySchema';

const nonEmptyString = z.string().trim().min(1, 'Required non-empty string');

export const expenseSchema = z.object({
  expense_id: nonEmptyString,
  date: isoDateSchema,
  benefit_type: nonEmptyString,
  sub_benefit: nonEmptyString.optional(),
  amount: z.number().finite().nonnegative('Amount must be zero or greater'),
  /** Optional: exclusion matching is skipped when absent. */
  diagnosis: nonEmptyString.optional(),
  provider: nonEmptyString.optional(),
});

export const expenseListSchema = z.array(expenseSchema).min(1, 'At least one expense is required');
