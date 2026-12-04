import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyEdgeChanges, applyNodeChanges } from '@xyflow/react';
import Canvas from './components/Canvas.jsx';
import { FlowContext } from './components/FlowContext.js';
import Inspector from './components/Inspector.jsx';
import OutputPanel from './components/OutputPanel.jsx';
import QuickBuild from './components/QuickBuild.jsx';
import RunPanel from './components/RunPanel.jsx';
import Sidebar from './components/Sidebar.jsx';
import Toasts from './components/Toasts.jsx';
import TopBar from './components/TopBar.jsx';
import { getDef } from './engine/actions.js';
import { analyzeWorkflow, runWorkflow } from './engine/engine.js';
import { getSampleRecord } from './engine/samples.js';
import { exportWorkflow, importWorkflow, loadStore, saveStore } from './engine/storage.js';
import { TEMPLATES, blankWorkflow, makeEdge, makeNode } from './engine/templates.js';
import { isPlainObject, listFieldPaths, slugify, uid } from './engine/util.js';

const nowIso = () => new Date().toISOString();
const MAX_RUNS = 60;

/** The data the trigger will hand to the workflow: a sample record or the manual JSON. */
function resolveInput(workflow) {
  const trigger = workflow.nodes.find((n) => n.data?.kind === 'trigger');
  const config = trigger ? { ...getDef('trigger').defaults, ...trigger.data.config } : null;
  if (config?.triggerType === 'sample_record') {
    const record = getSampleRecord(config.sampleSet, workflow.sampleIndex);
    return record ? { ok: true, value: record } : { ok: false, error: 'Choose a record source on the trigger.' };
  }
  try {
    const value = JSON.parse(workflow.testInput || '{}');
    if (!isPlainObject(value)) return { ok: false, error: 'Test input must be a JSON object, like {"title": "Hello"}.' };
    return { ok: true, value };
  } catch (err) {
    return { ok: false, error: `Test input is not valid JSON: ${err.message}` };
  }
}

/** Field names offered as suggestions in the step forms. */
function fieldHintsFor(workflow, input) {
  const hints = input.ok ? listFieldPaths(input.value) : [];
  for (const n of workflow.nodes) {
    const c = n.data?.config || {};
    if (n.data?.kind === 'set_field' && c.field) hints.push(c.field);
    if (n.data?.kind === 'format_text' && c.outputField) hints.push(c.outputField);
    if (n.data?.kind === 'create_task') hints.push('task.title', 'task.due');
  }
  return [...new Set(hints)];
}

/** Move a new node right until it does not overlap an existing one. */
function freeSpot(nodes, pos) {
  const p = { ...pos };
  for (let i = 0; i < 12; i += 1) {
    const hit = nodes.some((n) => Math.abs(n.position.x - p.x) < 230 && Math.abs(n.position.y - p.y) < 110);
    if (!hit) break;
    p.x += 260;
  }
  return p;
}

export default function App() {
  const [store, setStore] = useState(loadStore);
  const [tab, setTab] = useState('configure');
  const [running, setRunning] = useState(false);
  const [shownRun, setShownRun] = useState(null);
  const [nodeStatus, setNodeStatus] = useState({});
  const [takenEdges, setTakenEdges] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [slowMo, setSlowMo] = useState(true);
  const [saveState, setSaveState] = useState('saved');
  const [quickOpen, setQuickOpen] = useState(false);
  const quickOpenRef = useRef(false);
  quickOpenRef.current = quickOpen;

  const workflow = store.workflows.find((w) => w.id === store.activeId) || store.workflows[0];
  const analysis = useMemo(() => analyzeWorkflow(workflow), [workflow]);
  const input = useMemo(() => resolveInput(workflow), [workflow]);
  const hints = useMemo(() => fieldHintsFor(workflow, input), [workflow, input]);
  const history = useMemo(() => store.runs.filter((r) => r.workflowId === workflow.id), [store.runs, workflow.id]);
  const selectedNode = workflow.nodes.find((n) => n.selected) || null;
  const displayRun = shownRun?.workflowId === workflow.id ? shownRun : history[0] || null;

  const workflowRef = useRef(workflow);
  workflowRef.current = workflow;
  const slowMoRef = useRef(slowMo);
  slowMoRef.current = slowMo;
  const runningRef = useRef(false);

  // Autosave to localStorage shortly after every change.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return undefined;
    }
    setSaveState('saving');
    const t = setTimeout(() => setSaveState(saveStore(store) ? 'saved' : 'error'), 400);
    return () => clearTimeout(t);
  }, [store]);

  const toast = useCallback((message, level = 'info', title) => {
    const id = uid('toast');
    setToasts((t) => [...t.slice(-3), { id, message, level, title }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const clearMarks = useCallback(() => {
    setNodeStatus({});
    setTakenEdges([]);
  }, []);

  const updateWorkflow = useCallback((fn, { touch = true } = {}) => {
    setStore((s) => ({
      ...s,
      workflows: s.workflows.map((w) => (w.id === s.activeId ? { ...fn(w), ...(touch ? { updatedAt: nowIso() } : {}) } : w)),
    }));
  }, []);

  const patchWorkflow = useCallback(
    (patch, touch = true) => updateWorkflow((w) => ({ ...w, ...patch }), { touch }),
    [updateWorkflow],
  );

  // ----- Canvas events -----
  const onNodesChange = useCallback(
    (changes) => {
      const structural = changes.some((c) => c.type === 'remove' || c.type === 'add');
      const moved = changes.some((c) => c.type === 'position' && c.dragging === false);
      updateWorkflow(
        (w) => {
          const nodes = applyNodeChanges(changes, w.nodes);
          if (!structural) return { ...w, nodes };
          const ids = new Set(nodes.map((n) => n.id));
          return { ...w, nodes, edges: w.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) };
        },
        { touch: structural || moved },
      );
      if (structural) clearMarks();
    },
    [updateWorkflow, clearMarks],
  );

  const onEdgesChange = useCallback(
    (changes) => {
      const removed = changes.some((c) => c.type === 'remove');
      updateWorkflow((w) => ({ ...w, edges: applyEdgeChanges(changes, w.edges) }), { touch: removed });
      if (removed) clearMarks();
    },
    [updateWorkflow, clearMarks],
  );

  const onConnect = useCallback(
    (c) => {
      updateWorkflow((w) => {
        const handle = c.sourceHandle ?? null;
        const exists = w.edges.some((e) => e.source === c.source && e.target === c.target && (e.sourceHandle ?? null) === handle);
        return exists ? w : { ...w, edges: [...w.edges, makeEdge(c.source, c.target, handle)] };
      });
      clearMarks();
    },
    [updateWorkflow, clearMarks],
  );

  const selectNode = useCallback(
    (nodeId) => {
      updateWorkflow((w) => ({ ...w, nodes: w.nodes.map((n) => ({ ...n, selected: n.id === nodeId })) }), { touch: false });
      setTab('configure');
    },
    [updateWorkflow],
  );

  /** Add a step. Without a position it goes below the selected (or last) step and is connected to it. */
  const addStep = useCallback(
    (kind, position) => {
      updateWorkflow((w) => {
        const a = analyzeWorkflow(w);
        const last = a.sequence.length ? w.nodes.find((n) => n.id === a.sequence[a.sequence.length - 1]) : null;
        const anchor = position ? null : w.nodes.find((n) => n.selected) || last || w.nodes[0] || null;
        let pos = position || { x: anchor ? anchor.position.x : 0, y: anchor ? anchor.position.y + 160 : 0 };
        let handle = null;
        if (anchor?.data.kind === 'condition') {
          const yesUsed = w.edges.some((e) => e.source === anchor.id && e.sourceHandle === 'true');
          handle = yesUsed ? 'false' : 'true';
          pos = { x: anchor.position.x + (yesUsed ? 180 : -180), y: anchor.position.y + 180 };
        }
        const node = { ...makeNode(kind, freeSpot(w.nodes, pos)), selected: true };
        const nodes = [...w.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), node];
        const edges = anchor ? [...w.edges, makeEdge(anchor.id, node.id, handle)] : w.edges;
        return { ...w, nodes, edges };
      });
      clearMarks();
      setTab('configure');
    },
    [updateWorkflow, clearMarks],
  );

  const updateNode = useCallback(
    (nodeId, patch) => {
      updateWorkflow((w) => ({
        ...w,
        nodes: w.nodes.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, ...patch } } : n)),
      }));
      clearMarks();
    },
    [updateWorkflow, clearMarks],
  );

  const deleteNode = useCallback(
    (nodeId) => {
      updateWorkflow((w) => {
        const node = w.nodes.find((n) => n.id === nodeId);
        if (!node || node.data.kind === 'trigger') return w;
        return {
          ...w,
          nodes: w.nodes.filter((n) => n.id !== nodeId),
          edges: w.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
        };
      });
      clearMarks();
    },
    [updateWorkflow, clearMarks],
  );

  // ----- Workflows -----
  const openWorkflow = useCallback(
    (wf) => {
      setStore((s) => ({ ...s, workflows: [...s.workflows, wf], activeId: wf.id }));
      setShownRun(null);
      clearMarks();
      setTab('configure');
    },
    [clearMarks],
  );

  const selectWorkflow = useCallback(
    (id) => {
      setStore((s) => ({ ...s, activeId: id }));
      setShownRun(null);
      clearMarks();
    },
    [clearMarks],
  );

  const deleteWorkflow = useCallback(() => {
    const wf = workflowRef.current;
    if (!window.confirm(`Delete "${wf.name}"? This cannot be undone.`)) return;
    setStore((s) => {
      const workflows = s.workflows.filter((w) => w.id !== wf.id);
      return { ...s, workflows, activeId: workflows[0]?.id, runs: s.runs.filter((r) => r.workflowId !== wf.id) };
    });
    clearMarks();
    toast(`Deleted "${wf.name}".`, 'info');
  }, [clearMarks, toast]);

  // ----- Running -----
  const applyEffect = useCallback(
    (effect) => {
      if (effect.type === 'task') {
        setStore((s) => ({ ...s, tasks: [effect.task, ...s.tasks] }));
      } else if (effect.type === 'notification') {
        const n = effect.notification;
        setStore((s) => ({ ...s, notifications: [n, ...s.notifications] }));
        toast(n.message, n.level, `🔔 ${n.workflowName}`);
      }
    },
    [toast],
  );

  const handleRun = useCallback(async () => {
    if (runningRef.current) return;
    const wf = workflowRef.current;
    const data = resolveInput(wf);
    setTab('run');
    clearMarks();
    if (!data.ok) {
      setShownRun({
        id: uid('run'),
        workflowId: wf.id,
        status: 'blocked',
        error: data.error,
        logs: [],
        issues: [],
        startedAt: nowIso(),
        durationMs: 0,
      });
      toast(data.error, 'error', 'Cannot run');
      return;
    }

    runningRef.current = true;
    setRunning(true);
    setShownRun({ id: 'live', workflowId: wf.id, status: 'running', logs: [], issues: [], startedAt: nowIso(), durationMs: 0 });
    const run = await runWorkflow(wf, data.value, {
      stepDelay: slowMoRef.current ? 650 : 120,
      onEvent: (ev) => {
        if (ev.type === 'start') setNodeStatus((s) => ({ ...s, [ev.nodeId]: 'running' }));
        if (ev.type === 'edges') setTakenEdges((t) => [...t, ...ev.edgeIds]);
        if (ev.type === 'log') {
          setNodeStatus((s) => ({ ...s, [ev.log.nodeId]: ev.log.status }));
          setShownRun((r) => (r && r.id === 'live' ? { ...r, logs: [...r.logs, ev.log] } : r));
          if (ev.effect) applyEffect(ev.effect);
        }
      },
    });
    runningRef.current = false;
    setRunning(false);
    setShownRun(run);
    setStore((s) => ({ ...s, runs: [run, ...s.runs].slice(0, MAX_RUNS) }));

    if (run.status === 'success') {
      const n = run.logs.filter((l) => l.status === 'success').length;
      toast(`${n} steps ran in ${(run.durationMs / 1000).toFixed(1)}s.`, 'success', `✓ ${wf.name}`);
    } else if (run.status === 'failed') {
      toast(run.error, 'error', 'Run failed');
    } else {
      toast(run.error, 'error', 'Cannot run yet');
    }
  }, [applyEffect, clearMarks, toast]);

  // Ctrl/Cmd + Enter runs the workflow.
  useEffect(() => {
    const onKey = (e) => {
      if (quickOpenRef.current) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleRun();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleRun]);

  // ----- Import / export -----
  const handleExport = useCallback(() => {
    const wf = workflowRef.current;
    const blob = new Blob([JSON.stringify(exportWorkflow(wf), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slugify(wf.name)}.flowstate.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Saved ${a.download}`, 'success', 'Exported');
  }, [toast]);

  const handleImport = useCallback(
    async (file) => {
      try {
        const wf = importWorkflow(await file.text());
        openWorkflow(wf);
        toast(`"${wf.name}" is ready to edit.`, 'success', 'Imported');
      } catch (err) {
        toast(err.message, 'error', 'Import failed');
      }
    },
    [openWorkflow, toast],
  );

  const closeQuick = useCallback(() => setQuickOpen(false), []);
  const handleQuickCreate = useCallback(
    (result) => {
      openWorkflow(result.workflow);
      setQuickOpen(false);
      const n = result.workflow.nodes.length - 1;
      toast(`Built ${n} steps from your sentence. Press Run to try it.`, 'success', '✨ Workflow created');
    },
    [openWorkflow, toast],
  );

  const ctxValue = useMemo(
    () => ({ statusMap: nodeStatus, issuesByNode: analysis.issuesByNode, order: analysis.order }),
    [nodeStatus, analysis],
  );

  const lastLog = selectedNode && displayRun ? displayRun.logs.find((l) => l.nodeId === selectedNode.id) : null;
  const openTasks = store.tasks.filter((t) => !t.done).length;

  return (
    <FlowContext.Provider value={ctxValue}>
      <div className="app">
        <TopBar
          workflow={workflow}
          analysis={analysis}
          saveState={saveState}
          running={running}
          onRename={(name) => patchWorkflow({ name })}
          onToggleEnabled={(enabled) => patchWorkflow({ enabled })}
          onExport={handleExport}
          onImport={handleImport}
          onRun={handleRun}
          onShowProblems={() => setTab('run')}
          onQuickBuild={() => setQuickOpen(true)}
        />
        <div className="main">
          <Sidebar
            workflows={store.workflows}
            activeId={workflow.id}
            runs={store.runs}
            onSelect={selectWorkflow}
            onNew={() => openWorkflow(blankWorkflow())}
            onTemplate={(id) => {
              const tpl = TEMPLATES.find((t) => t.id === id);
              openWorkflow(tpl.build());
              toast(`Added "${tpl.name}" from templates.`, 'info');
            }}
            onAddStep={(kind) => addStep(kind)}
            onQuickBuild={() => setQuickOpen(true)}
          />
          <Canvas
            workflow={workflow}
            takenEdges={takenEdges}
            running={running}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onDropStep={addStep}
            onNodeClick={() => setTab('configure')}
            onPaneClick={() => undefined}
          />
          <aside className="panel">
            <nav className="tabs" role="tablist">
              <button type="button" role="tab" aria-selected={tab === 'configure'} className={tab === 'configure' ? 'is-active' : ''} onClick={() => setTab('configure')}>
                Configure
              </button>
              <button type="button" role="tab" aria-selected={tab === 'run'} className={tab === 'run' ? 'is-active' : ''} onClick={() => setTab('run')}>
                Run & logs
                {analysis.errors.length > 0 && <span className="badge badge-error">{analysis.errors.length}</span>}
              </button>
              <button type="button" role="tab" aria-selected={tab === 'output'} className={tab === 'output' ? 'is-active' : ''} onClick={() => setTab('output')}>
                Output
                {openTasks > 0 && <span className="badge">{openTasks}</span>}
              </button>
            </nav>
            <div className="panel-body">
              {tab === 'configure' && (
                <Inspector
                  node={selectedNode}
                  workflow={workflow}
                  analysis={analysis}
                  lastLog={lastLog}
                  lastRun={history[0]}
                  hints={hints}
                  onUpdateNode={updateNode}
                  onDeleteNode={deleteNode}
                  onUpdateWorkflow={patchWorkflow}
                  onDeleteWorkflow={deleteWorkflow}
                  canDelete={store.workflows.length > 1}
                />
              )}
              {tab === 'run' && (
                <RunPanel
                  workflow={workflow}
                  analysis={analysis}
                  input={input}
                  run={displayRun}
                  history={history}
                  running={running}
                  slowMo={slowMo}
                  onSlowMo={setSlowMo}
                  onRun={handleRun}
                  onShowRun={(id) => setShownRun(store.runs.find((r) => r.id === id) || null)}
                  onSelectNode={selectNode}
                  onUpdateWorkflow={patchWorkflow}
                />
              )}
              {tab === 'output' && (
                <OutputPanel
                  tasks={store.tasks}
                  notifications={store.notifications}
                  onToggleTask={(id) =>
                    setStore((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)) }))
                  }
                  onClearTasks={() => setStore((s) => ({ ...s, tasks: [] }))}
                  onClearNotifications={() => setStore((s) => ({ ...s, notifications: [] }))}
                />
              )}
            </div>
          </aside>
        </div>
        {quickOpen && <QuickBuild onClose={closeQuick} onCreate={handleQuickCreate} />}
        <Toasts toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
      </div>
    </FlowContext.Provider>
  );
}
