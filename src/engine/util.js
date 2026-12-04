// Small shared helpers: ids, cloning, path access and {{placeholder}} templates.

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

export function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Read "a.b.c" from an object. Returns undefined when any part is missing. */
export function getPath(obj, path) {
  if (path == null || path === '') return undefined;
  return String(path)
    .split('.')
    .map((k) => k.trim())
    .reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

/** Write "a.b.c" into an object, creating intermediate objects. Mutates and returns obj. */
export function setPath(obj, path, value) {
  const keys = String(path).split('.').map((k) => k.trim());
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (!isPlainObject(cur[keys[i]])) cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
  return obj;
}

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

/** Fill "{{field}}" placeholders from data. Reports placeholders that had no value. */
export function renderTemplate(template, data) {
  const missing = [];
  const text = String(template ?? '').replace(PLACEHOLDER, (_, path) => {
    const v = getPath(data, path);
    if (v === undefined || v === null) {
      missing.push(path);
      return '';
    }
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
  return { text, missing };
}

/** List every field path available in a data object, e.g. ["title", "task.title"]. */
export function listFieldPaths(data, prefix = '', depth = 0) {
  if (!isPlainObject(data) || depth > 2) return [];
  return Object.keys(data).flatMap((key) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return isPlainObject(data[key]) ? [path, ...listFieldPaths(data[key], path, depth + 1)] : [path];
  });
}

export function slugify(text) {
  return (
    String(text ?? '')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'workflow'
  );
}
