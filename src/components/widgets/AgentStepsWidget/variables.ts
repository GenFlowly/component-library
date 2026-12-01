/**
 * Variables: the `{key}` and `{item.field}` placeholders in a step's
 * templates, shown as tags. What a step may read, and how each value is
 * named, comes from the server's agent check (`readableKeys`); the client
 * never works out reachability itself.
 */

/** A value a step can read, as the agent check reports it. */
export interface ReadableKey {
  key: string;
  label: string;
  /** The step that writes it; none for the run's own values. */
  sourceStepId?: string | null;
  /** That step's type, or "BUILTIN" for the run's own values. */
  sourceType: string;
  /** An object's or list's fields, e.g. an item's vendor and model. */
  fields?: string[];
}

/** Step id → the values it can read. */
export type ReadableKeys = Record<string, ReadableKey[]>;

export type TemplatePart =
  { kind: 'text'; text: string } | { kind: 'variable'; key: string };

/**
 * `{key}` and `{a.b}`, as the runtime fills them. A `{{name}}` request
 * variable and the `{?key}…{/key}` section markers stay text.
 */
const PLACEHOLDER = /(?<!\{)\{(\w+(?:\.\w+)*)\}(?!\})/g;

export function parseTemplate(text: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let last = 0;
  for (const match of Array.from(text.matchAll(PLACEHOLDER))) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ kind: 'text', text: text.slice(last, at) });
    parts.push({ kind: 'variable', key: match[1] });
    last = at + match[0].length;
  }
  if (last < text.length) parts.push({ kind: 'text', text: text.slice(last) });
  return parts;
}

export function serializeTemplate(parts: TemplatePart[]): string {
  return parts.map(p => (p.kind === 'text' ? p.text : `{${p.key}}`)).join('');
}

function humanize(key: string): string {
  const words = key.replace(/_/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

/** An item field that names the item: "Name" in "Use which part". */
const NAME_FIELDS = ['vendor', 'name'];

/** How "Use which part" names a field. */
export function partLabel(field: string): string {
  return NAME_FIELDS.includes(field) ? 'Name' : humanize(field);
}

/** Where a placeholder's value comes from; undefined when the step can't read it. */
export function sourceOf(
  key: string,
  readable: ReadableKey[]
): ReadableKey | undefined {
  const head = key.split('.')[0];
  return readable.find(r => r.key === head);
}

export function isReadable(key: string, readable: ReadableKey[]): boolean {
  return Boolean(sourceOf(key, readable));
}

/**
 * The tag's name: the value's label, then the part ("Item › Model"). The
 * part that names the item reads as the item itself.
 */
export function variableLabel(key: string, known: ReadableKey[]): string {
  const [head, ...rest] = key.split('.');
  const base = known.find(r => r.key === head)?.label ?? humanize(head);
  if (rest.length === 0) return base;
  const part = rest.join('.');
  if (NAME_FIELDS.includes(part)) return base;
  return `${base} › ${rest.map(humanize).join(' › ')}`;
}

export interface VariablePart {
  /** The placeholder's key with this part, e.g. "item.vendor". */
  key: string;
  label: string;
}

/** "Use which part": each field of the value, then Everything; none for a plain value. */
export function partsOf(key: string, known: ReadableKey[]): VariablePart[] {
  const head = key.split('.')[0];
  const fields = known.find(r => r.key === head)?.fields ?? [];
  if (fields.length === 0) return [];
  return [
    ...fields
      .filter(f => !f.includes('.'))
      .map(f => ({ key: `${head}.${f}`, label: partLabel(f) })),
    { key: head, label: 'Everything' },
  ];
}

/** Puts `key` in place of the `index`th placeholder. */
export function replaceVariable(
  text: string,
  index: number,
  key: string | null
): string {
  let seen = -1;
  return serializeTemplate(
    parseTemplate(text).flatMap<TemplatePart>(part => {
      if (part.kind !== 'variable') return [part];
      seen += 1;
      if (seen !== index) return [part];
      return key === null ? [] : [{ kind: 'variable', key }];
    })
  );
}

export interface VariableGroup {
  /** The step that writes these values; null for the run's own. */
  sourceStepId: string | null;
  sourceType: string;
  values: ReadableKey[];
}

/** Values grouped by the step that writes them, in the order the check lists them. */
export function groupBySource(values: ReadableKey[]): VariableGroup[] {
  const groups: VariableGroup[] = [];
  values.forEach(value => {
    const id = value.sourceStepId ?? null;
    let group = groups.find(g => g.sourceStepId === id);
    if (!group) {
      group = { sourceStepId: id, sourceType: value.sourceType, values: [] };
      groups.push(group);
    }
    group.values.push(value);
  });
  return groups;
}

/**
 * Values other steps can read but this one can't: they come later in the
 * flow. Read off the check's lists, so nothing is recomputed here.
 */
export function laterValues(
  stepId: string,
  readableKeys: ReadableKeys
): ReadableKey[] {
  const own = new Set((readableKeys[stepId] ?? []).map(r => r.key));
  const later: ReadableKey[] = [];
  Object.entries(readableKeys).forEach(([id, values]) => {
    if (id === stepId) return;
    values.forEach(value => {
      if (
        !own.has(value.key) &&
        value.key !== 'item' &&
        value.sourceStepId !== stepId &&
        !later.some(l => l.key === value.key)
      ) {
        later.push(value);
      }
    });
  });
  return later;
}
