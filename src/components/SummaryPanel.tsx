import type { AdjudicationSummary, BenefitSummary } from '../engine/types';
import { formatMoney } from '../utils/money';

interface SummaryPanelProps {
  summary: AdjudicationSummary;
}

export function SummaryPanel({ summary }: SummaryPanelProps) {
  const money = (value: number) => formatMoney(value, summary.currency);
  const { totals } = summary;
  return (
    <section className="panel">
      <h2>Summary — remaining balances after all expenses</h2>

      <div className="totals-grid">
        <TotalCard label="Submitted" value={money(totals.submitted)} />
        <TotalCard label="Covered by insurer" value={money(totals.covered)} tone="good" />
        <TotalCard label="Member pays" value={money(totals.member_pays)} tone="warn" />
        <TotalCard
          label="Decisions"
          value={`${totals.covered_count} covered · ${totals.partially_covered_count} partial · ${totals.denied_count} denied`}
        />
      </div>

      <div className="benefit-grid">
        {summary.benefits.map((benefit) => (
          <BenefitCard key={benefit.type} benefit={benefit} money={money} />
        ))}
        {summary.deductible ? (
          <article className="benefit-card deductible-card">
            <h3>Deductible</h3>
            <ConsumptionBar
              consumed={summary.deductible.paid}
              total={summary.deductible.annual}
            />
            <p className="benefit-line">
              {money(summary.deductible.paid)} paid of {money(summary.deductible.annual)} —{' '}
              {money(summary.deductible.remaining)} remaining
            </p>
            {summary.deductible.applies_to ? (
              <p className="benefit-line muted">
                Applies to: {summary.deductible.applies_to.join(', ')}
              </p>
            ) : (
              <p className="benefit-line muted">Applies to all benefits</p>
            )}
          </article>
        ) : null}
      </div>
    </section>
  );
}

function TotalCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'good' | 'warn';
}) {
  return (
    <article className={`total-card${tone ? ` total-${tone}` : ''}`}>
      <span className="total-label">{label}</span>
      <span className="total-value">{value}</span>
    </article>
  );
}

function BenefitCard({
  benefit,
  money,
}: {
  benefit: BenefitSummary;
  money: (v: number) => string;
}) {
  return (
    <article className="benefit-card">
      <h3>{benefit.type}</h3>
      {benefit.limit != null ? (
        <>
          <ConsumptionBar consumed={benefit.consumed} total={benefit.limit} />
          <p className="benefit-line">
            {money(benefit.consumed)} used of {money(benefit.limit)} ({benefit.limit_kind}) —{' '}
            <strong>{money(benefit.remaining ?? 0)} remaining</strong>
          </p>
        </>
      ) : (
        <p className="benefit-line muted">No annual/lifetime limit defined</p>
      )}
      {benefit.covered_from ? (
        <p className="benefit-line muted">Waiting period — covered from {benefit.covered_from}</p>
      ) : null}
      <ul className="sub-list">
        {benefit.sub_benefits.map((sub) => {
          const parts: string[] = [];
          if (sub.visits_remaining != null && sub.visits_used != null) {
            parts.push(`${sub.visits_used} visits used, ${sub.visits_remaining} left`);
          }
          if (sub.annual_limit != null) {
            parts.push(`${money(sub.annual_consumed ?? 0)} of ${money(sub.annual_limit)}/year used`);
          }
          if (parts.length === 0) return null;
          return (
            <li key={sub.name}>
              <span className="sub-name">{sub.name}:</span> {parts.join(' · ')}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function ConsumptionBar({ consumed, total }: { consumed: number; total: number }) {
  const ratio = total > 0 ? Math.min(consumed / total, 1) : 0;
  const exhausted = ratio >= 1;
  return (
    <div
      className="bar"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={consumed}
    >
      <div
        className={`bar-fill${exhausted ? ' bar-exhausted' : ''}`}
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}
