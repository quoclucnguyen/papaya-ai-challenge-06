import type { AdjudicationResult } from '../engine/types';
import { formatMoney } from '../utils/money';

const DECISION_LABELS: Record<AdjudicationResult['decision'], string> = {
  COVERED: 'Covered',
  PARTIALLY_COVERED: 'Partial',
  DENIED: 'Denied',
};

interface ResultsTableProps {
  results: AdjudicationResult[];
  currency: string | null;
}

export function ResultsTable({ results, currency }: ResultsTableProps) {
  const money = (value: number) => formatMoney(value, currency);
  return (
    <section className="panel">
      <h2>Adjudication results — {results.length} expenses, chronological order</h2>
      <div className="table-wrap">
        <table className="results-table">
          <thead>
            <tr>
              <th>Expense</th>
              <th>Date</th>
              <th>Benefit</th>
              <th className="num">Submitted</th>
              <th className="num">Covered</th>
              <th className="num">Copay</th>
              <th className="num">Deductible</th>
              <th className="num">Member pays</th>
              <th>Decision</th>
              <th className="num">Annual left</th>
              <th className="num">Visits left</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <ResultRow key={r.expense_id} result={r} money={money} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ResultRow({
  result: r,
  money,
}: {
  result: AdjudicationResult;
  money: (v: number) => string;
}) {
  return (
    <>
      <tr className={`decision-${r.decision.toLowerCase()}`}>
        <td>
          <strong>{r.expense_id}</strong>
        </td>
        <td>{r.date}</td>
        <td>
          {r.benefit_type}
          {r.sub_benefit ? <span className="sub-benefit"> › {r.sub_benefit}</span> : null}
        </td>
        <td className="num">{money(r.submitted_amount)}</td>
        <td className="num covered">{money(r.covered_amount)}</td>
        <td className="num">{r.copay_amount > 0 ? money(r.copay_amount) : '—'}</td>
        <td className="num">{r.deductible_amount > 0 ? money(r.deductible_amount) : '—'}</td>
        <td className="num">{money(r.member_pays)}</td>
        <td>
          <span className={`badge badge-${r.decision.toLowerCase()}`}>
            {DECISION_LABELS[r.decision]}
          </span>
        </td>
        <td className="num">{r.remaining_annual_limit != null ? money(r.remaining_annual_limit) : '—'}</td>
        <td className="num">{r.remaining_visit_limit ?? '—'}</td>
      </tr>
      <tr className={`reason-row decision-${r.decision.toLowerCase()}`}>
        <td colSpan={11} className="reason">
          {r.reason}
        </td>
      </tr>
    </>
  );
}
