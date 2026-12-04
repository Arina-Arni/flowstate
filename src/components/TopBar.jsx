import { useRef } from 'react';

const SAVE_TEXT = { saved: 'All changes saved', saving: 'Saving…', error: 'Could not save (storage full?)' };

export default function TopBar({ workflow, analysis, saveState, running, onRename, onToggleEnabled, onExport, onImport, onRun, onShowProblems, onQuickBuild }) {
  const fileRef = useRef(null);
  const errors = analysis.errors.length;
  const warnings = analysis.warnings.length;

  return (
    <header className="topbar">
      <div className="brand">
        <img src="/favicon.svg" alt="" width="28" height="28" />
        <div>
          <div className="brand-name">FlowState</div>
          <div className="brand-tag">Automate the boring stuff</div>
        </div>
      </div>

      <div className="topbar-center">
        <input
          className="wf-title"
          value={workflow.name}
          onChange={(e) => onRename(e.target.value)}
          aria-label="Workflow name"
          placeholder="Untitled workflow"
        />
        <label className="switch-row compact" title="Disabled workflows cannot run">
          <input type="checkbox" checked={workflow.enabled} onChange={(e) => onToggleEnabled(e.target.checked)} />
          <span className="switch" aria-hidden="true" />
          <span>{workflow.enabled ? 'Enabled' : 'Disabled'}</span>
        </label>
        <button
          type="button"
          className={`health ${errors ? 'h-error' : warnings ? 'h-warning' : 'h-ok'}`}
          onClick={onShowProblems}
        >
          {errors
            ? `✖ ${errors} problem${errors === 1 ? '' : 's'}`
            : warnings
              ? `⚠ ${warnings} warning${warnings === 1 ? '' : 's'}`
              : '✓ Ready to run'}
        </button>
        <span className={`save-state ss-${saveState}`}>{SAVE_TEXT[saveState]}</span>
      </div>

      <div className="topbar-actions">
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onImport(file);
            e.target.value = '';
          }}
        />
        <button type="button" className="btn btn-magic" onClick={onQuickBuild}>
          ✨ Describe it
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
          Import
        </button>
        <button type="button" className="btn btn-ghost" onClick={onExport}>
          Export JSON
        </button>
        <button type="button" className="btn btn-primary" onClick={onRun} disabled={running} title="Ctrl + Enter">
          {running ? 'Running…' : '▶ Run'}
        </button>
      </div>
    </header>
  );
}
