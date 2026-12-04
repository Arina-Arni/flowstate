import { getDef } from '../engine/actions.js';
import { JsonBlock, LogStatusIcon } from './RunPanel.jsx';

function Field({ field, value, hints, onChange }) {
  const id = `f-${field.key}`;
  let control;
  if (field.type === 'select') {
    control = (
      <select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {field.options.map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
    );
  } else if (field.type === 'number') {
    control = (
      <input
        id={id}
        type="number"
        min={field.min}
        max={field.max}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      />
    );
  } else {
    control = (
      <input
        id={id}
        type="text"
        value={value ?? ''}
        placeholder={field.placeholder}
        list={field.type === 'field' ? 'field-hints' : undefined}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
      />
    );
  }

  const chips =
    (field.type === 'template' || field.type === 'field') && hints.length > 0 ? (
      <div className="chips">
        <span className="chips-label">{field.type === 'template' ? 'Insert:' : 'Pick:'}</span>
        {hints.slice(0, 10).map((h) => (
          <button
            key={h}
            type="button"
            className="chip"
            onClick={() => onChange(field.type === 'template' ? `${value ?? ''}{{${h}}}` : h)}
          >
            {field.type === 'template' ? `{{${h}}}` : h}
          </button>
        ))}
      </div>
    ) : null;

  return (
    <div className="form-row">
      <label htmlFor={id}>{field.label}</label>
      {control}
      {chips}
    </div>
  );
}

function NodeInspector({ node, order, issues, lastLog, hints, onUpdateNode, onDeleteNode }) {
  const def = getDef(node.data.kind);
  const config = { ...def.defaults, ...node.data.config };
  const isTrigger = node.data.kind === 'trigger';
  const visibleFields = def.fields.filter((f) => !f.showIf || f.showIf(config));

  return (
    <div className="inspector">
      <div className="inspector-head" style={{ '--node-color': def.color }}>
        <span className="node-icon big">{def.icon}</span>
        <div className="grow">
          <div className="eyebrow">{isTrigger ? 'Trigger' : order ? `Step ${order} · ${def.label}` : `${def.label} · not connected`}</div>
          <input
            className="title-input"
            value={node.data.label ?? ''}
            placeholder={def.label}
            onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
            aria-label="Step name"
          />
        </div>
      </div>
      <p className="muted small">{def.description}</p>

      {issues.map((i) => (
        <div key={i.message} className={`callout callout-${i.level}`}>
          {i.level === 'error' ? '✖' : '⚠'} {i.message}
        </div>
      ))}

      <datalist id="field-hints">
        {hints.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>
      {visibleFields.map((f) => (
        <Field
          key={f.key}
          field={f}
          value={config[f.key]}
          hints={hints}
          onChange={(v) => onUpdateNode(node.id, { config: { ...node.data.config, [f.key]: v } })}
        />
      ))}

      {lastLog && (
        <div className="last-run">
          <div className="section-label">Last run of this step</div>
          <div className={`log-line log-${lastLog.status}`}>
            <LogStatusIcon status={lastLog.status} />
            <span>{lastLog.message}</span>
          </div>
          {lastLog.input !== undefined && <JsonBlock title="Input" value={lastLog.input} />}
          {lastLog.output && <JsonBlock title="Output" value={lastLog.output} open />}
        </div>
      )}

      {!isTrigger && (
        <button type="button" className="btn btn-danger-ghost" onClick={() => onDeleteNode(node.id)}>
          Delete step
        </button>
      )}
    </div>
  );
}

function WorkflowInspector({ workflow, analysis, lastRun, onUpdateWorkflow, onDeleteWorkflow, canDelete }) {
  const steps = workflow.nodes.filter((n) => n.data?.kind !== 'trigger').length;
  return (
    <div className="inspector">
      <div className="section-label">Workflow settings</div>
      <div className="form-row">
        <label htmlFor="wf-name">Name</label>
        <input id="wf-name" value={workflow.name} onChange={(e) => onUpdateWorkflow({ name: e.target.value })} />
      </div>
      <div className="form-row">
        <label htmlFor="wf-desc">Description</label>
        <textarea
          id="wf-desc"
          rows={3}
          value={workflow.description}
          placeholder="What does this workflow do?"
          onChange={(e) => onUpdateWorkflow({ description: e.target.value })}
        />
      </div>
      <label className="switch-row">
        <input type="checkbox" checked={workflow.enabled} onChange={(e) => onUpdateWorkflow({ enabled: e.target.checked })} />
        <span className="switch" aria-hidden="true" />
        <span>{workflow.enabled ? 'Enabled: this workflow can run' : 'Disabled: runs are blocked'}</span>
      </label>

      <dl className="facts">
        <div>
          <dt>Steps</dt>
          <dd>{steps}</dd>
        </div>
        <div>
          <dt>Problems</dt>
          <dd className={analysis.errors.length ? 'text-error' : 'text-ok'}>
            {analysis.errors.length ? `${analysis.errors.length} to fix` : 'None'}
          </dd>
        </div>
        <div>
          <dt>Last run</dt>
          <dd>{lastRun ? `${lastRun.status} · ${new Date(lastRun.startedAt).toLocaleTimeString()}` : 'Never'}</dd>
        </div>
        <div>
          <dt>Updated</dt>
          <dd>{new Date(workflow.updatedAt).toLocaleString()}</dd>
        </div>
      </dl>

      <div className="tip">
        <b>Tip:</b> click a step on the canvas to configure it. Add steps from the left panel; connect them by dragging
        from the dot at the bottom of one step to the top of another.
      </div>

      {canDelete && (
        <button type="button" className="btn btn-danger-ghost" onClick={onDeleteWorkflow}>
          Delete workflow
        </button>
      )}
    </div>
  );
}

export default function Inspector(props) {
  const { node, analysis } = props;
  if (node) {
    return (
      <NodeInspector
        {...props}
        order={analysis.order[node.id]}
        issues={analysis.issuesByNode[node.id] || []}
      />
    );
  }
  return <WorkflowInspector {...props} />;
}
