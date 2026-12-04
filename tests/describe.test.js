import test from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, describeToWorkflow } from '../src/engine/describe.js';
import { analyzeWorkflow, runWorkflow } from '../src/engine/engine.js';
import { getSampleRecord } from '../src/engine/samples.js';

const fast = { sleep: async () => {} };
const kinds = (wf) => wf.nodes.map((n) => n.data.kind);

test('example 1: note → format → task → notify, runs successfully', async () => {
  const r = describeToWorkflow(EXAMPLES[0]);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.skipped, []);
  assert.deepEqual(kinds(r.workflow), ['trigger', 'format_text', 'create_task', 'notify']);
  assert.equal(analyzeWorkflow(r.workflow).errors.length, 0);
  const run = await runWorkflow(r.workflow, getSampleRecord('notes', 0), fast);
  assert.equal(run.status, 'success', run.error);
  assert.equal(run.effects[1].notification.message, 'Task created: Follow up: Weekly Team Sync: Launch Plan');
});

test('example 2: signup with if/otherwise takes both branches correctly', async () => {
  const r = describeToWorkflow(EXAMPLES[1]);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.skipped, []);
  assert.deepEqual(kinds(r.workflow), ['trigger', 'condition', 'create_task', 'notify', 'set_field']);
  const task = r.workflow.nodes.find((n) => n.data.kind === 'create_task').data.config;
  assert.equal(task.priority, 'high');
  assert.equal(task.title, 'Call {{name}}');

  const pro = await runWorkflow(r.workflow, getSampleRecord('signups', 0), fast);
  assert.equal(pro.status, 'success', pro.error);
  assert.equal(pro.effects[0].task.title, 'Call Ayesha Rahman');

  const free = await runWorkflow(r.workflow, getSampleRecord('signups', 1), fast);
  assert.equal(free.status, 'success', free.error);
  assert.equal(free.effects.length, 0);
  assert.equal(free.logs.find((l) => l.kind === 'set_field').output.status, 'nurture');
});

test('example 3: order amount check with uppercase and a wait on the other branch', async () => {
  const r = describeToWorkflow(EXAMPLES[2]);
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.skipped, []);
  const cond = r.workflow.nodes.find((n) => n.data.kind === 'condition').data.config;
  assert.deepEqual(cond, { field: 'amount', operator: 'greater_than', value: '100' });
  const run = await runWorkflow(r.workflow, getSampleRecord('orders', 0), fast);
  assert.equal(run.status, 'success', run.error);
  assert.equal(run.effects[0].notification.message, 'Order A-1042 from KARIM HASAN: 249.99 USD');
});

test('quoted text, manual trigger and things it cannot understand', () => {
  const r = describeToWorkflow('Set stage to "needs review, urgent", then notify me "Done!" and order pizza');
  assert.ok(r.ok, r.error);
  assert.equal(r.workflow.nodes[0].data.config.triggerType, 'manual');
  const set = r.workflow.nodes.find((n) => n.data.kind === 'set_field').data.config;
  assert.equal(set.value, 'needs review, urgent');
  assert.equal(r.workflow.nodes.find((n) => n.data.kind === 'notify').data.config.message, 'Done!');
  assert.deepEqual(r.skipped, ['order pizza']);

  const none = describeToWorkflow('make me a sandwich');
  assert.equal(none.ok, false);
  assert.match(none.error, /could not find any actions/);
});
