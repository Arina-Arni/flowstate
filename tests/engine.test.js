import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWorkflow, runWorkflow } from '../src/engine/engine.js';
import { TEMPLATES, makeEdge, makeNode, makeWorkflow } from '../src/engine/templates.js';
import { exportWorkflow, importWorkflow } from '../src/engine/storage.js';
import { getSampleRecord } from '../src/engine/samples.js';

const fast = { sleep: async () => {} };
const build = (id) => TEMPLATES.find((t) => t.id === id).build();

test('note → task template runs end to end', async () => {
  const wf = build('note-to-task');
  const run = await runWorkflow(wf, JSON.parse(wf.testInput), fast);
  assert.equal(run.status, 'success', run.error);
  assert.equal(run.logs.length, 4);
  assert.deepEqual(run.logs.map((l) => l.status), ['success', 'success', 'success', 'success']);
  const task = run.effects.find((e) => e.type === 'task').task;
  assert.equal(task.title, 'Follow up: Weekly Team Sync: Launch Plan');
  const note = run.effects.find((e) => e.type === 'notification').notification;
  assert.equal(note.message, 'Task created: Follow up: Weekly Team Sync: Launch Plan');
});

test('if/else takes the Yes branch for a pro signup and skips the No branch', async () => {
  const wf = build('lead-triage');
  const run = await runWorkflow(wf, getSampleRecord('signups', 0), fast);
  assert.equal(run.status, 'success', run.error);
  const byLabel = Object.fromEntries(run.logs.map((l) => [l.label, l.status]));
  assert.equal(byLabel['Book a sales call'], 'success');
  assert.equal(byLabel['Mark as nurture'], 'skipped');
  assert.equal(run.effects.filter((e) => e.type === 'task').length, 1);
});

test('if/else takes the No branch for a free signup', async () => {
  const wf = build('lead-triage');
  const run = await runWorkflow(wf, getSampleRecord('signups', 1), fast);
  assert.equal(run.status, 'success', run.error);
  assert.equal(run.effects.filter((e) => e.type === 'task').length, 0);
  const note = run.effects.find((e) => e.type === 'notification').notification;
  assert.equal(note.message, 'Tom Becker moved to the nurture list');
});

test('broken template is blocked by validation, then fails at runtime with a helpful message', async () => {
  const wf = build('broken-order');
  const blocked = await runWorkflow(wf, getSampleRecord('orders', 0), fast);
  assert.equal(blocked.status, 'blocked');
  assert.match(blocked.issues[0].message, /Message is required/);

  const small = wf.nodes.find((n) => n.data.label === 'Log small order');
  small.data.config.message = 'Small order {{orderId}}';
  const failed = await runWorkflow(wf, getSampleRecord('orders', 0), fast);
  assert.equal(failed.status, 'failed');
  assert.match(failed.error, /Field "customerName" was not found.*customer/);
  assert.equal(failed.logs.at(-1).status, 'skipped');

  const shout = wf.nodes.find((n) => n.data.kind === 'format_text');
  shout.data.config.field = 'customer';
  const fixed = await runWorkflow(wf, getSampleRecord('orders', 0), fast);
  assert.equal(fixed.status, 'success', fixed.error);
  assert.equal(fixed.effects[0].notification.message, 'Big order A-1042 from KARIM HASAN: $249.99');
});

test('loops, missing trigger links and disabled workflows are reported', async () => {
  const t = makeNode('trigger', { x: 0, y: 0 });
  const a = makeNode('set_field', { x: 0, y: 100 }, { field: 'x', value: '1' });
  const b = makeNode('set_field', { x: 0, y: 200 }, { field: 'y', value: '2' });
  const loose = makeNode('notify', { x: 300, y: 0 }, { message: 'hi' });
  const wf = makeWorkflow({
    name: 'loop',
    nodes: [t, a, b, loose],
    edges: [makeEdge(t.id, a.id), makeEdge(a.id, b.id), makeEdge(b.id, a.id)],
  });
  const analysis = analyzeWorkflow(wf);
  assert.ok(analysis.errors.some((i) => /loop/.test(i.message)));
  assert.ok(analysis.warnings.some((i) => i.nodeId === loose.id));

  const off = { ...build('note-to-task'), enabled: false };
  const run = await runWorkflow(off, {}, fast);
  assert.equal(run.status, 'blocked');
  assert.match(run.error, /switched off/);
});

test('export then import gives a working copy with fresh ids', async () => {
  const wf = build('lead-triage');
  const copy = importWorkflow(JSON.stringify(exportWorkflow(wf)));
  assert.notEqual(copy.id, wf.id);
  assert.equal(copy.nodes.length, wf.nodes.length);
  assert.ok(copy.nodes.every((n) => !wf.nodes.some((o) => o.id === n.id)));
  const run = await runWorkflow(copy, getSampleRecord('signups', 2), fast);
  assert.equal(run.status, 'success', run.error);
  assert.throws(() => importWorkflow('{"hello": 1}'), /not a FlowState workflow/);
  assert.throws(() => importWorkflow('nope'), /not valid JSON/);
});
