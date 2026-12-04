import { PALETTE, getDef } from '../engine/actions.js';
import { TEMPLATES } from '../engine/templates.js';
import { DRAG_TYPE } from './Canvas.jsx';

const RUN_LABEL = { success: 'last run ok', failed: 'last run failed', blocked: 'blocked' };

export default function Sidebar({ workflows, activeId, runs, onSelect, onNew, onTemplate, onAddStep, onQuickBuild }) {
  return (
    <aside className="sidebar">
      <button type="button" className="magic-card" onClick={onQuickBuild}>
        <b>✨ Build from a sentence</b>
        <small>Describe what should happen in plain English and get a ready-made workflow.</small>
      </button>
      <section>
        <div className="section-title">
          <span>Workflows</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onNew} title="New blank workflow">
            + New
          </button>
        </div>
        <ul className="wf-list">
          {workflows.map((w) => {
            const last = runs.find((r) => r.workflowId === w.id);
            const steps = w.nodes.filter((n) => n.data?.kind !== 'trigger').length;
            return (
              <li key={w.id}>
                <button type="button" className={`wf-item ${w.id === activeId ? 'is-active' : ''}`} onClick={() => onSelect(w.id)}>
                  <span className={`dot ${w.enabled ? 'dot-on' : 'dot-off'}`} title={w.enabled ? 'Enabled' : 'Disabled'} />
                  <span className="wf-text">
                    <span className="wf-name">{w.name || 'Untitled workflow'}</span>
                    <span className="wf-meta">
                      {steps} step{steps === 1 ? '' : 's'}
                      {last ? ` · ${RUN_LABEL[last.status] || last.status}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="section-title">
          <span>Add a step</span>
        </div>
        <p className="hint">Click to add after the selected step, or drag onto the canvas.</p>
        <div className="palette">
          {PALETTE.map((kind) => {
            const def = getDef(kind);
            return (
              <button
                key={kind}
                type="button"
                className="palette-item"
                style={{ '--node-color': def.color }}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, kind);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onClick={() => onAddStep(kind)}
              >
                <span className="node-icon">{def.icon}</span>
                <span className="palette-text">
                  <b>{def.label}</b>
                  <small>{def.description}</small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <div className="section-title">
          <span>Start from a template</span>
        </div>
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" className="template" onClick={() => onTemplate(t.id)}>
            <b>{t.name}</b>
            <small>{t.blurb}</small>
          </button>
        ))}
      </section>
    </aside>
  );
}
