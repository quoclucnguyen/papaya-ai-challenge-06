import { describe, expect, it } from 'vitest';
import { adjudicateExpenses } from '../calculator';
import type { AdjudicationOutcome } from '../types';

/**
 * Executable spec for the adjudication pipeline, written before the
 * implementation. Pipeline order under test:
 *   exclusion → benefit match → waiting period → sub-benefit match →
 *   visit count → per-visit cap → deductible → copay →
 *   sub-benefit annual limit → benefit annual limit
 */

function makePolicy(overrides: Record<string, unknown> = {}): unknown {
  return {
    policy_number: 'POL-TEST',
    plan: { effective_date: '2024-01-01', currency: 'THB' },
    benefits: [
      {
        type: 'OUTPATIENT',
        annual_limit: 100000,
        sub_benefits: [{ name: 'Doctor Visit', limit_per_visit: 2000, visits_per_year: 30 }],
      },
    ],
    ...overrides,
  };
}

function makeExpense(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    expense_id: 'EXP-T01',
    date: '2024-03-15',
    benefit_type: 'OUTPATIENT',
    sub_benefit: 'Doctor Visit',
    amount: 1500,
    diagnosis: 'Acute bronchitis',
    provider: 'Test Hospital',
    ...overrides,
  };
}

function run(policy: unknown, expenses: unknown[]): Extract<AdjudicationOutcome, { ok: true }> {
  const outcome = adjudicateExpenses(policy, expenses);
  if (!outcome.ok) {
    throw new Error(`Expected ok outcome, got errors: ${JSON.stringify(outcome.errors)}`);
  }
  return outcome;
}

describe('normal coverage', () => {
  it('covers an expense fully when no copay, deductible or cap applies', () => {
    const { results } = run(makePolicy(), [makeExpense({ amount: 1500 })]);
    const r = results[0];
    expect(r.decision).toBe('COVERED');
    expect(r.covered_amount).toBe(1500);
    expect(r.copay_amount).toBe(0);
    expect(r.deductible_amount).toBe(0);
    expect(r.member_pays).toBe(0);
    expect(r.remaining_annual_limit).toBe(98500);
    expect(r.remaining_visit_limit).toBe(29);
    expect(r.reason).toMatch(/fully covered/i);
  });
});

describe('copay', () => {
  it('applies percentage copay (challenge sample: 2500 at 20% → 2000/500)', () => {
    const policy = makePolicy({
      benefits: [
        {
          type: 'OUTPATIENT',
          annual_limit: 100000,
          sub_benefits: [{ name: 'Doctor Visit', visits_per_year: 30 }],
        },
      ],
      copay: { outpatient: { percentage: 20 } },
    });
    const { results } = run(policy, [makeExpense({ amount: 2500 })]);
    const r = results[0];
    expect(r.decision).toBe('PARTIALLY_COVERED');
    expect(r.covered_amount).toBe(2000);
    expect(r.copay_amount).toBe(500);
    expect(r.member_pays).toBe(500);
    expect(r.remaining_annual_limit).toBe(98000);
    expect(r.remaining_visit_limit).toBe(29);
    expect(r.reason).toMatch(/20% copay/i);
  });

  it('applies fixed copay per visit', () => {
    const policy = makePolicy({ copay: { outpatient: { fixed_amount: 200 } } });
    const { results } = run(policy, [makeExpense({ amount: 1200 })]);
    const r = results[0];
    expect(r.decision).toBe('PARTIALLY_COVERED');
    expect(r.covered_amount).toBe(1000);
    expect(r.copay_amount).toBe(200);
    expect(r.member_pays).toBe(200);
  });

  it('denies when fixed copay consumes the whole eligible amount', () => {
    const policy = makePolicy({ copay: { outpatient: { fixed_amount: 200 } } });
    const { results } = run(policy, [makeExpense({ amount: 150 })]);
    const r = results[0];
    expect(r.decision).toBe('DENIED');
    expect(r.covered_amount).toBe(0);
    expect(r.copay_amount).toBe(0);
    expect(r.member_pays).toBe(150);
    expect(r.reason).toMatch(/copay/i);
  });
});

describe('deductible', () => {
  it('applies the deductible before copay', () => {
    const policy = makePolicy({
      deductible: { annual: 200 },
      copay: { outpatient: { percentage: 10 } },
      benefits: [{ type: 'OUTPATIENT', annual_limit: 100000 }],
    });
    const { results } = run(policy, [makeExpense({ sub_benefit: undefined, amount: 1000 })]);
    const r = results[0];
    // 1000 − 200 deductible = 800 → 10% copay 80 → covered 720
    expect(r.deductible_amount).toBe(200);
    expect(r.copay_amount).toBe(80);
    expect(r.covered_amount).toBe(720);
    expect(r.member_pays).toBe(280);
    expect(r.decision).toBe('PARTIALLY_COVERED');
  });

  it('accumulates across claims — the annual deductible is only paid once', () => {
    const policy = makePolicy({
      deductible: { annual: 1000, applies_to: ['INPATIENT'] },
      benefits: [{ type: 'INPATIENT', annual_limit: 100000 }],
    });
    const expenses = [
      makeExpense({
        expense_id: 'EXP-A',
        date: '2024-02-01',
        benefit_type: 'INPATIENT',
        sub_benefit: undefined,
        amount: 5000,
      }),
      makeExpense({
        expense_id: 'EXP-B',
        date: '2024-03-01',
        benefit_type: 'INPATIENT',
        sub_benefit: undefined,
        amount: 5000,
      }),
    ];
    const { results, summary } = run(policy, expenses);
    expect(results[0].deductible_amount).toBe(1000);
    expect(results[0].covered_amount).toBe(4000);
    expect(results[1].deductible_amount).toBe(0);
    expect(results[1].covered_amount).toBe(5000);
    expect(results[1].decision).toBe('COVERED');
    expect(summary.deductible).toEqual({
      annual: 1000,
      paid: 1000,
      remaining: 0,
      applies_to: ['INPATIENT'],
    });
  });

  it('does not touch benefit types outside applies_to', () => {
    const policy = makePolicy({ deductible: { annual: 1000, applies_to: ['INPATIENT'] } });
    const { results } = run(policy, [makeExpense({ amount: 1500 })]);
    expect(results[0].deductible_amount).toBe(0);
    expect(results[0].covered_amount).toBe(1500);
  });
});

describe('per-visit sub-limit', () => {
  it('caps the eligible amount at limit_per_visit', () => {
    const { results } = run(makePolicy(), [makeExpense({ amount: 2500 })]);
    const r = results[0];
    expect(r.decision).toBe('PARTIALLY_COVERED');
    expect(r.covered_amount).toBe(2000);
    expect(r.member_pays).toBe(500);
    expect(r.reason).toMatch(/per-visit limit/i);
  });

  it('denies once visits_per_year is exhausted, without consuming limits', () => {
    const policy = makePolicy({
      benefits: [
        {
          type: 'OUTPATIENT',
          annual_limit: 100000,
          sub_benefits: [{ name: 'Doctor Visit', limit_per_visit: 2000, visits_per_year: 2 }],
        },
      ],
    });
    const expenses = ['2024-02-01', '2024-02-08', '2024-02-15'].map((date, i) =>
      makeExpense({ expense_id: `EXP-${i + 1}`, date, amount: 1000 }),
    );
    const { results } = run(policy, expenses);
    expect(results[0].decision).toBe('COVERED');
    expect(results[1].decision).toBe('COVERED');
    expect(results[1].remaining_visit_limit).toBe(0);
    const denied = results[2];
    expect(denied.decision).toBe('DENIED');
    expect(denied.reason).toMatch(/visit limit/i);
    expect(denied.remaining_visit_limit).toBe(0);
    // Denied claim must not consume the annual pool.
    expect(denied.remaining_annual_limit).toBe(98000);
  });
});

describe('sub-benefit annual limit (limit_per_year)', () => {
  it('caps coverage at the sub-benefit annual pool across claims', () => {
    const policy = makePolicy({
      benefits: [
        {
          type: 'OUTPATIENT',
          annual_limit: 100000,
          sub_benefits: [{ name: 'Diagnostic Tests', limit_per_year: 15000 }],
        },
      ],
    });
    const expenses = [
      makeExpense({
        expense_id: 'EXP-A',
        date: '2024-02-01',
        sub_benefit: 'Diagnostic Tests',
        amount: 8000,
      }),
      makeExpense({
        expense_id: 'EXP-B',
        date: '2024-03-01',
        sub_benefit: 'Diagnostic Tests',
        amount: 10000,
      }),
    ];
    const { results } = run(policy, expenses);
    expect(results[0].covered_amount).toBe(8000);
    expect(results[1].covered_amount).toBe(7000);
    expect(results[1].decision).toBe('PARTIALLY_COVERED');
    expect(results[1].reason).toMatch(/diagnostic tests/i);
  });
});

describe('waiting period', () => {
  const policy = makePolicy({
    benefits: [
      {
        type: 'DENTAL',
        annual_limit: 15000,
        waiting_period_days: 90,
        sub_benefits: [{ name: 'Basic Dental', limit_per_visit: 5000 }],
      },
    ],
  });
  const dental = (date: string) =>
    makeExpense({
      date,
      benefit_type: 'DENTAL',
      sub_benefit: 'Basic Dental',
      amount: 3000,
      diagnosis: 'Tooth extraction',
    });

  it('denies expenses dated before the waiting period ends', () => {
    const { results } = run(policy, [dental('2024-03-30')]);
    const r = results[0];
    expect(r.decision).toBe('DENIED');
    expect(r.covered_amount).toBe(0);
    expect(r.member_pays).toBe(3000);
    expect(r.reason).toMatch(/waiting period/i);
    expect(r.reason).toContain('2024-03-31'); // covered-from date in the explanation
  });

  it('covers from the exact day the waiting period ends (boundary)', () => {
    // effective 2024-01-01 + 90 days = 2024-03-31 (2024 is a leap year)
    const { results } = run(policy, [dental('2024-03-31')]);
    expect(results[0].decision).toBe('COVERED');
  });
});

describe('exclusions', () => {
  it('denies when the diagnosis matches an exclusion (case-insensitive substring)', () => {
    const policy = makePolicy({ exclusions: ['Cosmetic surgery'] });
    const { results } = run(policy, [
      makeExpense({ diagnosis: 'cosmetic surgery consultation', amount: 1800 }),
    ]);
    const r = results[0];
    expect(r.decision).toBe('DENIED');
    expect(r.member_pays).toBe(1800);
    expect(r.reason).toMatch(/exclusion/i);
    // Denied claims leave limits untouched.
    expect(r.remaining_annual_limit).toBe(100000);
    expect(r.remaining_visit_limit).toBe(30);
  });
});

describe('annual limit consumption across claims', () => {
  const policy = makePolicy({ benefits: [{ type: 'INPATIENT', annual_limit: 10000 }] });
  const claim = (id: string, date: string, amount: number) =>
    makeExpense({
      expense_id: id,
      date,
      benefit_type: 'INPATIENT',
      sub_benefit: undefined,
      amount,
    });

  it('pays partially when the remaining annual limit is below the expense', () => {
    const { results } = run(policy, [
      claim('EXP-A', '2024-02-01', 6000),
      claim('EXP-B', '2024-03-01', 6000),
    ]);
    expect(results[0].decision).toBe('COVERED');
    expect(results[0].remaining_annual_limit).toBe(4000);
    expect(results[1].decision).toBe('PARTIALLY_COVERED');
    expect(results[1].covered_amount).toBe(4000);
    expect(results[1].member_pays).toBe(2000);
    expect(results[1].remaining_annual_limit).toBe(0);
    expect(results[1].reason).toMatch(/annual limit/i);
  });

  it('denies with "exhausted" once the pool hits zero', () => {
    const { results } = run(policy, [
      claim('EXP-A', '2024-02-01', 6000),
      claim('EXP-B', '2024-03-01', 6000),
      claim('EXP-C', '2024-04-01', 1000),
    ]);
    const denied = results[2];
    expect(denied.decision).toBe('DENIED');
    expect(denied.covered_amount).toBe(0);
    expect(denied.reason).toMatch(/exhausted/i);
    expect(denied.remaining_annual_limit).toBe(0);
  });

  it('processes chronologically regardless of input order', () => {
    const { results } = run(policy, [
      claim('EXP-LATER', '2024-03-01', 6000),
      claim('EXP-EARLIER', '2024-02-01', 6000),
    ]);
    // Results come back in date order; the earlier claim drains the pool first.
    expect(results[0].expense_id).toBe('EXP-EARLIER');
    expect(results[0].covered_amount).toBe(6000);
    expect(results[1].expense_id).toBe('EXP-LATER');
    expect(results[1].covered_amount).toBe(4000);
  });
});

describe('benefit matching', () => {
  it('denies benefit types absent from the policy', () => {
    const { results } = run(makePolicy(), [
      makeExpense({ benefit_type: 'VISION', sub_benefit: undefined }),
    ]);
    expect(results[0].decision).toBe('DENIED');
    expect(results[0].reason).toMatch(/not covered/i);
    expect(results[0].remaining_annual_limit).toBeNull();
  });

  it('denies sub-benefits absent from the matched benefit', () => {
    const { results } = run(makePolicy(), [makeExpense({ sub_benefit: 'Eye Exam' })]);
    expect(results[0].decision).toBe('DENIED');
    expect(results[0].reason).toMatch(/not covered/i);
  });
});

describe('input validation at the engine boundary', () => {
  it('rejects malformed policy and expenses with structured errors instead of throwing', () => {
    const outcome = adjudicateExpenses(
      { policy_number: 'X', plan: {} }, // missing effective_date
      [{ expense_id: 'E1', date: 'not-a-date', benefit_type: 'OUTPATIENT', amount: -5 }],
    );
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    const sources = outcome.errors.map((e) => e.source);
    expect(sources).toContain('policy');
    expect(sources).toContain('expenses');
    expect(outcome.errors.every((e) => typeof e.message === 'string' && e.message.length > 0)).toBe(
      true,
    );
  });
});

describe('summary', () => {
  it('reports per-benefit consumption, visits and totals after all claims', () => {
    const policy = makePolicy({ copay: { outpatient: { percentage: 20 } } });
    const { summary } = run(makePolicy() && policy, [
      makeExpense({ expense_id: 'EXP-A', date: '2024-02-01', amount: 1500 }),
      makeExpense({ expense_id: 'EXP-B', date: '2024-03-01', amount: 2500 }),
    ]);
    // EXP-A: capped no; 20% copay → covered 1200. EXP-B: cap 2000 → copay 400 → covered 1600.
    const op = summary.benefits.find((b) => b.type === 'OUTPATIENT');
    expect(op).toBeDefined();
    expect(op?.limit).toBe(100000);
    expect(op?.limit_kind).toBe('annual');
    expect(op?.consumed).toBe(2800);
    expect(op?.remaining).toBe(97200);
    expect(op?.sub_benefits[0]).toMatchObject({
      name: 'Doctor Visit',
      visits_used: 2,
      visits_remaining: 28,
    });
    expect(summary.totals).toEqual({
      submitted: 4000,
      covered: 2800,
      member_pays: 1200,
      covered_count: 0,
      partially_covered_count: 2,
      denied_count: 0,
    });
    expect(summary.currency).toBe('THB');
  });
});
