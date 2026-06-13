import { describe, expect, it } from 'vitest';
import { adjudicateExpenses } from '../calculator';
import { adjudicationResultListSchema } from '../../schemas/resultSchema';
import policy from '../../data/policy.json';
import expenses from '../../data/expenses.json';
import expectedOutputs from '../../data/expected-outputs.json';

/**
 * End-to-end check over the 20-expense dataset. The numbers in
 * expected-outputs.json were computed by hand from the policy terms before the
 * engine was implemented — this test is what keeps the engine honest.
 */

function run() {
  const outcome = adjudicateExpenses(policy, expenses);
  if (!outcome.ok) {
    throw new Error(`Dataset failed validation: ${JSON.stringify(outcome.errors)}`);
  }
  return outcome;
}

describe('20-expense dataset', () => {
  it('the expected-outputs fixture itself matches the result schema', () => {
    expect(() => adjudicationResultListSchema.parse(expectedOutputs)).not.toThrow();
  });

  it('adjudicates all 20 expenses exactly as expected', () => {
    const { results } = run();
    expect(results).toHaveLength(20);
    expect(results).toEqual(expectedOutputs);
  });

  it('produces the hand-computed summary totals', () => {
    const { summary } = run();
    expect(summary.totals).toEqual({
      submitted: 904300,
      covered: 581700,
      member_pays: 322600,
      covered_count: 1,
      partially_covered_count: 14,
      denied_count: 5,
    });
  });

  it('reports remaining balances per benefit after all claims', () => {
    const { summary } = run();
    const byType = Object.fromEntries(summary.benefits.map((b) => [b.type, b]));

    expect(byType.OUTPATIENT).toMatchObject({ consumed: 17800, remaining: 82200 });
    expect(
      byType.OUTPATIENT.sub_benefits.find((s) => s.name === 'Diagnostic Tests'),
    ).toMatchObject({ annual_consumed: 15000, annual_remaining: 0 });
    expect(byType.INPATIENT).toMatchObject({ consumed: 500000, remaining: 0 });
    expect(byType.DENTAL).toMatchObject({ consumed: 9000, remaining: 6000, covered_from: '2024-03-31' });
    expect(byType.PHYSIOTHERAPY).toMatchObject({ consumed: 4900, remaining: 5100 });
    expect(
      byType.PHYSIOTHERAPY.sub_benefits.find((s) => s.name === 'Physical Therapy'),
    ).toMatchObject({ visits_used: 4, visits_remaining: 0 });
    expect(byType.MATERNITY).toMatchObject({
      consumed: 50000,
      remaining: 0,
      covered_from: '2024-10-07',
    });

    expect(summary.deductible).toEqual({
      annual: 1000,
      paid: 1000,
      remaining: 0,
      applies_to: ['INPATIENT'],
    });
  });
});
