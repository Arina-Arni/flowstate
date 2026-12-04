import { getDef } from '../engine/actions.js';
import { SAMPLE_SETS, getSampleRecord } from '../engine/samples.js';

const STATUS_LABEL = {
  running: 'Running…',
  success: 'Success',
  failed: 'Failed',
  blocked: 'Blocked',
};

export function LogStatusIcon({ status }) {
  const icon = { success: '✓', error: '✖', skipped: '⤼', running: '●' }[status] || '•';
  return <span className={`log-icon li-${status}`}>{icon}</span>;
}

export function JsonBlock({ title, value, open = false }) {
  return (
    <details className="json" open={open}>
      <summary>{title}</summary>
      <pre>{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

function TestInput({ workflow, triggerConfig, input, onUpdateWorkflow }) {
  if (triggerConfig?.triggerType === 'sample_record') {
    const set = SAMPLE_SETS[triggerConfig.sampleSet];
    if (!set) return <div className="callout callout-error">Choose a record source on the trigger.</div>;
    const count = set.records.length;
    const index = ((workflow.sampleIndex || 0) % count + count) % count;
    return (
      <div className="form-row">
        <div className="row-between">
          <label>Sample record from {set.label}</label>
          <div className="pager">
            <button type="button" className="icon-btn" onClick={() => onUpdateWorkflow({ sampleIndex: index - 1 }, false)}>
              ‹
            </button>
            <span>
              {index + 1} / {count}
            </span>
            <button type="button" className="icon-btn" onClick={() => onUpdateWorkflow({ sampleIndex: index + 1 }, false)}>
              ›
            </button>
          </div>
        </div>
        <pre className="code-view">{JSON.stringify(getSampleRecord(triggerConfig.sampleSet, index), null, 2)}</pre>
      </div>
    );
  }
  return (
    <div className="form-row">
      <label htmlFor="test-input">Test input (JSON)</label>
      <textarea
        id="test-input"
        className={`code-input ${input.ok ? '' : 'is-invalid'}`}
        rows={7}
        spellCheck={false}
        value={workflow.testInput}
        onChange={(e) => onUpdateWorkflow({ testInput: e.target.value }, false)}
      />
      {input.ok ? (
        <div className="field-note ok">✓ Valid JSON · {Object.keys(input.value).length} fields</div>
      ) : (
        <div className="field-note error">✖ {input.error}</div>
      )}
    </div>
  );
}

function RunSummary({ run }) {
  const done = run.logs.filter((l) => l.status === 'success').length;
  return (
    <div className={`run-summary rs-${run.status}`}>
      <span className="run-pill">{STATUS_LABEL[run.status] || run.status}</span>
      <span className="muted small">
        {run.status === 'running'
          ? `${run.logs.length} step(s) so far`
          : `${done} step(s) done · ${(run.durationMs / 1000).toFixed(2)}s · ${new Date(run.startedAt).toLocaleTimeString()}`}
      </span>
    </div>
  );
}

export default function RunPanel({
  workflow,
  analysis,
  input,
  run,
  history,
  running,
  slowMo,
  onSlowMo,
  onRun,
  onShowRun,
  onSelectNode,
  onUpdateWorkflow,
}) {
  const trigger = workflow.nodes.find((n) => n.data?.kind === 'trigger');
  const triggerConfig = trigger ? { ...getDef('trigger').defaults, ...trigger.data.config } : null;

  return (
    <div className="run-panel">
      <TestInput workflow={workflow} triggerConfig={triggerConfig} input={input} onUpdateWorkflow={onUpdateWorkflow} />

      {analysis.errors.length > 0 && (
        <div className="callout callout-error">
          <b>Can't run yet. Fix {analysis.errors.length === 1 ? 'this' : 'these'}:</b>
          <ul className="issue-list">
            {analysis.errors.map((i, k) => (
              <li key={k}>
                {i.nodeId ? (
                  <button type="button" className="link" onClick={() => onSelectNode(i.nodeId)}>
                    {labelOf(workflow, i.nodeId)}
                  </button>
                ) : (
                  'Workflow'
                )}
                : {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {analysis.warnings.length > 0 && (
        <div className="callout callout-warning">
          <ul className="issue-list">
            {analysis.warnings.map((i, k) => (
              <li key={k}>
                <button type="button" className="link" onClick={() => onSelectNode(i.nodeId)}>
                  {labelOf(workflow, i.nodeId)}
                </button>
                : {i.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="run-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={onRun} disabled={running}>
          {running ? 'Running…' : '▶ Run workflow'}
        </button>
        <label className="check">
          <input type="checkbox" checked={slowMo} onChange={(e) => onSlowMo(e.target.checked)} /> Slow motion
        </label>
      </div>

      <div className="section-label">Execution log</div>
      {!run && <div className="empty">No runs yet. Press Run to try this workflow on the test input.</div>}
      {run && (
        <div className="run">
          <RunSummary run={run} />
          {run.error && <div className="callout callout-error">{run.error}</div>}
          {run.issues?.length > 0 && (
            <ul className="issue-list compact">
              {run.issues.map((i, k) => (
                <li key={k}>
                  {i.nodeId ? labelOf(workflow, i.nodeId) : 'Workflow'}: {i.message}
                </li>
              ))}
            </ul>
          )}
          <ol className="log">
            {run.logs.map((log, k) => (
              <li key={`${log.nodeId}-${k}`} className={`log-entry log-${log.status}`}>
                <div className="log-head">
                  <LogStatusIcon status={log.status} />
                  <button type="button" className="link strong" onClick={() => onSelectNode(log.nodeId)}>
                    {log.kind === 'trigger' ? 'Trigger' : `Step ${log.step}`} · {log.label}
                  </button>
                  {typeof log.durationMs === 'number' && <span className="muted small push">{log.durationMs} ms</span>}
                </div>
                <div className="log-msg">{log.message}</div>
                {log.branch && (
                  <div className={`branch-tag ${log.branch === 'true' ? 'yes' : 'no'}`}>
                    Took the {log.branch === 'true' ? 'Yes' : 'No'} branch
                  </div>
                )}
                {log.warnings?.map((w) => (
                  <div key={w} className="log-warning">
                    ⚠ {w}
                  </div>
                ))}
                {log.status !== 'skipped' && (
                  <div className="log-data">
                    <JsonBlock title="Input" value={log.input} />
                    {log.output && <JsonBlock title="Output" value={log.output} />}
                  </div>
                )}
              </li>
            ))}
            {running && run.status === 'running' && <li className="log-entry log-pending">Working…</li>}
          </ol>
        </div>
      )}

      {history.length > 0 && (
        <>
          <div className="section-label">Recent runs</div>
          <ul className="history">
            {history.slice(0, 8).map((r) => (
              <li key={r.id}>
                <button type="button" className={`history-item ${run?.id === r.id ? 'is-active' : ''}`} onClick={() => onShowRun(r.id)}>
                  <span className={`dot dot-${r.status}`} />
                  <span>{STATUS_LABEL[r.status] || r.status}</span>
                  <span className="muted small push">
                    {new Date(r.startedAt).toLocaleTimeString()} · {(r.durationMs / 1000).toFixed(2)}s
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function labelOf(workflow, nodeId) {
  const node = workflow.nodes.find((n) => n.id === nodeId);
  if (!node) return 'Step';
  return node.data.label || getDef(node.data.kind)?.label || 'Step';
}
