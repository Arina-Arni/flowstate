// Persistence (browser localStorage) and JSON import/export of workflows.

import { getDef } from './actions.js';
import { TEMPLATES } from './templates.js';
import { isPlainObject, uid } from './util.js';

const KEY = 'flowstate:v1';
const MAX_RUNS = 60;

export function seedStore() {
  const workflows = TEMPLATES.map((t) => t.build());
  return { workflows, activeId: workflows[0].id, runs: [], tasks: [], notifications: [] };
}

function cleanNode(n) {
  const { id, type, position, data } = n;
  return {
    id,
    type: type || 'step',
    position: { x: Math.round(position?.x ?? 0), y: Math.round(position?.y ?? 0) },
    deletable: data?.kind !== 'trigger',
    data,
  };
}

function cleanEdge(e) {
  const { id, source, target, sourceHandle = null, label, className } = e;
  return {
    id,
    source,
    target,
    sourceHandle,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed' },
    ...(label ? { label } : {}),
    ...(className ? { className } : {}),
  };
}

export function loadStore() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (Array.isArray(s.workflows) && s.workflows.length) {
        const workflows = s.workflows.map((w) => ({ ...w, nodes: w.nodes.map(cleanNode), edges: w.edges.map(cleanEdge) }));
        return {
          workflows,
          activeId: workflows.some((w) => w.id === s.activeId) ? s.activeId : workflows[0].id,
          runs: Array.isArray(s.runs) ? s.runs : [],
          tasks: Array.isArray(s.tasks) ? s.tasks : [],
          notifications: Array.isArray(s.notifications) ? s.notifications : [],
        };
      }
    }
  } catch {
    // Corrupt storage: fall through to a fresh start.
  }
  return seedStore();
}

export function saveStore(store) {
  try {
    const data = {
      ...store,
      workflows: store.workflows.map((w) => ({ ...w, nodes: w.nodes.map(cleanNode), edges: w.edges.map(cleanEdge) })),
      runs: store.runs.slice(0, MAX_RUNS),
      notifications: store.notifications.slice(0, 100),
    };
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function triggerTypeOf(workflow) {
  return workflow.nodes.find((n) => n.data?.kind === 'trigger')?.data.config.triggerType ?? null;
}

export function exportWorkflow(workflow) {
  return {
    format: 'flowstate.workflow',
    version: 1,
    exportedAt: new Date().toISOString(),
    workflow: {
      name: workflow.name,
      description: workflow.description,
      enabled: workflow.enabled,
      triggerType: triggerTypeOf(workflow),
      testInput: workflow.testInput,
      sampleIndex: workflow.sampleIndex ?? 0,
      nodes: workflow.nodes.map(cleanNode),
      edges: workflow.edges.map(cleanEdge),
    },
  };
}

/** Parse an exported file. Throws an Error with a readable message when the file is not usable. */
export function importWorkflow(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`This file is not valid JSON (${err.message}).`);
  }
  const wf = isPlainObject(parsed?.workflow) ? parsed.workflow : parsed;
  if (!isPlainObject(wf) || !Array.isArray(wf.nodes) || !Array.isArray(wf.edges)) {
    throw new Error('This is not a FlowState workflow file: it needs "nodes" and "edges" lists.');
  }
  const unknown = wf.nodes.filter((n) => !getDef(n?.data?.kind)).map((n) => n?.data?.kind);
  if (unknown.length) throw new Error(`Unknown step type(s): ${[...new Set(unknown)].join(', ')}.`);

  // Fresh ids so an import never collides with an existing workflow.
  const idMap = new Map(wf.nodes.map((n) => [n.id, uid(n.data.kind === 'trigger' ? 'trigger' : 'step')]));
  const nodes = wf.nodes.map((n) => cleanNode({ ...n, id: idMap.get(n.id), position: n.position || { x: 0, y: 0 } }));
  const edges = wf.edges
    .filter((e) => idMap.has(e.source) && idMap.has(e.target))
    .map((e) => cleanEdge({ ...e, id: uid('edge'), source: idMap.get(e.source), target: idMap.get(e.target) }));
  const t = new Date().toISOString();
  return {
    id: uid('wf'),
    name: `${wf.name || 'Imported workflow'} (imported)`,
    description: wf.description || '',
    enabled: wf.enabled !== false,
    testInput: typeof wf.testInput === 'string' ? wf.testInput : JSON.stringify(wf.testInput ?? {}, null, 2),
    sampleIndex: Number(wf.sampleIndex) || 0,
    nodes,
    edges,
    createdAt: t,
    updatedAt: t,
  };
}
