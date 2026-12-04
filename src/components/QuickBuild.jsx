import { useEffect, useMemo, useState } from 'react';
import { EXAMPLES, describeToWorkflow } from '../engine/describe.js';

export default function QuickBuild({ onClose, onCreate }) {
  const [text, setText] = useState(EXAMPLES[1]);
  const result = useMemo(() => describeToWorkflow(text), [text]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && result.ok) {
        e.preventDefault();
        onCreate(result);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onCreate, result]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="qb-title">
        <div className="row-between">
          <h2 id="qb-title">✨ Describe your workflow</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <p className="muted">
          Write it the way you would say it. FlowState turns it into steps on the canvas that you can edit and run.
        </p>
        <textarea
          className="qb-input"
          rows={3}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="When a new note arrives, clean up the title, create a task and notify me"
        />
        <div className="chips">
          <span className="chips-label">Try an example:</span>
          {EXAMPLES.map((ex, i) => (
            <button key={ex} type="button" className="chip" onClick={() => setText(ex)} title={ex}>
              {['Note → task', 'Signup triage', 'Big orders'][i]}
            </button>
          ))}
        </div>

        <div className="section-label">What FlowState understood</div>
        {result.ok ? (
          <ol className="qb-steps">
            {result.understood.map((line, i) => (
              <li key={i} className={`qb-step qb-${line.branch}`}>
                <span className="node-icon">{line.icon}</span>
                <span>{line.text}</span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="empty">{result.error}</div>
        )}
        {result.skipped.length > 0 && (
          <div className="callout callout-warning">
            Not understood, so left out: {result.skipped.map((s) => `“${s}”`).join(', ')}
          </div>
        )}

        <div className="modal-foot">
          <span className="muted small">Rule-based and runs in your browser: no AI service or API key needed.</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={!result.ok} onClick={() => onCreate(result)}>
            Create workflow
          </button>
        </div>
      </div>
    </div>
  );
}
