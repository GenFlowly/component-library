import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { ThinkingRow, responseFields } from './thinking';
import {
  ReaderPart,
  StepTextsById,
  promptText,
  responseText,
  rowTitle,
  lastRound,
  nodeColor,
} from './ThinkingStory';
import StepFields from './StepFields';
import styles from './StepReader.module.scss';

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The text with every match of `find` marked; the current one stands out. */
function Highlighted({
  text,
  find,
  current,
}: {
  text: string;
  find: string;
  current: number;
}) {
  if (!find) return <>{text}</>;
  const parts = text.split(new RegExp(`(${escapeRegExp(find)})`, 'gi'));
  let hit = -1;
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        hit += 1;
        return (
          <mark
            // eslint-disable-next-line react/no-array-index-key
            key={i}
            className={hit === current ? styles.markCurrent : styles.mark}
            data-hit={hit}
          >
            {part}
          </mark>
        );
      })}
    </>
  );
}

export interface StepReaderProps {
  rows: ThinkingRow[];
  rowIndex: number;
  part: ReaderPart;
  texts?: StepTextsById;
  /** The whole texts are still on their way. */
  loading?: boolean;
  onNavigate: (rowIndex: number, part: ReaderPart) => void;
  onClose: () => void;
}

/**
 * A step's prompt or response in full: a pane on the right on desktop, a
 * full-height sheet on a phone. Fields or the raw text, find in text, copy,
 * and previous and next through the run's steps.
 */
export default function StepReader({
  rows,
  rowIndex,
  part,
  texts,
  loading,
  onNavigate,
  onClose,
}: StepReaderProps) {
  const { t } = useTranslation();
  const row = rows[rowIndex];
  const [raw, setRaw] = useState(false);
  const [find, setFind] = useState('');
  const [current, setCurrent] = useState(0);
  const bodyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const text =
    (part === 'prompt' ? promptText(row, texts) : responseText(row, texts)) ??
    '';
  const value = part === 'response' ? responseFields(text, row.fields) : null;
  const showFields = !!value && !raw;
  const hits = useMemo(() => {
    if (!find) return 0;
    return (text.match(new RegExp(escapeRegExp(find), 'gi')) ?? []).length;
  }, [find, text]);

  useEffect(() => {
    setCurrent(0);
  }, [find, rowIndex, part]);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    const el = bodyRef.current?.querySelector(`[data-hit="${current}"]`);
    (el as HTMLElement | null)?.scrollIntoView?.({ block: 'center' });
  }, [current, find]);

  // The run's texts in reading order: each step's prompt, then its response.
  const order = useMemo(
    () =>
      rows.flatMap((r, i) =>
        r.kind === 'memory'
          ? []
          : ([
              promptText(r, texts)
                ? { rowIndex: i, part: 'prompt' as const }
                : null,
              responseText(r, texts)
                ? { rowIndex: i, part: 'response' as const }
                : null,
            ].filter(Boolean) as { rowIndex: number; part: ReaderPart }[])
      ),
    [rows, texts]
  );
  const at = order.findIndex(o => o.rowIndex === rowIndex && o.part === part);
  const prev = at > 0 ? order[at - 1] : null;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;
  const stepNumber = rows.filter(r => r.kind !== 'memory').indexOf(row) + 1;
  const last = lastRound(row);

  const where = [
    t('conversation.activity.reader.stepOf', {
      n: stepNumber,
      count: rows.filter(r => r.kind !== 'memory').length,
    }),
    row.rounds.length > 1 && last.round != null
      ? t('conversation.activity.steps.rounds', { count: last.round })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const reader = (
    <div className={styles.scrim} onClick={onClose} data-testid="step-reader">
      <div
        className={styles.sheet}
        role="dialog"
        aria-modal="true"
        aria-label={`${rowTitle(t, row)} · ${t(`conversation.activity.evidence.${part}`)}`}
        onClick={e => e.stopPropagation()}
        style={{ '--node-color': nodeColor(row) } as React.CSSProperties}
      >
        <div className={styles.grab} aria-hidden="true" />
        <div className={styles.top}>
          <span className={styles.dot} aria-hidden="true" />
          <span className={styles.title}>
            {rowTitle(t, row)} · {t(`conversation.activity.evidence.${part}`)}
          </span>
          <button
            ref={closeRef}
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label={t('conversation.activity.reader.close')}
          >
            <X size={16} />
          </button>
        </div>
        <div className={styles.meta}>{where}</div>
        <div className={styles.switch} role="tablist">
          {(['prompt', 'response'] as const).map(p => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={part === p}
              className={`${styles.tab} ${part === p ? styles.tabOn : ''}`}
              disabled={
                !(p === 'prompt'
                  ? promptText(row, texts)
                  : responseText(row, texts))
              }
              onClick={() => onNavigate(rowIndex, p)}
            >
              {t(`conversation.activity.evidence.${p}`)}
            </button>
          ))}
        </div>
        <div className={styles.tools}>
          {value && (
            <span className={styles.toggle} role="group">
              <button
                type="button"
                className={!raw ? styles.toggleOn : ''}
                aria-pressed={!raw}
                onClick={() => setRaw(false)}
              >
                {t('conversation.activity.reader.fields')}
              </button>
              <button
                type="button"
                className={raw ? styles.toggleOn : ''}
                aria-pressed={raw}
                onClick={() => setRaw(true)}
              >
                {t('conversation.activity.reader.raw')}
              </button>
            </span>
          )}
          <button
            type="button"
            className={styles.copy}
            onClick={() =>
              navigator.clipboard?.writeText(text).catch(() => undefined)
            }
          >
            {t('conversation.activity.reader.copyAll')}
          </button>
        </div>
        {!showFields && (
          <label className={styles.find}>
            <input
              type="search"
              value={find}
              onChange={e => setFind(e.target.value)}
              placeholder={t('conversation.activity.reader.find')}
              aria-label={t('conversation.activity.reader.find')}
              onKeyDown={e => {
                if (e.key === 'Enter' && hits)
                  setCurrent(c =>
                    e.shiftKey ? (c - 1 + hits) % hits : (c + 1) % hits
                  );
              }}
            />
            {find && (
              <span className={styles.hits} data-testid="step-reader-hits">
                {hits
                  ? t('conversation.activity.reader.hits', {
                      n: current + 1,
                      count: hits,
                    })
                  : t('conversation.activity.reader.noHits')}
              </span>
            )}
          </label>
        )}
        <div className={styles.body} ref={bodyRef}>
          {loading && !text ? (
            <p className={styles.muted}>
              {t('conversation.activity.reader.loading')}
            </p>
          ) : showFields && value ? (
            <StepFields value={value} fields={row.fields ?? []} />
          ) : (
            <pre className={styles.text}>
              <Highlighted text={text} find={find} current={current} />
            </pre>
          )}
        </div>
        <div className={styles.foot}>
          <button
            type="button"
            className={styles.nav}
            disabled={!prev}
            onClick={() => prev && onNavigate(prev.rowIndex, prev.part)}
          >
            ‹{' '}
            {prev
              ? rowTitle(t, rows[prev.rowIndex])
              : t('conversation.activity.reader.previous')}
          </button>
          <button
            type="button"
            className={`${styles.nav} ${styles.navNext}`}
            disabled={!next}
            onClick={() => next && onNavigate(next.rowIndex, next.part)}
          >
            {next
              ? rowTitle(t, rows[next.rowIndex])
              : t('conversation.activity.reader.next')}{' '}
            ›
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== 'undefined'
    ? createPortal(reader, document.body)
    : reader;
}
