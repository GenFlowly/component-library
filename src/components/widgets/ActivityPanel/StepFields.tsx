import React, { ReactNode } from 'react';
import { ActivityOutputField } from './activity.models';
import { withoutIds } from './thinking';
import styles from './Thinking.module.scss';

type Value = Record<string, unknown>;

const isRecord = (value: unknown): value is Value =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** "atomic_claims" → "Atomic claims", for a field the node didn't label. */
export function labelFromKey(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Keys in the order the node lists its fields, then any it wrote unlisted. */
function keysOf(value: Value, fields: ActivityOutputField[]): string[] {
  const listed = fields.map(f => f.key).filter(key => key in value);
  return [...listed, ...Object.keys(value).filter(k => !listed.includes(k))];
}

function scalar(value: unknown): ReactNode {
  if (value === null || value === undefined || value === '')
    return <span className={styles.empty}>—</span>;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(value);
  return JSON.stringify(value);
}

/** What one item of a list says: its main text, then its other fields as a quiet line. */
function ListItem({
  item,
  fields,
}: {
  item: unknown;
  fields: ActivityOutputField[];
}) {
  if (!isRecord(item)) return <>{scalar(item)}</>;
  // The node's declared fields only: a run adds its own keys (ids) to items.
  const keys = (
    fields.length
      ? fields.map(f => f.key).filter(k => k in item)
      : keysOf(item, fields)
  ).filter(k => k !== 'id');
  // What the item says: its first text that is more than a short label.
  const texts = keys.filter(
    k =>
      typeof item[k] === 'string' &&
      (fields.find(f => f.key === k)?.type ?? 'text') === 'text'
  );
  const textKey =
    texts.find(k => (item[k] as string).length > 20) ??
    texts.reduce<string | undefined>(
      (best, k) =>
        !best || (item[k] as string).length > (item[best] as string).length
          ? k
          : best,
      undefined
    );
  const byKey = new Map(fields.map(f => [f.key, f]));
  const main = textKey ? String(item[textKey]) : '';
  const facts = keys
    .filter(k => k !== textKey && item[k] !== null && item[k] !== '')
    .map(k => {
      const v = item[k];
      const shown = withoutIds(
        Array.isArray(v)
          ? v
              .map(x => (typeof x === 'string' ? x : JSON.stringify(x)))
              .join(', ')
          : typeof v === 'string'
            ? v
            : JSON.stringify(v)
      );
      return shown && shown !== main
        ? `${byKey.get(k)?.label || labelFromKey(k)}: ${shown}`
        : '';
    })
    .filter(Boolean);
  return (
    <>
      {textKey ? String(item[textKey]) : null}
      {facts.length > 0 && (
        <span className={styles.itemFacts}>{facts.join(' · ')}</span>
      )}
    </>
  );
}

function FieldValue({
  value,
  field,
  limit,
}: {
  value: unknown;
  field?: ActivityOutputField;
  limit?: number;
}) {
  if (field?.type === 'choice' && field.choices?.length) {
    return (
      <span className={styles.choices}>
        {field.choices.map(choice => (
          <span
            key={choice}
            className={`${styles.choice} ${String(value) === choice ? styles.choicePicked : ''}`}
            aria-current={String(value) === choice ? 'true' : undefined}
          >
            {choice}
          </span>
        ))}
      </span>
    );
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return <span className={styles.empty}>—</span>;
    const shown = limit ? value.slice(0, limit) : value;
    return (
      <ol className={styles.items}>
        {shown.map((item, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <li key={i}>
            <ListItem item={item} fields={field?.fields ?? []} />
          </li>
        ))}
      </ol>
    );
  }
  if (isRecord(value)) {
    return (
      <StepFields value={value} fields={field?.fields ?? []} limit={limit} />
    );
  }
  return <p className={styles.fieldValue}>{scalar(value)}</p>;
}

/**
 * A step's response under the field names its node declares, never as JSON:
 * text as prose, a list as numbered items, a choice as its choices with the
 * picked one marked.
 */
export default function StepFields({
  value,
  fields,
  limit,
  onMore,
  moreLabel,
}: {
  value: Value;
  fields: ActivityOutputField[];
  /** Show at most this many items of a list, with a link for the rest. */
  limit?: number;
  onMore?: () => void;
  moreLabel?: (hidden: number) => string;
}) {
  const byKey = new Map(fields.map(f => [f.key, f]));
  return (
    <dl className={styles.fields}>
      {keysOf(value, fields).map(key => {
        const field = byKey.get(key);
        const v = value[key];
        const hidden =
          limit && Array.isArray(v) && v.length > limit ? v.length - limit : 0;
        return (
          <div key={key} className={styles.field}>
            <dt className={styles.fieldName}>
              {field?.label || labelFromKey(key)}
            </dt>
            <dd style={{ margin: 0 }}>
              <FieldValue value={v} field={field} limit={limit} />
              {hidden > 0 && onMore && moreLabel && (
                <button type="button" className={styles.link} onClick={onMore}>
                  {moreLabel(hidden)}
                </button>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
