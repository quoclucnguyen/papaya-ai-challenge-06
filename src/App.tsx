import { useMemo, useState } from 'react';
import { adjudicateExpenses } from './engine/calculator';
import type { AdjudicationOutcome, ValidationIssue } from './engine/types';
import { InputsPanel } from './components/InputsPanel';
import { ResultsTable } from './components/ResultsTable';
import { SummaryPanel } from './components/SummaryPanel';
import defaultPolicy from './data/policy.json';
import defaultExpenses from './data/expenses.json';

function parseJson(
  text: string,
  source: ValidationIssue['source'],
): { value: unknown } | { issue: ValidationIssue } {
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return {
      issue: {
        source,
        path: source,
        message: `Invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      },
    };
  }
}

export default function App() {
  const [policyText, setPolicyText] = useState(() => JSON.stringify(defaultPolicy, null, 2));
  const [expensesText, setExpensesText] = useState(() =>
    JSON.stringify(defaultExpenses, null, 2),
  );

  const outcome = useMemo<AdjudicationOutcome>(() => {
    const policy = parseJson(policyText, 'policy');
    const expenses = parseJson(expensesText, 'expenses');
    const jsonIssues = [
      ...('issue' in policy ? [policy.issue] : []),
      ...('issue' in expenses ? [expenses.issue] : []),
    ];
    if (jsonIssues.length > 0) return { ok: false, errors: jsonIssues };
    return adjudicateExpenses(
      (policy as { value: unknown }).value,
      (expenses as { value: unknown }).value,
    );
  }, [policyText, expensesText]);

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Policy Benefits Calculator</h1>
          <p className="subtitle">
            Paste any policy JSON and expense list — claims are adjudicated chronologically,
            with an explanation for every decision.
          </p>
        </div>
      </header>

      <InputsPanel
        policyText={policyText}
        expensesText={expensesText}
        onPolicyChange={setPolicyText}
        onExpensesChange={setExpensesText}
      />

      {!outcome.ok ? (
        <section className="panel error-panel" aria-live="polite">
          <h2>Input problems</h2>
          <ul>
            {outcome.errors.map((issue, i) => (
              <li key={i}>
                <span className={`source-tag source-${issue.source}`}>{issue.source}</span>
                <code>{issue.path}</code> — {issue.message}
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <SummaryPanel summary={outcome.summary} />
          <ResultsTable results={outcome.results} currency={outcome.summary.currency} />
        </>
      )}

      <footer className="app-footer">
        AI Challenge 06 — the calculation engine is a pure, zod-validated TypeScript module
        (<code>src/engine</code>); this page is just one consumer of it.
      </footer>
    </div>
  );
}
