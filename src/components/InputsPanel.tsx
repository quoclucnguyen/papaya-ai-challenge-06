interface InputsPanelProps {
  policyText: string;
  expensesText: string;
  onPolicyChange: (value: string) => void;
  onExpensesChange: (value: string) => void;
}

export function InputsPanel({
  policyText,
  expensesText,
  onPolicyChange,
  onExpensesChange,
}: InputsPanelProps) {
  return (
    <details className="panel inputs-panel">
      <summary>
        <h2>Inputs — policy &amp; expenses JSON</h2>
        <span className="hint">click to edit; results update live</span>
      </summary>
      <div className="inputs-grid">
        <label>
          <span className="input-label">Policy</span>
          <textarea
            value={policyText}
            onChange={(e) => onPolicyChange(e.target.value)}
            spellCheck={false}
            rows={18}
            aria-label="Policy JSON"
          />
        </label>
        <label>
          <span className="input-label">Expenses</span>
          <textarea
            value={expensesText}
            onChange={(e) => onExpensesChange(e.target.value)}
            spellCheck={false}
            rows={18}
            aria-label="Expenses JSON"
          />
        </label>
      </div>
    </details>
  );
}
