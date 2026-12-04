// The workflow engine: static checks (analyzeWorkflow) and execution (runWorkflow).
//
// Execution model: steps run once each, in topological order starting at the trigger.
// A step runs when at least one incoming connection is "active": its source step succeeded
// and, for an If/else source, the connection is on the branch that was chosen.
// The step receives its parents' output (merged when branches join again).
// The first failing step stops the run; everything after it is marked skipped.

import { getDef, StepError } from './actions.js';
import { clone, isPlainObject, uid } from './util.js';

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function indexGraph(workflow) {
  const nodes = workflow.nodes || [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = (workflow.edges || []).filter((e) => byId.has(e.source) && byId.has(e.target));
  const outgoing = new Map(nodes.map((n) => [n.id, []]));
  const incoming = new Map(nodes.map((n) => [n.id, []]));
  for (const e of edges) {
    outgoing.get(e.source).push(e);
    incoming.get(e.target).push(e);
  }
  return { nodes, byId, edges, outgoing, incoming };
}

/**
 * Check a workflow without running it.
 * Returns problems per step, the execution sequence and the step numbers shown on the canvas.
 */
export function analyzeWorkflow(workflow) {
  const { nodes, byId, outgoing, incoming } = indexGraph(workflow);
  const issues = [];
  const add = (nodeId, level, message) => issues.push({ nodeId, level, message });

  const triggers = nodes.filter((n) => n.data?.kind === 'trigger');
  if (triggers.length === 0) add(null, 'error', 'Add a trigger: every workflow starts with one.');
  triggers.slice(1).forEach((t) => add(t.id, 'error', 'Only one trigger is allowed in a workflow.'));
  const trigger = triggers[0];

  for (const n of nodes) {
    const def = getDef(n.data?.kind);
    if (!def) {
      add(n.id, 'error', `Unknown step type "${n.data?.kind}".`);
      continue;
    }
    for (const message of def.validate({ ...def.defaults, ...(n.data.config || {}) })) add(n.id, 'error', message);
  }

  // Reachability from the trigger.
  const reachable = new Set();
  if (trigger) {
    if (incoming.get(trigger.id).length) add(trigger.id, 'error', 'Nothing can connect into the trigger.');
    const stack = [trigger.id];
    while (stack.length) {
      const id = stack.pop();
      if (reachable.has(id)) continue;
      reachable.add(id);
      outgoing.get(id).forEach((e) => stack.push(e.target));
    }
    if (outgoing.get(trigger.id).length === 0) add(trigger.id, 'error', 'Connect the trigger to at least one step.');
  }
  for (const n of nodes) {
    if (n.data?.kind === 'trigger' || !trigger) continue;
    if (!reachable.has(n.id)) add(n.id, 'warning', 'Not connected to the trigger, so it will never run.');
    else if (n.data.kind === 'condition' && outgoing.get(n.id).length === 0) {
      add(n.id, 'warning', 'Neither the Yes nor the No branch is connected.');
    }
  }

  // Topological order of the reachable part (Kahn). Ties: top-to-bottom, then left-to-right.
  const indegree = new Map();
  for (const id of reachable) {
    indegree.set(id, incoming.get(id).filter((e) => reachable.has(e.source)).length);
  }
  const pos = (id) => byId.get(id).position || { x: 0, y: 0 };
  const ready = [...reachable].filter((id) => indegree.get(id) === 0);
  const sequence = [];
  while (ready.length) {
    ready.sort((a, b) => pos(a).y - pos(b).y || pos(a).x - pos(b).x);
    const id = ready.shift();
    sequence.push(id);
    for (const e of outgoing.get(id)) {
      indegree.set(e.target, indegree.get(e.target) - 1);
      if (indegree.get(e.target) === 0) ready.push(e.target);
    }
  }
  if (sequence.length < reachable.size) {
    for (const id of reachable) {
      if (!sequence.includes(id)) add(id, 'error', 'This step is part of a loop. Loops are not supported: remove one connection.');
    }
  }

  const order = {};
  let step = 0;
  for (const id of sequence) {
    if (byId.get(id).data.kind !== 'trigger') order[id] = (step += 1);
  }

  const issuesByNode = {};
  for (const issue of issues) {
    if (issue.nodeId) (issuesByNode[issue.nodeId] ||= []).push(issue);
  }

  return {
    issues,
    errors: issues.filter((i) => i.level === 'error'),
    warnings: issues.filter((i) => i.level === 'warning'),
    issuesByNode,
    sequence,
    order,
    triggerId: trigger?.id ?? null,
  };
}

/**
 * Run a workflow against an input object.
 * opts.onEvent receives {type:'start', nodeId}, {type:'edges', edgeIds} and {type:'log', log, effect}
 * as the run progresses, so the UI can animate it. Returns the finished run record.
 */
export async function runWorkflow(workflow, input, opts = {}) {
  const { stepDelay = 0, sleep = defaultSleep, now = () => Date.now(), onEvent = () => {} } = opts;
  const startedAt = now();
  const trigger = (workflow.nodes || []).find((n) => n.data?.kind === 'trigger');
  const run = {
    id: uid('run'),
    workflowId: workflow.id,
    workflowName: workflow.name,
    triggerType: trigger?.data?.config?.triggerType ?? null,
    input: clone(input),
    status: 'running',
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: null,
    durationMs: 0,
    logs: [],
    effects: [],
    takenEdges: [],
    issues: [],
    error: null,
    failedNodeId: null,
  };
  const finish = (status, error = null) => {
    run.status = status;
    run.error = error;
    run.finishedAt = new Date(now()).toISOString();
    run.durationMs = now() - startedAt;
    return run;
  };

  if (!workflow.enabled) return finish('blocked', 'This workflow is switched off. Turn it on to run it.');
  if (!isPlainObject(input)) return finish('blocked', 'The input must be a JSON object, for example {"title": "Hello"}.');

  const analysis = analyzeWorkflow(workflow);
  if (analysis.errors.length) {
    run.issues = analysis.errors;
    const n = analysis.errors.length;
    return finish('blocked', `Fix ${n} problem${n === 1 ? '' : 's'} before running.`);
  }

  const { byId, incoming } = indexGraph(workflow);
  const outputs = new Map();
  const status = new Map();
  const branches = new Map();
  const ctx = { now, sleep, uid, workflow: { id: workflow.id, name: workflow.name } };
  let failed = null;

  const pushLog = (log, effect) => {
    run.logs.push(log);
    onEvent({ type: 'log', log, effect });
  };

  for (const nodeId of analysis.sequence) {
    const node = byId.get(nodeId);
    const def = getDef(node.data.kind);
    const config = { ...def.defaults, ...(node.data.config || {}) };
    const base = { nodeId, kind: node.data.kind, label: node.data.label || def.label, step: analysis.order[nodeId] ?? 0 };

    if (failed) {
      status.set(nodeId, 'skipped');
      pushLog({ ...base, status: 'skipped', message: 'Not run because an earlier step failed.' });
      continue;
    }

    let data;
    if (node.data.kind === 'trigger') {
      data = clone(input);
    } else {
      const active = incoming.get(nodeId).filter((e) => {
        if (status.get(e.source) !== 'success') return false;
        const sourceKind = byId.get(e.source).data.kind;
        return sourceKind !== 'condition' || branches.get(e.source) === e.sourceHandle;
      });
      if (!active.length) {
        status.set(nodeId, 'skipped');
        pushLog({ ...base, status: 'skipped', message: 'Skipped: the branch leading here was not taken.' });
        continue;
      }
      data = Object.assign({}, ...active.map((e) => clone(outputs.get(e.source))));
      const edgeIds = active.map((e) => e.id);
      run.takenEdges.push(...edgeIds);
      onEvent({ type: 'edges', edgeIds });
    }

    onEvent({ type: 'start', nodeId });
    if (stepDelay) await sleep(stepDelay);
    const t0 = now();
    try {
      const res = await def.run(data, config, ctx);
      outputs.set(nodeId, res.output);
      status.set(nodeId, 'success');
      if (res.branch) branches.set(nodeId, res.branch);
      if (res.effect) run.effects.push(res.effect);
      pushLog(
        {
          ...base,
          status: 'success',
          input: data,
          output: res.output,
          message: res.message,
          warnings: res.warnings || [],
          branch: res.branch ?? null,
          durationMs: now() - t0,
        },
        res.effect,
      );
    } catch (err) {
      status.set(nodeId, 'error');
      const message = err instanceof StepError ? err.message : `Unexpected error: ${err?.message || err}`;
      pushLog({ ...base, status: 'error', input: data, output: null, message, warnings: [], durationMs: now() - t0 });
      failed = { nodeId, label: base.label, message };
    }
  }

  if (failed) {
    run.failedNodeId = failed.nodeId;
    return finish('failed', `Step "${failed.label}" failed: ${failed.message}`);
  }
  return finish('success');
}
