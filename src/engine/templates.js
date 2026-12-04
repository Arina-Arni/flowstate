// Factories for nodes, edges and workflows, plus the ready-made templates.

import { getDef } from './actions.js';
import { SAMPLE_SETS } from './samples.js';
import { uid } from './util.js';

export function makeNode(kind, position, config = {}, label) {
  const def = getDef(kind);
  return {
    id: uid(kind === 'trigger' ? 'trigger' : 'step'),
    type: 'step',
    position: { ...position },
    deletable: kind !== 'trigger',
    data: { kind, ...(label ? { label } : {}), config: { ...def.defaults, ...config } },
  };
}

export function makeEdge(source, target, sourceHandle = null) {
  const branch = sourceHandle === 'true' ? 'Yes' : sourceHandle === 'false' ? 'No' : null;
  return {
    id: uid('edge'),
    source,
    target,
    sourceHandle,
    type: 'smoothstep',
    markerEnd: { type: 'arrowclosed' },
    ...(branch ? { label: branch, className: `edge-${branch.toLowerCase()}` } : {}),
  };
}

export function makeWorkflow({ name, description = '', nodes, edges = [], testInput = {}, sampleIndex = 0 }) {
  const t = new Date().toISOString();
  return {
    id: uid('wf'),
    name,
    description,
    enabled: true,
    testInput: JSON.stringify(testInput, null, 2),
    sampleIndex,
    nodes,
    edges,
    createdAt: t,
    updatedAt: t,
  };
}

export function blankWorkflow() {
  return makeWorkflow({
    name: 'Untitled workflow',
    description: '',
    nodes: [makeNode('trigger', { x: 0, y: 0 }, { triggerType: 'manual' })],
    testInput: { title: 'my first note', body: 'Write anything here.', priority: 'high' },
  });
}

function noteToTask() {
  const trigger = makeNode('trigger', { x: 0, y: 0 }, { triggerType: 'manual' });
  const format = makeNode('format_text', { x: 0, y: 160 }, { field: 'title', operation: 'titlecase' }, 'Clean up the title');
  const task = makeNode(
    'create_task',
    { x: 0, y: 320 },
    { title: 'Follow up: {{title}}', notes: '{{body}}', priority: 'medium', dueInDays: 2 },
  );
  const notify = makeNode('notify', { x: 0, y: 480 }, { message: 'Task created: {{task.title}}', level: 'success' });
  return makeWorkflow({
    name: 'Meeting note → Task',
    description: 'Takes a new note, tidies its title and turns it into a follow-up task.',
    nodes: [trigger, format, task, notify],
    edges: [makeEdge(trigger.id, format.id), makeEdge(format.id, task.id), makeEdge(task.id, notify.id)],
    testInput: SAMPLE_SETS.notes.records[0],
  });
}

function leadTriage() {
  const trigger = makeNode('trigger', { x: 0, y: 0 }, { triggerType: 'sample_record', sampleSet: 'signups' });
  const check = makeNode('condition', { x: 0, y: 160 }, { field: 'plan', operator: 'equals', value: 'pro' }, 'Is it a Pro plan?');
  const call = makeNode(
    'create_task',
    { x: -180, y: 340 },
    { title: 'Call {{name}} at {{company}}', notes: '{{seats}} seats · {{email}}', priority: 'high', dueInDays: 1 },
    'Book a sales call',
  );
  const hot = makeNode('notify', { x: -180, y: 500 }, { message: 'Hot lead: {{name}} ({{seats}} seats)', level: 'success' });
  const nurture = makeNode('set_field', { x: 180, y: 340 }, { field: 'stage', value: 'nurture' }, 'Mark as nurture');
  const info = makeNode('notify', { x: 180, y: 500 }, { message: '{{name}} moved to the {{stage}} list', level: 'info' });
  return makeWorkflow({
    name: 'New signup triage',
    description: 'Pro signups get a sales call task; everyone else goes to the nurture list.',
    nodes: [trigger, check, call, hot, nurture, info],
    edges: [
      makeEdge(trigger.id, check.id),
      makeEdge(check.id, call.id, 'true'),
      makeEdge(call.id, hot.id),
      makeEdge(check.id, nurture.id, 'false'),
      makeEdge(nurture.id, info.id),
    ],
  });
}

function brokenOrderAlert() {
  const trigger = makeNode('trigger', { x: 0, y: 0 }, { triggerType: 'sample_record', sampleSet: 'orders' });
  const big = makeNode('condition', { x: 0, y: 160 }, { field: 'amount', operator: 'greater_than', value: '100' }, 'Big order?');
  const shout = makeNode(
    'format_text',
    { x: -180, y: 340 },
    { field: 'customerName', operation: 'uppercase', outputField: 'vip' },
    'Shout the customer name',
  );
  const alert = makeNode(
    'notify',
    { x: -180, y: 500 },
    { message: 'Big order {{orderId}} from {{vip}}: ${{amount}}', level: 'warning' },
  );
  const small = makeNode('notify', { x: 180, y: 340 }, { message: '', level: 'info' }, 'Log small order');
  return makeWorkflow({
    name: 'Big order alert (needs fixing)',
    description: 'Deliberately broken for the demo: fill in the empty message, run it, then fix the wrong field name.',
    nodes: [trigger, big, shout, alert, small],
    edges: [
      makeEdge(trigger.id, big.id),
      makeEdge(big.id, shout.id, 'true'),
      makeEdge(shout.id, alert.id),
      makeEdge(big.id, small.id, 'false'),
    ],
  });
}

export const TEMPLATES = [
  { id: 'note-to-task', name: 'Meeting note → Task', blurb: 'Manual trigger, format text, create task, notify.', build: noteToTask },
  { id: 'lead-triage', name: 'New signup triage', blurb: 'Sample records with an If/else branch.', build: leadTriage },
  { id: 'broken-order', name: 'Big order alert (broken)', blurb: 'Has two bugs to find and fix.', build: brokenOrderAlert },
];
