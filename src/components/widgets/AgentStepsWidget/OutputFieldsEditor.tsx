import React, { useEffect, useRef, useState } from 'react';
import styles from './OutputFieldsEditor.module.scss';
import { Icon } from '../../common/Icon/Icon';
import { ICONS } from '../../../constants/icons';
import {
  fieldsToSchema,
  keyFromLabel,
  OUTPUT_FIELD_TYPES,
  OutputField,
  OutputFieldType,
  schemaToFields,
} from './outputContract';

export interface OutputFieldsLabels {
  addField: string;
  newField: string;
  editAsJson: string;
  hideJson: string;
  jsonInvalid: string;
  remove: string;
  name: string;
  type: string;
  description: string;
  descriptionPlaceholder: string;
  choices: string;
  choicesPlaceholder: string;
  types: Record<OutputFieldType, string>;
}

export const DEFAULT_OUTPUT_FIELDS_LABELS: OutputFieldsLabels = {
  addField: '+ Add a field',
  newField: 'Field',
  editAsJson: 'Edit as JSON',
  hideJson: 'Hide JSON',
  jsonInvalid: 'Not applied: {problem}',
  remove: 'Remove {name}',
  name: 'Name',
  type: 'Type',
  description: 'Description',
  descriptionPlaceholder: 'What it holds',
  choices: 'Choices',
  choicesPlaceholder: 'Comma-separated, e.g. Training, Web, Unknown',
  types: { text: 'Text', number: 'Number', list: 'List', choice: 'One of' },
};

function omit<K extends keyof OutputField>(
  field: OutputField,
  key: K
): OutputField {
  const copy = { ...field };
  delete copy[key];
  return copy;
}

/**
 * A list's claim ids after its item fields changed: a renamed field's key
 * follows it, a removed one drops out. None left removes `ids`.
 */
function idsAfter(
  field: OutputField,
  inner: OutputField[]
): string[] | undefined {
  if (!field.ids) return undefined;
  const before = field.fields ?? [];
  const renamed = new Map(
    before.length === inner.length
      ? before.map((f, i) => [f.key, inner[i].key] as const)
      : []
  );
  const keys = new Set(inner.map(f => f.key));
  const ids = field.ids.map(k => renamed.get(k) ?? k).filter(k => keys.has(k));
  return ids.length ? ids : undefined;
}

function splitChoices(text: string): string[] {
  return text
    .split(',')
    .map(c => c.trim())
    .filter(Boolean);
}

/** A choice's values as typed: commas and spaces stay while the list is being written. */
function ChoicesInput({
  choices,
  onChange,
  labels,
  testId,
}: {
  choices: string[];
  onChange: (choices: string[]) => void;
  labels: OutputFieldsLabels;
  testId: string;
}) {
  const [draft, setDraft] = useState(choices.join(', '));
  useEffect(() => {
    if (splitChoices(draft).join('\u0000') !== choices.join('\u0000')) {
      setDraft(choices.join(', '));
    }
    // Only an outside change of the choices resets what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices]);
  return (
    <input
      className={styles.input}
      value={draft}
      placeholder={labels.choicesPlaceholder}
      aria-label={labels.choices}
      onChange={e => {
        setDraft(e.target.value);
        onChange(splitChoices(e.target.value));
      }}
      data-testid={testId}
    />
  );
}

/** A field renamed in place: the value it wrote as `from` is now `to`, shown as `label`. */
export interface FieldRename {
  from: string;
  to: string;
  label: string;
}

interface FieldRowsProps {
  fields: OutputField[];
  onChange: (fields: OutputField[], rename?: FieldRename) => void;
  /** Names a field can't take: values the rest of the agent writes. */
  taken?: string[];
  depth: number;
  labels: OutputFieldsLabels;
  testId: string;
  /** Beside "+ Add a field". */
  footer?: React.ReactNode;
}

function FieldRows({
  fields,
  onChange,
  taken = [],
  depth,
  labels,
  testId,
  footer,
}: FieldRowsProps) {
  const update = (index: number, field: OutputField) =>
    onChange(fields.map((f, i) => (i === index ? field : f)));
  // A field's name is what later steps read. While it is typed only its label
  // changes; leaving the field renames the value, so steps reading it follow.
  const editing = useRef<{ label: string; follows: boolean } | null>(null);

  const add = () => {
    const taken = fields.map(f => f.key);
    const names = fields.map(f => f.label);
    let label = labels.newField;
    for (let n = 2; names.includes(label); n += 1)
      label = `${labels.newField} ${n}`;
    onChange([
      ...fields,
      { key: keyFromLabel(label, taken), label, type: 'text' },
    ]);
  };

  return (
    <div className={depth > 0 ? styles.nested : styles.rows}>
      {fields.map((field, index) => {
        const id = `${testId}-${field.key}`;
        const others = fields.filter((_, i) => i !== index).map(f => f.key);
        const followsLabel = field.key === keyFromLabel(field.label, others);
        const setType = (type: OutputFieldType) => {
          const next: OutputField = {
            key: field.key,
            label: field.label,
            type,
            ...(field.description ? { description: field.description } : {}),
            ...(field.audit ? { audit: true } : {}),
          };
          if (type === 'choice') next.choices = field.choices ?? [];
          if (type === 'list' && field.fields) next.fields = field.fields;
          if (type === 'list' && field.ids) next.ids = field.ids;
          update(index, next);
        };
        return (
          <div key={index} className={styles.field} data-testid={id}>
            <div className={styles.row}>
              <input
                className={depth > 0 ? styles.nameInput : styles.tagInput}
                value={field.label}
                aria-label={labels.name}
                title={field.key}
                onFocus={() => {
                  editing.current = {
                    label: field.label,
                    follows: followsLabel,
                  };
                }}
                onChange={e => {
                  const label = e.target.value;
                  update(index, {
                    ...field,
                    label,
                    key:
                      depth > 0 && followsLabel
                        ? keyFromLabel(label, others)
                        : field.key,
                  });
                }}
                onBlur={() => {
                  const before = editing.current;
                  editing.current = null;
                  if (depth > 0 || !before || field.label === before.label)
                    return;
                  if (!field.label.trim()) {
                    update(index, { ...field, label: before.label });
                    return;
                  }
                  const key = before.follows
                    ? keyFromLabel(field.label, [...taken, ...others])
                    : field.key;
                  onChange(
                    fields.map((f, i) => (i === index ? { ...field, key } : f)),
                    { from: field.key, to: key, label: field.label }
                  );
                }}
                data-testid={`${id}-label`}
              />
              <select
                className={styles.select}
                value={field.type}
                aria-label={labels.type}
                onChange={e => setType(e.target.value as OutputFieldType)}
                data-testid={`${id}-type`}
              >
                {OUTPUT_FIELD_TYPES.map(type => (
                  <option key={type} value={type}>
                    {labels.types[type]}
                  </option>
                ))}
              </select>
              <input
                className={styles.description}
                value={field.description ?? ''}
                placeholder={labels.descriptionPlaceholder}
                aria-label={labels.description}
                onChange={e =>
                  update(
                    index,
                    e.target.value
                      ? { ...field, description: e.target.value }
                      : omit(field, 'description')
                  )
                }
                data-testid={`${id}-description`}
              />
              <button
                type="button"
                className={styles.remove}
                aria-label={labels.remove.replace('{name}', field.label)}
                title={labels.remove.replace('{name}', field.label)}
                onClick={() => onChange(fields.filter((_, i) => i !== index))}
                data-testid={`${id}-remove`}
              >
                <Icon src={ICONS.TRASH} size={13} />
              </button>
            </div>
            {field.type === 'choice' && (
              <div className={styles.choices}>
                <span className={styles.choicesLabel}>{labels.choices}</span>
                <ChoicesInput
                  choices={field.choices ?? []}
                  onChange={choices => update(index, { ...field, choices })}
                  labels={labels}
                  testId={`${id}-choices`}
                />
              </div>
            )}
            {field.type === 'list' && (
              <FieldRows
                fields={field.fields ?? []}
                onChange={inner => {
                  const ids = idsAfter(field, inner);
                  const next = inner.length
                    ? { ...field, fields: inner }
                    : omit(field, 'fields');
                  update(index, ids ? { ...next, ids } : omit(next, 'ids'));
                }}
                depth={depth + 1}
                labels={labels}
                testId={id}
              />
            )}
          </div>
        );
      })}
      <div className={styles.footerRow}>
        <button
          type="button"
          className={styles.link}
          onClick={add}
          data-testid={`${testId}-add`}
        >
          {labels.addField}
        </button>
        {footer}
      </div>
    </div>
  );
}

export interface OutputFieldsEditorProps {
  fields: OutputField[];
  /**
   * Called with [] when the last field goes: the step then has no contract.
   * A field renamed in place comes with `rename`, for the steps that read it.
   */
  onChange: (fields: OutputField[], rename?: FieldRename) => void;
  /** Names a field can't take: values the rest of the agent writes. */
  taken?: string[];
  labels?: Partial<OutputFieldsLabels>;
  'data-testid'?: string;
}

/** JSON with object keys sorted, so two field lists compare by content alone. */
function sortedJson(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map(k => [k, v[k]])
        )
      : v
  );
}

const schemaText = (fields: OutputField[]) =>
  fields.length ? JSON.stringify(fieldsToSchema(fields), null, 2) : '';

/** "Response": one row per field; lists hold fields, choices their values; JSON both ways. */
export default function OutputFieldsEditor({
  fields,
  onChange,
  taken,
  labels: labelsProp,
  'data-testid': testId = 'output-fields',
}: OutputFieldsEditorProps): React.ReactElement {
  const labels = { ...DEFAULT_OUTPUT_FIELDS_LABELS, ...labelsProp };
  const [jsonOpen, setJsonOpen] = useState(false);
  const [draft, setDraft] = useState(() => schemaText(fields));
  const [jsonError, setJsonError] = useState<string | null>(null);

  // Rows edited: the JSON follows, unless it already says the same.
  useEffect(() => {
    try {
      const parsed = draft.trim() ? schemaToFields(JSON.parse(draft)) : [];
      if (sortedJson(parsed) === sortedJson(fields)) return;
    } catch {
      if (jsonError) return;
    }
    setDraft(schemaText(fields));
    setJsonError(null);
    // The draft is read, not followed: typing must not reset itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields]);

  const editJson = (text: string) => {
    setDraft(text);
    if (!text.trim()) {
      setJsonError(null);
      onChange([]);
      return;
    }
    try {
      const next = schemaToFields(JSON.parse(text));
      setJsonError(null);
      onChange(next);
    } catch (e) {
      setJsonError((e as Error).message);
    }
  };

  return (
    <div className={styles.editor} data-testid={testId}>
      <FieldRows
        fields={fields}
        onChange={onChange}
        taken={taken}
        depth={0}
        labels={labels}
        testId={`${testId}-field`}
        footer={
          <>
            <span className={styles.spacer} />
            <button
              type="button"
              className={styles.mutedLink}
              aria-expanded={jsonOpen}
              onClick={() => setJsonOpen(o => !o)}
              data-testid={`${testId}-json-toggle`}
            >
              {jsonOpen ? labels.hideJson : labels.editAsJson}
            </button>
          </>
        }
      />
      {jsonOpen && (
        <>
          <textarea
            className={styles.json}
            value={draft}
            spellCheck={false}
            rows={Math.min(18, Math.max(6, draft.split('\n').length))}
            onChange={e => editJson(e.target.value)}
            aria-invalid={Boolean(jsonError)}
            data-testid={`${testId}-json`}
          />
          {jsonError && (
            <span
              className={styles.error}
              role="alert"
              data-testid={`${testId}-json-error`}
            >
              {labels.jsonInvalid.replace('{problem}', jsonError)}
            </span>
          )}
        </>
      )}
    </div>
  );
}
