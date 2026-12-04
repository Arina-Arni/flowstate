// Step definitions: the trigger plus every built-in action.
// Each definition knows its form fields, how to summarise and validate its config,
// and how to run against the data handed to it. Actions are sandboxed: they only
// transform data or emit in-app effects (tasks, notifications). No code execution,
// no network calls, no credentials.

import { SAMPLE_SETS } from './samples.js';
import { clone, getPath, setPath, renderTemplate, isPlainObject } from './util.js';

export class StepError extends Error {}

const required = (config, key, label) => (String(config[key] ?? '').trim() ? [] : [`${label} is required.`]);

function missingWarnings(missing) {
  return [...new Set(missing)].map((m) => `Placeholder {{${m}}} has no value in the input, so it was left blank.`);
}

function fieldNotFound(field, data) {
  const available = isPlainObject(data) ? Object.keys(data) : [];
  const hint = available.length ? ` Available fields: ${available.join(', ')}.` : '';
  return new StepError(`Field "${field}" was not found in the input.${hint}`);
}

export const FORMAT_OPS = {
  uppercase: { label: 'UPPERCASE', fn: (s) => s.toUpperCase() },
  lowercase: { label: 'lowercase', fn: (s) => s.toLowerCase() },
  titlecase: {
    label: 'Title Case (and tidy spaces)',
    fn: (s) =>
      s
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .replace(/(^|[\s\-_/(])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase()),
  },
  trim: { label: 'Trim extra spaces', fn: (s) => s.trim().replace(/\s+/g, ' ') },
  slugify: {
    label: 'slug-ify',
    fn: (s) =>
      s
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
  },
  prefix: { label: 'Add prefix', needsValue: true, fn: (s, v) => `${v}${s}` },
  suffix: { label: 'Add suffix', needsValue: true, fn: (s, v) => `${s}${v}` },
  truncate: {
    label: 'Shorten to N characters',
    needsValue: true,
    fn: (s, v) => {
      const n = parseInt(v, 10);
      return s.length > n ? `${s.slice(0, n).trimEnd()}…` : s;
    },
  },
};

const norm = (v) => String(v ?? '').trim().toLowerCase();
const isNumeric = (v) => v !== '' && v !== null && v !== undefined && !Number.isNaN(Number(v));

export const OPERATORS = {
  equals: {
    label: 'equals',
    needsValue: true,
    test: (a, b) => (isNumeric(a) && isNumeric(b) ? Number(a) === Number(b) : norm(a) === norm(b)),
  },
  not_equals: {
    label: 'does not equal',
    needsValue: true,
    test: (a, b) => !OPERATORS.equals.test(a, b),
  },
  contains: {
    label: 'contains',
    needsValue: true,
    test: (a, b) => (Array.isArray(a) ? a.some((x) => norm(x) === norm(b)) : norm(a).includes(norm(b))),
  },
  not_contains: {
    label: 'does not contain',
    needsValue: true,
    test: (a, b) => !OPERATORS.contains.test(a, b),
  },
  greater_than: { label: 'is greater than', needsValue: true, numeric: true, test: (a, b) => Number(a) > Number(b) },
  less_than: { label: 'is less than', needsValue: true, numeric: true, test: (a, b) => Number(a) < Number(b) },
  is_empty: {
    label: 'is empty',
    test: (a) => a == null || String(a).trim() === '' || (Array.isArray(a) && a.length === 0),
  },
  is_not_empty: { label: 'is not empty', test: (a) => !OPERATORS.is_empty.test(a) },
};

const options = (obj) => Object.entries(obj).map(([value, def]) => [value, def.label]);

export const STEP_DEFS = {
  trigger: {
    kind: 'trigger',
    label: 'Trigger',
    icon: '⚡',
    color: '#6d4aff',
    category: 'trigger',
    description: 'Starts the workflow and hands it the input data.',
    defaults: { triggerType: 'manual', sampleSet: 'notes' },
    fields: [
      {
        key: 'triggerType',
        label: 'Starts when',
        type: 'select',
        options: [
          ['manual', 'Manual run: I click Run'],
          ['sample_record', 'A new sample record arrives'],
        ],
      },
      {
        key: 'sampleSet',
        label: 'Record source',
        type: 'select',
        options: Object.entries(SAMPLE_SETS).map(([k, v]) => [k, v.label]),
        showIf: (c) => c.triggerType === 'sample_record',
      },
    ],
    summary: (c) =>
      c.triggerType === 'sample_record' ? `New record in ${SAMPLE_SETS[c.sampleSet]?.label ?? '?'}` : 'Manual run',
    validate: (c) => {
      const errors = [];
      if (!['manual', 'sample_record'].includes(c.triggerType)) errors.push('Choose what starts this workflow.');
      if (c.triggerType === 'sample_record' && !SAMPLE_SETS[c.sampleSet]) errors.push('Choose a record source.');
      return errors;
    },
    run: (data, c) => {
      const n = Object.keys(data).length;
      const message =
        c.triggerType === 'sample_record'
          ? `New record arrived from ${SAMPLE_SETS[c.sampleSet].label} (${n} fields)`
          : `Started manually with ${n} input field${n === 1 ? '' : 's'}`;
      return { output: clone(data), message };
    },
  },

  format_text: {
    kind: 'format_text',
    label: 'Format text',
    icon: '✏️',
    color: '#0ea5e9',
    category: 'action',
    description: 'Clean up or reshape a text field.',
    defaults: { field: 'title', operation: 'titlecase', value: '', outputField: '' },
    fields: [
      { key: 'field', label: 'Text field', type: 'field', placeholder: 'title' },
      { key: 'operation', label: 'Operation', type: 'select', options: options(FORMAT_OPS) },
      {
        key: 'value',
        label: 'Value',
        type: 'text',
        placeholder: 'e.g. [TODO]  or  40',
        showIf: (c) => FORMAT_OPS[c.operation]?.needsValue,
      },
      {
        key: 'outputField',
        label: 'Save result to (optional)',
        type: 'text',
        placeholder: 'Leave empty to overwrite the same field',
      },
    ],
    summary: (c) => {
      const op = FORMAT_OPS[c.operation];
      const extra = op?.needsValue && c.value ? ` "${c.value}"` : '';
      const target = c.outputField ? ` → ${c.outputField}` : '';
      return `${c.field || '?'}: ${op?.label ?? '?'}${extra}${target}`;
    },
    validate: (c) => {
      const errors = required(c, 'field', 'Text field');
      const op = FORMAT_OPS[c.operation];
      if (!op) errors.push('Choose an operation.');
      else if (op.needsValue && !String(c.value ?? '').length) errors.push(`"${op.label}" needs a value.`);
      if (c.operation === 'truncate' && !(parseInt(c.value, 10) > 0)) errors.push('Length must be a number above 0.');
      return errors;
    },
    run: (data, c) => {
      const current = getPath(data, c.field);
      if (current === undefined) throw fieldNotFound(c.field, data);
      if (isPlainObject(current) || Array.isArray(current)) {
        throw new StepError(`Field "${c.field}" holds a list or object, not text.`);
      }
      const before = String(current);
      const after = FORMAT_OPS[c.operation].fn(before, c.value ?? '');
      const target = String(c.outputField ?? '').trim() || c.field;
      const output = setPath(clone(data), target, after);
      return { output, message: `${target}: "${before}" → "${after}"` };
    },
  },

  set_field: {
    kind: 'set_field',
    label: 'Set field',
    icon: '🧩',
    color: '#14b8a6',
    category: 'action',
    description: 'Add or overwrite a field, using {{placeholders}} from the input.',
    defaults: { field: 'stage', value: '', valueType: 'text' },
    fields: [
      { key: 'field', label: 'Field name', type: 'text', placeholder: 'stage' },
      { key: 'value', label: 'Value', type: 'template', placeholder: 'e.g. {{name}} from {{company}}' },
      {
        key: 'valueType',
        label: 'Store as',
        type: 'select',
        options: [
          ['text', 'Text'],
          ['number', 'Number'],
        ],
      },
    ],
    summary: (c) => `${c.field || '?'} = ${c.value ? `"${c.value}"` : '(empty)'}`,
    validate: (c) => {
      const errors = required(c, 'field', 'Field name');
      if (c.field && !/^[\w.]+$/.test(String(c.field).trim())) {
        errors.push('Field name can only use letters, numbers, _ and dots.');
      }
      return errors;
    },
    run: (data, c) => {
      const { text, missing } = renderTemplate(c.value, data);
      let value = text;
      if (c.valueType === 'number') {
        if (!isNumeric(text.trim())) throw new StepError(`"${text}" is not a number, so it cannot be stored as a number.`);
        value = Number(text.trim());
      }
      const output = setPath(clone(data), c.field.trim(), value);
      return { output, message: `Set ${c.field.trim()} = ${JSON.stringify(value)}`, warnings: missingWarnings(missing) };
    },
  },

  condition: {
    kind: 'condition',
    label: 'If / else',
    icon: '🔀',
    color: '#f59e0b',
    category: 'logic',
    description: 'Send the data down the Yes or No branch.',
    defaults: { field: '', operator: 'equals', value: '' },
    fields: [
      { key: 'field', label: 'If field', type: 'field', placeholder: 'plan' },
      { key: 'operator', label: 'Condition', type: 'select', options: options(OPERATORS) },
      {
        key: 'value',
        label: 'Value',
        type: 'text',
        placeholder: 'pro',
        showIf: (c) => OPERATORS[c.operator]?.needsValue,
      },
    ],
    summary: (c) => {
      const op = OPERATORS[c.operator];
      return `${c.field || '?'} ${op?.label ?? '?'}${op?.needsValue ? ` "${c.value ?? ''}"` : ''}`;
    },
    validate: (c) => {
      const errors = required(c, 'field', 'Field');
      const op = OPERATORS[c.operator];
      if (!op) errors.push('Choose a condition.');
      else if (op.needsValue && !String(c.value ?? '').trim()) errors.push('Enter a value to compare with.');
      else if (op.numeric && !isNumeric(String(c.value).trim())) errors.push(`"${op.label}" needs a number.`);
      return errors;
    },
    run: (data, c) => {
      const op = OPERATORS[c.operator];
      const actual = getPath(data, c.field);
      const warnings = actual === undefined ? [`Field "${c.field}" is not in the input, so it was treated as empty.`] : [];
      if (op.numeric && !isNumeric(actual)) {
        if (actual === undefined) throw fieldNotFound(c.field, data);
        throw new StepError(`"${c.field}" is ${JSON.stringify(actual)}, which is not a number.`);
      }
      const result = op.test(actual, c.value);
      const shown = actual === undefined ? 'empty' : JSON.stringify(actual);
      return {
        output: clone(data),
        branch: result ? 'true' : 'false',
        message: `${c.field} is ${shown}, so "${op.label}${op.needsValue ? ` ${c.value}` : ''}" is ${result ? 'true → Yes' : 'false → No'}`,
        warnings,
      };
    },
  },

  create_task: {
    kind: 'create_task',
    label: 'Create task',
    icon: '✅',
    color: '#22c55e',
    category: 'action',
    description: 'Add a task to the in-app task list.',
    defaults: { title: '{{title}}', notes: '', priority: 'medium', dueInDays: 1 },
    fields: [
      { key: 'title', label: 'Task title', type: 'template', placeholder: 'Follow up: {{title}}' },
      { key: 'notes', label: 'Notes (optional)', type: 'template', placeholder: '{{body}}' },
      {
        key: 'priority',
        label: 'Priority',
        type: 'select',
        options: [
          ['low', 'Low'],
          ['medium', 'Medium'],
          ['high', 'High'],
        ],
      },
      { key: 'dueInDays', label: 'Due in (days)', type: 'number', min: 0, max: 365 },
    ],
    summary: (c) => `"${c.title || '?'}" · ${c.priority} · due in ${c.dueInDays ?? 0}d`,
    validate: (c) => {
      const errors = required(c, 'title', 'Task title');
      const d = Number(c.dueInDays);
      if (!Number.isInteger(d) || d < 0 || d > 365) errors.push('Due in (days) must be a whole number from 0 to 365.');
      if (!['low', 'medium', 'high'].includes(c.priority)) errors.push('Choose a priority.');
      return errors;
    },
    run: (data, c, ctx) => {
      const title = renderTemplate(c.title, data);
      const notes = renderTemplate(c.notes, data);
      if (!title.text.trim()) {
        throw new StepError(
          title.missing.length
            ? `Task title came out empty: the input has no ${title.missing.map((m) => `"${m}"`).join(', ')} field.`
            : 'Task title came out empty.',
        );
      }
      const due = new Date(ctx.now());
      due.setDate(due.getDate() + Number(c.dueInDays || 0));
      const task = {
        id: ctx.uid('task'),
        title: title.text.trim(),
        notes: notes.text.trim(),
        priority: c.priority,
        due: due.toISOString().slice(0, 10),
        done: false,
        createdAt: new Date(ctx.now()).toISOString(),
        workflowId: ctx.workflow.id,
        workflowName: ctx.workflow.name,
      };
      const output = { ...clone(data), task: { id: task.id, title: task.title, priority: task.priority, due: task.due } };
      return {
        output,
        message: `Created task "${task.title}" (${task.priority} priority, due ${task.due})`,
        warnings: missingWarnings([...title.missing, ...notes.missing]),
        effect: { type: 'task', task },
      };
    },
  },

  notify: {
    kind: 'notify',
    label: 'Show notification',
    icon: '🔔',
    color: '#ec4899',
    category: 'action',
    description: 'Pop up an in-app notification.',
    defaults: { message: '', level: 'info' },
    fields: [
      { key: 'message', label: 'Message', type: 'template', placeholder: 'New task: {{task.title}}' },
      {
        key: 'level',
        label: 'Style',
        type: 'select',
        options: [
          ['info', 'Info'],
          ['success', 'Success'],
          ['warning', 'Warning'],
        ],
      },
    ],
    summary: (c) => (c.message ? `"${c.message}"` : '(no message yet)'),
    validate: (c) => required(c, 'message', 'Message'),
    run: (data, c, ctx) => {
      const { text, missing } = renderTemplate(c.message, data);
      if (!text.trim()) throw new StepError('Notification message came out empty.');
      const notification = {
        id: ctx.uid('note'),
        level: c.level || 'info',
        message: text.trim(),
        workflowName: ctx.workflow.name,
        at: new Date(ctx.now()).toISOString(),
      };
      return {
        output: clone(data),
        message: `Notified: "${notification.message}"`,
        warnings: missingWarnings(missing),
        effect: { type: 'notification', notification },
      };
    },
  },

  delay: {
    kind: 'delay',
    label: 'Wait',
    icon: '⏱️',
    color: '#64748b',
    category: 'logic',
    description: 'Pause before the next step (capped at 10 seconds in this demo).',
    defaults: { seconds: 1 },
    fields: [{ key: 'seconds', label: 'Seconds', type: 'number', min: 0, max: 10 }],
    summary: (c) => `Wait ${c.seconds ?? 0}s`,
    validate: (c) => {
      const s = Number(c.seconds);
      return Number.isFinite(s) && s >= 0 && s <= 10 ? [] : ['Seconds must be between 0 and 10.'];
    },
    run: async (data, c, ctx) => {
      await ctx.sleep(Number(c.seconds) * 1000);
      return { output: clone(data), message: `Waited ${Number(c.seconds)}s` };
    },
  },
};

/** Actions offered in the palette, in display order. */
export const PALETTE = ['format_text', 'set_field', 'condition', 'create_task', 'notify', 'delay'];

export function getDef(kind) {
  return STEP_DEFS[kind];
}
