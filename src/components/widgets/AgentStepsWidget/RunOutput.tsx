import React, { ReactNode } from 'react';
import styles from './RunOutput.module.scss';
import type { OutputField } from './outputContract';

export interface RunOutputProps {
  /** What the step gave back: its fields as JSON, or its text. */
  text: string;
  /** The step's response fields, for their names; none for a text step. */
  fields: OutputField[];
  /** The output's whole length, when `text` is only its start. */
  chars?: number;
  labels: { runGaveBack: string; runOutputCut: string };
  'data-testid'?: string;
}

type Value = Record<string, unknown>;

const isRecord = (value: unknown): value is Value =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The step's fields, when its output is a JSON object; null for text. */
function fieldsOf(text: string): Value | null {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

/** Keys in the order the step lists its fields, then any it gave back unlisted. */
function keysOf(value: Value, fields: OutputField[]): string[] {
  const listed = fields.map(f => f.key).filter(key => key in value);
  return [...listed, ...Object.keys(value).filter(k => !listed.includes(k))];
}

function scalar(value: unknown): ReactNode {
  if (value === null || value === undefined || value === '')
    return <span className={styles.empty}>—</span>;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function FieldList({
  value,
  fields,
  inline,
}: {
  value: Value;
  fields: OutputField[];
  inline?: boolean;
}) {
  const byKey = new Map(fields.map(f => [f.key, f]));
  return (
    <dl className={inline ? styles.itemFields : styles.fields}>
      {keysOf(value, fields).map(key => (
        <div key={key} className={inline ? styles.itemField : styles.field}>
          <dt className={styles.label}>{byKey.get(key)?.label || key}</dt>
          <dd className={styles.value}>
            <FieldValue
              value={value[key]}
              fields={byKey.get(key)?.fields ?? []}
            />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FieldValue({
  value,
  fields,
}: {
  value: unknown;
  fields: OutputField[];
}) {
  if (Array.isArray(value)) {
    if (value.length === 0) return <>{scalar(null)}</>;
    return (
      <ol className={styles.items}>
        {value.map((item, i) => (
          <li key={i} className={styles.item}>
            {isRecord(item) ? (
              <FieldList value={item} fields={fields} inline />
            ) : (
              scalar(item)
            )}
          </li>
        ))}
      </ol>
    );
  }
  if (isRecord(value))
    return <FieldList value={value} fields={fields} inline />;
  return <>{scalar(value)}</>;
}

/** What a step gave back, with no frame: its fields under their names, or its text. */
export function RunOutputValue({
  text,
  fields,
  chars,
  cutLabel,
}: Pick<RunOutputProps, 'text' | 'fields' | 'chars'> & {
  /** "The first {shown} of {chars} characters". */
  cutLabel: string;
}) {
  const value = fieldsOf(text);
  return (
    <>
      {value ? (
        <FieldList value={value} fields={fields} />
      ) : (
        <p className={styles.text}>{text}</p>
      )}
      {chars != null && chars > text.length && (
        <div className={styles.cut}>
          {fill(cutLabel, {
            shown: text.length.toLocaleString(),
            chars: chars.toLocaleString(),
          })}
        </div>
      )}
    </>
  );
}

/** A step's output in a test run: its fields under their names, or its text. */
export default function RunOutput({
  text,
  fields,
  chars,
  labels,
  'data-testid': testId,
}: RunOutputProps) {
  return (
    <div className={styles.output} data-testid={testId}>
      <div className={styles.caption}>{labels.runGaveBack}</div>
      <RunOutputValue
        text={text}
        fields={fields}
        chars={chars}
        cutLabel={labels.runOutputCut}
      />
    </div>
  );
}
