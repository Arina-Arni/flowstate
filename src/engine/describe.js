// "Describe it": turn a plain-English sentence into a workflow.
// Rule-based and fully offline: no AI service, no API key. It recognises a trigger,
// the six built-in actions and one If / otherwise split, and reports anything it
// could not understand instead of guessing silently.

import { getDef } from './actions.js';
import { SAMPLE_SETS } from './samples.js';
import { makeEdge, makeNode, makeWorkflow } from './templates.js';

export const EXAMPLES = [
  'When a new note arrives, clean up the title, create a task due tomorrow and notify me',
  'When someone signs up, if the plan is pro create a high priority task to call them and send a success alert, otherwise mark them as nurture',
  'When a new order comes in, if the amount is over 100 uppercase the customer name and alert me, otherwise wait 2 seconds',
];

const SET_INFO = {
  notes: {
    fields: ['title', 'body', 'author', 'priority'],
    main: 'title',
    task: 'Follow up: {{title}}',
    notify: 'New note: {{title}}',
  },
  signups: {
    fields: ['name', 'email', 'company', 'plan', 'seats'],
    main: 'name',
    task: 'Call {{name}} at {{company}}',
    notify: 'New signup: {{name}} ({{plan}} plan)',
  },
  orders: {
    fields: ['orderId', 'customer', 'amount', 'currency', 'status'],
    main: 'customer',
    task: 'Check order {{orderId}}',
    notify: 'Order {{orderId}} from {{customer}}: {{amount}} {{currency}}',
  },
};

const FIELD_SYNONYMS = {
  price: 'amount',
  total: 'amount',
  cost: 'amount',
  value: 'amount',
  'order id': 'orderId',
  order: 'orderId',
  client: 'customer',
  buyer: 'customer',
  heading: 'title',
  subject: 'title',
  text: 'body',
  content: 'body',
  description: 'body',
  owner: 'author',
  writer: 'author',
  tier: 'plan',
  subscription: 'plan',
  users: 'seats',
  licenses: 'seats',
  state: 'status',
  mail: 'email',
};

const QUOTE_MARK = /\u0000(\d+)\u0000/;
const QUOTE_MARKS = /\u0000(\d+)\u0000/g;

/** Replace quoted text with markers so punctuation inside quotes does not split clauses. */
function protectQuotes(text) {
  const quotes = [];
  const keep = (value) => {
    quotes.push(value);
    return `\u0000${quotes.length - 1}\u0000`;
  };
  const t = text
    .replace(/"([^"]*)"|“([^”]*)”/g, (m, a, b) => keep(a ?? b))
    .replace(/(^|\s)'([^']+)'(?=\s|$|[,.;!?])/g, (m, pre, a) => pre + keep(a));
  return { t, quotes };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function resolveField(phrase, set) {
  const info = SET_INFO[set];
  const p = ` ${phrase.toLowerCase().replace(/[^\w\s.]/g, ' ').replace(/\s+/g, ' ')} `;
  const has = (word) => new RegExp(`\\s${word.toLowerCase()}\\s`).test(p);
  const direct = info.fields.find(has);
  if (direct) return direct;
  for (const [syn, field] of Object.entries(FIELD_SYNONYMS)) {
    if (has(syn) && info.fields.includes(field)) return field;
  }
  if (has('name')) return info.main;
  return null;
}

function detectSet(text) {
  if (/sign(s|ed)?[\s-]?up|signup|regist|new (user|lead|customer)|\blead/i.test(text)) return 'signups';
  if (/order|purchase|payment|\bsale|\bbuys|checkout/i.test(text)) return 'orders';
  if (/note|meeting|memo|idea/i.test(text)) return 'notes';
  return null;
}

function parseCondition(clause, set, unquote) {
  const s = clause.replace(/^(?:but\s+)?(?:only\s+)?if\s+/i, '');
  const OPS = [
    [/\b(?:is not empty|isn't empty|is set|has a value|exists)\b/i, 'is_not_empty'],
    [/\b(?:is empty|is blank|is missing)\b/i, 'is_empty'],
    [/\b(?:is greater than|is more than|is over|is above|is bigger than|greater than|more than|over|above|exceeds)\b|>/i, 'greater_than'],
    [/\b(?:is less than|is under|is below|is smaller than|less than|under|below)\b|</i, 'less_than'],
    [/\b(?:does not contain|doesn't contain)\b/i, 'not_contains'],
    [/\b(?:contains|includes|mentions)\b/i, 'contains'],
    [/\b(?:is not|isn't|does not equal|doesn't equal)\b|!=/i, 'not_equals'],
    [/\b(?:equals|is equal to|is)\b|==?/i, 'equals'],
  ];
  // Pick the operator that appears first; on a tie, the longest phrase ("is over" beats "is").
  let best = null;
  for (const [re, op] of OPS) {
    const m = s.match(re);
    if (m && (!best || m.index < best.index || (m.index === best.index && m[0].length > best.len))) {
      best = { index: m.index, len: m[0].length, op };
    }
  }
  if (!best) return null;

  const fieldPhrase = s.slice(0, best.index).trim();
  let after = s.slice(best.index + best.len).trim();
  const field =
    resolveField(fieldPhrase, set) ||
    fieldPhrase
      .replace(/\b(the|its|their|a|an)\b/gi, '')
      .trim()
      .split(/\s+/)
      .pop() ||
    SET_INFO[set].main;

  let value = '';
  const needsValue = !['is_empty', 'is_not_empty'].includes(best.op);
  if (needsValue) {
    // The value is a quoted phrase, a number (optionally with $) or a single word.
    const quotedValue = after.match(/^\u0000\d+\u0000/);
    const plain = after.match(/^\$?([-+]?\d+(?:\.\d+)?)|^([\w@.-]+)/);
    if (quotedValue) {
      value = unquote(quotedValue[0]);
      after = after.slice(quotedValue[0].length);
    } else if (plain) {
      value = plain[1] ?? plain[2];
      after = after.slice(plain[0].length);
    } else {
      return null;
    }
  }
  return {
    config: { field, operator: best.op, value },
    remainder: after.replace(/^[\s,:]*(then\b)?\s*/i, '').trim(),
  };
}

function parseAction(clause, { set, hasTask, unquote }) {
  const info = SET_INFO[set];
  const c = clause.trim();
  const quoted = c.match(QUOTE_MARK) ? unquote(c.match(QUOTE_MARK)[0]) : null;
  const lower = c.replace(QUOTE_MARKS, ' ').toLowerCase();

  if (/\b(wait|pause|delay|sleep)\b/.test(lower)) {
    const m = lower.match(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|s\b|minutes?|mins?)?/);
    const seconds = m ? Math.min(Number(m[1]) * (/^min/.test(m[2] || '') ? 60 : 1), 10) : 2;
    return { kind: 'delay', config: { seconds } };
  }

  if (/\b(task|to-?do|reminder|remind|follow[\s-]?up|ticket)\b/.test(lower)) {
    const priority = /\b(urgent|high|important|asap|critical)\b/.test(lower) ? 'high' : /\blow\b/.test(lower) ? 'low' : 'medium';
    let dueInDays = 1;
    const days = lower.match(/\bin (\d+) days?\b/);
    if (days) dueInDays = Math.min(Number(days[1]), 365);
    else if (/\btoday\b|\bnow\b/.test(lower)) dueInDays = 0;
    else if (/\bnext week\b/.test(lower)) dueInDays = 7;
    let title = quoted;
    if (!title) {
      const stripped = lower
        .replace(/\b(due\s+)?(in \d+ days?|tomorrow|today|next week|now)\b/g, ' ')
        .replace(/\b(with\s+)?(a\s+)?(urgent|high|important|asap|critical|low|medium)(\s+priority)?\b/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const m = stripped.match(/\b(?:to|remind me to)\s+([a-z].*)$/);
      if (m) {
        title = cap(
          m[1].replace(/\b(them|him|her|it|this person|the customer|the user|the lead|the person|they)\b/g, `{{${info.main}}}`),
        );
        if (!title.includes('{{')) title = `${title}: {{${info.main}}}`;
      }
    }
    return { kind: 'create_task', config: { title: title || info.task, notes: '', priority, dueInDays } };
  }

  if (/\b(notify|notification|alert|tell me|let me know|ping|message|toast|announce|email|slack|sms|text me|show)\b/.test(lower)) {
    const level = /\b(success|good news|celebrate)\b/.test(lower) ? 'success' : /\b(warn|warning|alert|urgent)\b/.test(lower) ? 'warning' : 'info';
    return { kind: 'notify', config: { message: quoted || (hasTask ? 'Task created: {{task.title}}' : info.notify), level } };
  }

  let m = c.match(/\bset\s+(?:the\s+)?([\w.]+)\s+(?:to|=|as)\s+(.+)$/i);
  if (m) {
    const value = m[2].match(QUOTE_MARK) ? unquote(m[2].match(QUOTE_MARK)[0]) : m[2].trim();
    return { kind: 'set_field', config: { field: resolveField(m[1], set) || m[1], value, valueType: 'text' } };
  }
  m = c.match(/\b(?:mark|flag|tag|label)\b.*?\bas\s+(.+)$/i);
  if (m) {
    const value = m[1].match(QUOTE_MARK) ? unquote(m[1].match(QUOTE_MARK)[0]) : m[1].trim();
    return { kind: 'set_field', config: { field: 'status', value, valueType: 'text' } };
  }
  m = c.match(/\bmove\b.*?\bto\s+(?:the\s+)?(.+?)(?:\s+(?:list|stage|column))?$/i);
  if (m) return { kind: 'set_field', config: { field: 'stage', value: m[1].trim(), valueType: 'text' } };

  const FORMAT = [
    [/\b(upper ?case|caps|shout)\b/, 'uppercase'],
    [/\blower ?case\b/, 'lowercase'],
    [/\bslug/, 'slugify'],
    [/\b(shorten|truncate)\b/, 'truncate'],
    [/\b(prefix|in front)\b/, 'prefix'],
    [/\b(suffix|append|at the end)\b/, 'suffix'],
    [/\btrim\b/, 'trim'],
    [/\b(capitali[sz]e|title ?case|clean|tidy|fix|format|neaten)\b/, 'titlecase'],
  ];
  const fmt = FORMAT.find(([re]) => re.test(lower));
  if (fmt) {
    const operation = fmt[1];
    let value = '';
    if (operation === 'truncate') value = lower.match(/(\d+)/)?.[1] || '40';
    if (operation === 'prefix' || operation === 'suffix') {
      if (!quoted) return null;
      value = operation === 'prefix' ? `${quoted} ` : ` ${quoted}`;
    }
    const field = resolveField(lower, set) || info.main;
    return { kind: 'format_text', config: { field, operation, value, outputField: '' } };
  }
  return null;
}

/**
 * Build a workflow from a sentence.
 * Returns { ok, workflow, understood: [{text, icon, branch}], skipped: [text], error }.
 */
export function describeToWorkflow(input) {
  const text = String(input ?? '').trim();
  if (!text) return { ok: false, error: 'Describe what should happen, for example one of the examples below.', understood: [], skipped: [] };

  const { t, quotes } = protectQuotes(text);
  const unquote = (marker) => quotes[Number(marker.replace(/\u0000/g, ''))] ?? '';
  const restore = (s) => s.replace(QUOTE_MARKS, (_, i) => `"${quotes[i]}"`);

  let clauses = t
    .split(
      /\s*(?:[,;]|\.(?=\s|$)|->|→|\band then\b|\bthen\b|\band\b|\bafterwards\b|\bafter that\b|\bfinally\b|\balso\b)\s*|\s+(?=(?:otherwise|else)\b)|\s+(?=(?:but\s+)?(?:only\s+)?if\b)/i,
    )
    .map((s) => (s || '').trim())
    .filter((s) => s && !/^(but|so|please|and|me|it)$/i.test(s));

  // Trigger
  let triggerConfig = { triggerType: 'manual' };
  let set = detectSet(text) || 'notes';
  const first = clauses[0] || '';
  const looksLikeTrigger =
    /^(when|whenever|every time|each time|once|on|for every|for each|after)\b/i.test(first) ||
    /\b(arrives?|comes in|is (created|added|received|placed)|signs up|new)\b/i.test(first);
  if (looksLikeTrigger && !/^(?:but\s+)?(?:only\s+)?if\b/i.test(first)) {
    clauses = clauses.slice(1);
    const s = detectSet(first);
    if (s) set = s;
    if (!/manual|click|button|on demand|press/i.test(first) && s) {
      triggerConfig = { triggerType: 'sample_record', sampleSet: s };
    }
  }

  // Steps
  const steps = [];
  const skipped = [];
  let branch = 'main';
  let hasCondition = false;
  const taskIn = { main: false, yes: false, no: false };

  for (const clause of clauses) {
    let c = clause;
    if (/^(otherwise|else|if not)\b/i.test(c)) {
      if (!hasCondition) {
        skipped.push(`${restore(clause)} (there is no "if" before it)`);
        continue;
      }
      branch = 'no';
      c = c.replace(/^(otherwise|else|if not)\b[\s,:]*/i, '').trim();
      if (!c) continue;
    }
    if (/^(?:but\s+)?(?:only\s+)?if\b/i.test(c)) {
      if (hasCondition) {
        skipped.push(`${restore(clause)} (only one if/otherwise per sentence)`);
        continue;
      }
      const cond = parseCondition(c, set, unquote);
      if (!cond) {
        skipped.push(restore(clause));
        continue;
      }
      steps.push({ kind: 'condition', config: cond.config, branch });
      hasCondition = true;
      taskIn.yes = taskIn.main;
      taskIn.no = taskIn.main;
      branch = 'yes';
      c = cond.remainder;
      if (!c) continue;
    }
    const action = parseAction(c, { set, hasTask: taskIn[branch], unquote });
    if (!action) {
      skipped.push(restore(clause));
      continue;
    }
    if (action.kind === 'create_task') taskIn[branch] = true;
    steps.push({ ...action, branch });
  }

  const actionCount = steps.filter((s) => s.kind !== 'condition').length;
  if (!actionCount) {
    return {
      ok: false,
      error: 'I could not find any actions in that. Try words like "create a task", "notify me", "uppercase the title" or "wait 2 seconds".',
      understood: [],
      skipped,
    };
  }

  // Layout: a straight line, splitting left (Yes) and right (No) after the If step.
  const trigger = makeNode('trigger', { x: 0, y: 0 }, triggerConfig);
  const nodes = [trigger];
  const edges = [];
  const tails = { main: { id: trigger.id, handle: null, x: 0, y: 0 } };
  for (const step of steps) {
    const tail = tails[step.branch];
    const y = tail.y + (tail.handle ? 180 : 160);
    const node = makeNode(step.kind, { x: tail.x, y }, step.config);
    nodes.push(node);
    edges.push(makeEdge(tail.id, node.id, tail.handle));
    if (step.kind === 'condition') {
      tails.yes = { id: node.id, handle: 'true', x: tail.x - 180, y };
      tails.no = { id: node.id, handle: 'false', x: tail.x + 180, y };
    } else {
      tails[step.branch] = { id: node.id, handle: null, x: tail.x, y };
    }
  }

  const triggerDef = getDef('trigger');
  const understood = [
    { text: `Trigger: ${triggerDef.summary({ ...triggerDef.defaults, ...triggerConfig })}`, icon: triggerDef.icon, branch: 'main' },
    ...steps.map((s) => {
      const def = getDef(s.kind);
      const prefix = s.branch === 'yes' ? 'If yes → ' : s.branch === 'no' ? 'Otherwise → ' : '';
      const label = s.kind === 'condition' ? 'If' : def.label;
      return { text: `${prefix}${label}: ${def.summary({ ...def.defaults, ...s.config })}`, icon: def.icon, branch: s.branch };
    }),
  ];

  const name = text.length > 48 ? `${text.slice(0, 46).trimEnd()}…` : text;
  const workflow = makeWorkflow({
    name: cap(name),
    description: text,
    nodes,
    edges,
    testInput: SAMPLE_SETS[set].records[0],
  });
  return { ok: true, workflow, understood, skipped };
}
