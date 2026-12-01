/**
 * "What it gives back": an LLM step's output contract, the config's `output`
 * list. Each field is {key, label, type, description?, choices?, fields?,
 * ids?, audit?};
 * the runtime compiles the list to a JSON schema the reply must match and
 * writes each top-level key to state. "Edit as JSON" shows that schema, with
 * each label as the property's `title`, so rows and schema convert both ways.
 */

export type OutputFieldType = 'text' | 'number' | 'list' | 'choice';

export interface OutputField {
  key: string;
  label: string;
  type: OutputFieldType;
  description?: string;
  /** A choice's allowed values. */
  choices?: string[];
  /** A list's item fields; none makes it a list of text. */
  fields?: OutputField[];
  /** A list's item fields the runtime hashes, with the run, into each item's `id`. */
  ids?: string[];
  /** The value is recorded in the step's activity log, for tracing a run. */
  audit?: boolean;
}

export const OUTPUT_FIELD_TYPES: OutputFieldType[] = [
  'text',
  'number',
  'list',
  'choice',
];

type Schema = Record<string, unknown>;

function fieldSchema(field: OutputField): Schema {
  let schema: Schema;
  if (field.type === 'choice') {
    schema = { type: 'string', enum: [...(field.choices ?? [])] };
  } else if (field.type === 'list') {
    schema = {
      type: 'array',
      items: field.fields?.length
        ? fieldsToSchema(field.fields)
        : { type: 'string' },
    };
  } else {
    schema = { type: field.type === 'number' ? 'number' : 'string' };
  }
  return {
    title: field.label,
    ...schema,
    ...(field.description ? { description: field.description } : {}),
    ...runtimeKeys(field),
  };
}

/** `ids` and `audit` are for the runtime, not the model: "x-" keys in the schema. */
function runtimeKeys(field: OutputField): Schema {
  return {
    ...(field.ids?.length ? { 'x-ids': [...field.ids] } : {}),
    ...(field.audit ? { 'x-audit': true } : {}),
  };
}

function runtimeOptions(schema: Schema): Pick<OutputField, 'ids' | 'audit'> {
  const ids = Array.isArray(schema['x-ids'])
    ? (schema['x-ids'] as unknown[]).filter(
        (v): v is string => typeof v === 'string'
      )
    : [];
  return {
    ...(ids.length ? { ids } : {}),
    ...(schema['x-audit'] === true ? { audit: true } : {}),
  };
}

/** The schema the runtime checks replies against, with labels as titles. */
export function fieldsToSchema(fields: OutputField[]): Schema {
  return {
    type: 'object',
    properties: Object.fromEntries(fields.map(f => [f.key, fieldSchema(f)])),
    required: fields.map(f => f.key),
    additionalProperties: false,
  };
}

/** "claims_out" → "Claims out". */
export function labelFromKey(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function isValidKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

/** A key for `label` that the fields at its level don't use yet: "Answer" → "answer". */
export function keyFromLabel(label: string, taken: string[] = []): string {
  let base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base) base = 'field';
  if (/^[0-9]/.test(base)) base = `_${base}`;
  let key = base;
  for (let n = 2; taken.includes(key); n += 1) key = `${base}_${n}`;
  return key;
}

function asObject(value: unknown): Schema | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Schema)
    : null;
}

function schemaToField(key: string, value: unknown): OutputField {
  const schema = asObject(value);
  if (!schema) throw new Error(`"${key}" must be an object.`);
  if (!isValidKey(key)) {
    throw new Error(
      `"${key}" isn't a valid name: use letters, digits and _, not starting with a digit.`
    );
  }
  const label =
    typeof schema.title === 'string' && schema.title.trim()
      ? schema.title.trim()
      : labelFromKey(key);
  const description = {
    ...(typeof schema.description === 'string' && schema.description
      ? { description: schema.description }
      : {}),
    ...runtimeOptions(schema),
  };
  if (Array.isArray(schema.enum)) {
    const choices = schema.enum.filter(
      (c): c is string => typeof c === 'string'
    );
    if (choices.length === 0) throw new Error(`"${key}" needs choices.`);
    return { key, label, type: 'choice', ...description, choices };
  }
  if (schema.type === 'string')
    return { key, label, type: 'text', ...description };
  if (schema.type === 'number' || schema.type === 'integer') {
    return { key, label, type: 'number', ...description };
  }
  if (schema.type === 'array') {
    const items = asObject(schema.items);
    if (!items || items.type === 'string') {
      return { key, label, type: 'list', ...description };
    }
    return {
      key,
      label,
      type: 'list',
      ...description,
      fields: schemaToFields(items),
    };
  }
  throw new Error(
    `"${key}" has type ${JSON.stringify(schema.type)}; use string, number, array, or an enum.`
  );
}

/** The fields an object schema describes; throws with what's wrong. */
export function schemaToFields(value: unknown): OutputField[] {
  const schema = asObject(value);
  if (!schema || schema.type !== 'object') {
    throw new Error('The schema must be an object with "type": "object".');
  }
  const properties = asObject(schema.properties);
  if (!properties || Object.keys(properties).length === 0) {
    throw new Error('The schema needs at least one property.');
  }
  return Object.entries(properties).map(([key, v]) => schemaToField(key, v));
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : undefined;
}

/** The fields a step's config holds; [] when it has no contract. */
export function outputFieldsOf(config: Record<string, unknown>): OutputField[] {
  const read = (value: unknown): OutputField[] =>
    Array.isArray(value)
      ? value.flatMap(item => {
          const f = asObject(item);
          if (!f || typeof f.key !== 'string') return [];
          const type = OUTPUT_FIELD_TYPES.includes(f.type as OutputFieldType)
            ? (f.type as OutputFieldType)
            : 'text';
          const field: OutputField = {
            key: f.key,
            label: typeof f.label === 'string' ? f.label : labelFromKey(f.key),
            type,
          };
          if (typeof f.description === 'string' && f.description) {
            field.description = f.description;
          }
          const choices = stringList(f.choices);
          if (type === 'choice' && choices) field.choices = choices;
          if (type === 'list' && Array.isArray(f.fields) && f.fields.length) {
            field.fields = read(f.fields);
          }
          const ids = stringList(f.ids);
          if (type === 'list' && ids?.length) field.ids = ids;
          if (f.audit === true) field.audit = true;
          return [field];
        })
      : [];
  return read(config.output);
}

export type CreativityId = 'none' | 'low' | 'medium' | 'high';

export interface CreativityPreset {
  id: CreativityId;
  label: string;
  value: number;
}

/** "Creativity" in place of temperature. */
export const CREATIVITY_PRESETS: CreativityPreset[] = [
  { id: 'none', label: 'None · exact', value: 0 },
  { id: 'low', label: 'Low · steady answers', value: 0.2 },
  { id: 'medium', label: 'Medium · varied answers', value: 0.7 },
  { id: 'high', label: 'High · inventive', value: 1 },
];

/** The preset a stored temperature matches; 'custom' for any other number, 'default' for none. */
export function creativityOf(
  temperature: unknown
): CreativityPreset['id'] | 'custom' | 'default' {
  if (typeof temperature !== 'number') return 'default';
  return (
    CREATIVITY_PRESETS.find(p => Math.abs(p.value - temperature) < 1e-9)?.id ??
    'custom'
  );
}
