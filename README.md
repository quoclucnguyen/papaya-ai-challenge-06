# AI Challenge 06 — Policy Benefits Calculator

A claims-adjudication engine: given a **policy JSON** and a list of **medical expenses**,
it returns the covered amount per expense with a human-readable explanation, plus a
summary of remaining balances per benefit.

Built with **React + Vite + TypeScript + Vitest + Zod**. See [PLAN.md](PLAN.md) for the
problem analysis and the test-first rationale.

## Quick start

```bash
npm install
npm test          # 24 tests: 20 unit + 4 integration over the 20-expense dataset
npm run dev       # http://localhost:5106
npm run build
```

## Architecture

```
src/
├── schemas/            zod schemas — single source of truth for types + validation
│   ├── policySchema.ts   extends challenge-05's schema: + deductible, effective_date required
│   ├── expenseSchema.ts  expense input (ISO date, amount ≥ 0)
│   └── resultSchema.ts   output shape; also validates expected-outputs.json itself
├── engine/             PURE TypeScript — no React imports, reusable anywhere
│   ├── calculator.ts     adjudicateExpenses(policyJson, expensesJson) → results + summary
│   ├── rules/            one small module per rule (matching, exclusion, waiting, limits, cost sharing)
│   ├── reasons.ts        human-readable explanation strings
│   └── __tests__/        unit tests (rule-by-rule) + integration test (20-expense dataset)
├── data/
│   ├── policy.json           sample policy (THB, effective 2024-01-01)
│   ├── expenses.json         20 expenses exercising every rule
│   └── expected-outputs.json hand-computed expected results for all 20
└── components/         React UI — just a consumer of the engine
```

The engine validates **both inputs with zod at its boundary** (it never trusts the
caller) and returns either `{ ok: true, results, summary }` or
`{ ok: false, errors }` with structured issues — it never throws on bad input.

## Adjudication rules (the convention)

The challenge doesn't prescribe an order of operations, so it is fixed here and
encoded in the tests:

```
1. Exclusion         diagnosis matches a policy exclusion        → DENIED
2. Benefit match     benefit_type not on the policy              → DENIED
3. Waiting period    date < effective_date + waiting_period_days → DENIED
4. Sub-benefit match named sub_benefit not under the benefit     → DENIED
5. Visit allowance   visits_per_year already used up             → DENIED
6. Exhausted pools   annual (or sub-benefit) limit at zero       → DENIED
7. Per-visit cap     eligible = min(amount, limit_per_visit | limit_per_event)
8. Deductible        member pays first, accumulated per year (deductible.applies_to scopes it)
9. Copay             percentage and/or fixed_amount on the post-deductible base
10. Annual pools     covered = min(rest, sub-benefit limit_per_year left, benefit annual limit left)
```

`covered == amount` → **COVERED** · `0 < covered < amount` → **PARTIALLY_COVERED** ·
`covered == 0` → **DENIED** (with the specific reason).

Other conventions, all pinned by unit tests:

- **Chronological processing**: expenses are sorted by `date`, tie-broken by
  `expense_id`, so earlier claims consume limits first and results are deterministic.
- **Limits are consumed by the covered amount** (the insurer's payout), and **denied
  claims consume nothing** — except member payments toward the deductible, which count
  even when nothing remains payable.
- **Waiting-period boundary**: an expense dated exactly on `effective_date + waiting days`
  IS covered.
- **Exclusion matching**: case-insensitive substring, both directions.
- **Single policy year**: the expense list is assumed to fall within one policy year;
  annual limits never reset mid-run.
- Sub-benefit keys the calculator can't apply to an expense (`limit_per_day`,
  `max_days`, ...) are ignored gracefully — the schema stays open, as in challenge-05.

## The 20-expense dataset

[data/expenses.json](src/data/expenses.json) against
[data/policy.json](src/data/policy.json) covers every required scenario:

| Scenario | Expenses |
|---|---|
| Fully covered | EXP-009 |
| Partially covered — copay (% and fixed) | EXP-001, 003, 011, 013, 014 |
| Partially covered — per-visit/event cap | EXP-002, 008, 010, 012, 016 |
| Partially covered — deductible | EXP-007 |
| Partially covered — sub-benefit annual limit | EXP-005 |
| Partially covered — remaining annual limit < expense | EXP-018, 020 |
| Denied — waiting period | EXP-004 (dental, 90d), EXP-017 (maternity, 280d) |
| Denied — exclusion | EXP-006 |
| Denied — visit limit exhausted | EXP-015 |
| Denied — annual limit exhausted | EXP-019 |

[data/expected-outputs.json](src/data/expected-outputs.json) holds the expected result
for each expense. The amounts were **computed by hand from the policy terms before the
engine was implemented**, so the integration test genuinely verifies the engine rather
than echoing it.

## Test results

```
Test Files  2 passed (2)
     Tests  24 passed (24)
```

- `calculator.test.ts` — 20 unit tests, rule by rule: normal coverage, percentage/fixed
  copay, copay exceeding the eligible amount, deductible ordering and accumulation,
  per-visit caps, visit exhaustion, sub-benefit annual limits, waiting-period boundary,
  exclusions, shared annual-limit consumption, exhaustion denial, chronological sorting,
  benefit/sub-benefit matching, boundary validation, summary totals.
- `integration.test.ts` — the 20-expense dataset deep-equals `expected-outputs.json`
  (itself schema-checked), plus hand-computed summary totals
  (submitted 904,300 / covered 581,700 / member 322,600 THB).

## Submission deliverables

> The challenge asks to **"Include the policy JSON, expense data, expected outputs, and
> test results"** — every artifact is in this repo:

| Required deliverable | File / proof |
|---|---|
| **Policy JSON** | [src/data/policy.json](src/data/policy.json) |
| **Expense data** | [src/data/expenses.json](src/data/expenses.json) (20 expenses) |
| **Expected outputs** | [src/data/expected-outputs.json](src/data/expected-outputs.json) (hand-computed for all 20) |
| **Test results** | `npm test` → **24 passed (24)** — see [Test results](#test-results) above |

## UI

The page loads the sample data, adjudicates live, and lets you paste any other
policy/expense JSON (zod errors are listed per field). Each expense row shows the
amounts, decision badge and explanation; the summary shows consumption bars and
remaining balances per benefit, sub-benefit visits, and deductible status.
