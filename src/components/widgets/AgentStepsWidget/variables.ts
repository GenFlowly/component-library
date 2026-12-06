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

/**
 * Run values every template may read that the check doesn't list (the
 * runtime's own state), so they never show as "Not available here".
 */
export const UNLISTED_RUN_VALUES = [
  'query',
  'context',
  'chunks_text',
  'web_context',
  'rewritten_query',
  'customer_id',
  'client',
  'data_type',
  'request_source',
  'query_intent',
  'needs_rewrite',
  'llm_provider',
  'llm_model',
  'request_system_prompt',
  'memories_block',
  'web_search_answer',
  'turn_id',
  'agent_depth',
  'error',
  'loop_pass',
  'item_index',
];

/** Names a step's value can't take: the run's own values. */
export const RESERVED_KEYS = [
  'original_query',
  'current_date',
  'item',
  'generated_response',
  'memories',
  'loop_capped',
  ...UNLISTED_RUN_VALUES,
];

/** A value renamed in the editor since the agent was last checked. */
export interface KeyRename {
  from: string;
  to: string;
  label: string;
}

/** The readable values with the editor's renames applied, until the next check names them. */
export function withRenames(
  readable: ReadableKeys | undefined,
  renames: KeyRename[]
): ReadableKeys | undefined {
  if (!readable || renames.length === 0) return readable;
  const rename = (value: ReadableKey) =>
    renames.reduce(
      (v, r) => (v.key === r.from ? { ...v, key: r.to, label: r.label } : v),
      value
    );
  return Object.fromEntries(
    Object.entries(readable).map(([step, values]) => [step, values.map(rename)])
  );
}

/** The run value that holds the person's message. */
export const INPUT_KEY = 'original_query';

/** The check's values, with the person's message under the agent's own name. */
export function withInputName(
  keys: ReadableKeys | undefined,
  inputName: string | undefined
): ReadableKeys | undefined {
  if (!keys || !inputName) return keys;
  return Object.fromEntries(
    Object.entries(keys).map(([id, values]) => [
      id,
      values.map(v => (v.key === INPUT_KEY ? { ...v, label: inputName } : v)),
    ])
  );
}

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
