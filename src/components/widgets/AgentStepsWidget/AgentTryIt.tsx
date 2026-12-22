import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import PillButton from '../../common/PillButton/PillButton';
import { ICONS } from '../../../constants/icons';
import ActivityPanel from '../ActivityPanel/ActivityPanel';
import type { ActivityEvent } from '../ActivityPanel/activity.models';
import { formatDuration } from '../ActivityPanel/activity.format';
import type { WebSource } from '../ConversationWidget/conversation.models';
import styles from './AgentTryIt.module.scss';

export type TryItRunStatus = 'running' | 'done' | 'stopped' | 'failed';

/** One test run of the agent. */
export interface TryItRun {
  id: string;
  /** 1-based, as its chip names it. */
  number: number;
  status: TryItRunStatus;
  /** When it started (epoch ms), for "just now". */
  startedAt: number;
  durationMs: number | null;
  /** Its activity log, in stream order. */
  events: ActivityEvent[];
  /** The sources the answer cites. */
  sources?: WebSource[];
  stopReason?: string | null;
  /** Why it failed, for the person. */
  error?: string | null;
  /** What was asked. */
  question?: string;
  /** Under the question: the agent version it ran, the model, the cost. */
  detail?: string;
  /** The agent changed since this run. */
  editedSince?: boolean;
}

export interface TryItLabels {
  title: string;
  placeholder: string;
  note: string;
  run: string;
  stop: string;
  chip: string;
  chipRunning: string;
  chipStopped: string;
  chipFailed: string;
  runTitle: string;
  justNow: string;
  minutesAgo: string;
  testRun: string;
  runsTitle: string;
  runsCount: string;
  runName: string;
  rowDone: string;
  rowRunning: string;
  rowStopped: string;
  rowFailed: string;
  editedSince: string;
  compare: string;
  compareHint: string;
  compareTicked: string;
  compareCancel: string;
  deleteRun: string;
  moreRuns: string;
  deleteAllConfirm: string;
  deleteAllConfirmOne: string;
  deleteAll: string;
  cancel: string;
}

export const DEFAULT_TRY_IT_LABELS: TryItLabels = {
  title: 'Try it',
  placeholder: 'Ask what a person would ask this agent',
  note: 'Test run · runs your draft (the committed version when you have none) on your AI keys · counts in usage, kept with the agent until you delete it, not saved to chats, not learned into memory.',
  run: 'Run',
  stop: 'Stop',
  chip: 'Run {n} · {time}',
  chipRunning: 'Run {n} · running',
  chipStopped: 'Run {n} · stopped',
  chipFailed: 'Run {n} · failed',
  runTitle: 'Run {n} · {when}',
  justNow: 'just now',
  minutesAgo: '{count} min ago',
  testRun: 'test run',
  runsTitle: 'Runs',
  runsCount: '{count}, kept until deleted',
  runName: 'Run {n}',
  rowDone: '{time}',
  rowRunning: 'running',
  rowStopped: 'stopped · {time}',
  rowFailed: 'failed',
  editedSince: 'edited since',
  compare: 'Compare',
  compareHint: 'Tick two runs to compare',
  compareTicked: '{a} and {b} ticked',
  compareCancel: 'Cancel',
  deleteRun: 'Delete {run}',
  moreRuns: 'More',
  deleteAllConfirm: 'Delete all {count} runs?',
  deleteAllConfirmOne: 'Delete 1 run?',
  deleteAll: 'Delete all',
  cancel: 'Cancel',
};

export interface AgentTryItProps {
  prompt: string;
  onPromptChange: (prompt: string) => void;
  onRun: () => void;
  onStop: () => void;
  /** Oldest first. */
  runs: TryItRun[];
  shownRunId: string | null;
  onShowRun: (id: string) => void;
  /**
   * What the shown run waits on (the chat's request dock), in the question
   * box's place until it's answered or the run is stopped.
   */
  replyBox?: ReactNode;
  /** Why Run is off (e.g. the agent isn't saved yet); null when it's on. */
  disabledReason?: string | null;
  /** For "just now"; defaults to the time of rendering. */
  now?: number;
  /** Puts the cursor in the question when the pane first shows. */
  autoFocus?: boolean;
  labels?: Partial<TryItLabels>;
  /** Adds a trash button to each finished run. */
  onDeleteRun?: (id: string) => void;
  /** Adds Delete all to the runs' menu. */
  onDeleteAll?: () => void;
  /** Adds Compare: tick two runs, and they're compared side by side. */
  onCompare?: (ids: [string, string]) => void;
  'data-testid'?: string;
}

function fill(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (text, [key, value]) => text.split(`{${key}}`).join(String(value)),
    template
  );
}

/**
 * The agent editor's Try it pane: ask the saved agent a question and watch
 * the run in the chat's thinking panel, without a conversation, memory or
 * usage. Each run gets a chip; the chosen run is the one the panel (and the
 * Steps view) shows. A run waiting on the person shows what it asks in the
 * question box's place.
 */
export default function AgentTryIt({
  prompt,
  onPromptChange,
  onRun,
  onStop,
  runs,
  shownRunId,
  onShowRun,
  replyBox,
  disabledReason,
  now,
  autoFocus,
  labels: labelsProp,
  onDeleteRun,
  onDeleteAll,
  onCompare,
  'data-testid': testId = 'agent-try-it',
}: AgentTryItProps) {
  const [picking, setPicking] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [confirmingDeleteAll, setConfirmingDeleteAll] = useState(false);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (autoFocus) promptRef.current?.focus();
    // Only when the pane first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const labels = useMemo(
    () => ({ ...DEFAULT_TRY_IT_LABELS, ...labelsProp }),
    [labelsProp]
  );
  const running = runs.some(r => r.status === 'running');
  const shown = runs.find(r => r.id === shownRunId);
  const runName = (run: TryItRun) => fill(labels.runName, { n: run.number });
  const rowChip = (run: TryItRun) => {
    const time = formatDuration(run.durationMs) || '–';
    if (run.status === 'running') return labels.rowRunning;
    if (run.status === 'stopped') return fill(labels.rowStopped, { time });
    if (run.status === 'failed') return labels.rowFailed;
    return fill(labels.rowDone, { time });
  };
  const newestFirst = [...runs].sort((a, b) => b.startedAt - a.startedAt);
  const finished = runs.filter(r => r.status !== 'running');
  const tick = (id: string) =>
    setTicked(current =>
      current.includes(id)
        ? current.filter(t => t !== id)
        : [...current, id].slice(-2)
    );
  const stopPicking = () => {
    setPicking(false);
    setTicked([]);
  };
  const tickedRuns = ticked
    .map(id => runs.find(r => r.id === id))
    .filter((r): r is TryItRun => !!r);
  const when = (run: TryItRun) => {
    const minutes = Math.floor(((now ?? Date.now()) - run.startedAt) / 60000);
    return minutes < 1
      ? labels.justNow
      : fill(labels.minutesAgo, { count: minutes });
  };

  return (
    <div className={styles.pane} data-testid={testId}>
      <section className={styles.card} aria-label={labels.title}>
        <div className={styles.head}>
          <Icon src={ICONS.SEND} size={14} className={styles.headIcon} />
          <span className={styles.headTitle}>
            {labels.title}
            <InfoTip text={labels.note} data-testid={`${testId}-info`} />
          </span>
        </div>
        {replyBox ? (
          <div className={`${styles.body} ${styles.reply}`}>{replyBox}</div>
        ) : (
          <form
            className={styles.body}
            onSubmit={e => {
              e.preventDefault();
              if (!running && prompt.trim() && !disabledReason) onRun();
            }}
          >
            <textarea
              ref={promptRef}
              className={styles.prompt}
              value={prompt}
              rows={2}
              placeholder={labels.placeholder}
              aria-label={labels.placeholder}
              onChange={e => onPromptChange(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              data-testid={`${testId}-prompt`}
            />
            <div className={styles.runRow}>
              <p className={styles.note}>{disabledReason}</p>
              {running ? (
                <PillButton
                  label={labels.stop}
                  variant="secondary"
                  size="sm"
                  className={styles.runButton}
                  onClick={onStop}
                  data-testid={`${testId}-stop`}
                />
              ) : (
                <PillButton
                  label={labels.run}
                  size="sm"
                  type="submit"
                  className={styles.runButton}
                  disabled={!prompt.trim() || !!disabledReason}
                  data-testid={`${testId}-run`}
                />
              )}
            </div>
          </form>
        )}
      </section>

      {runs.length > 0 && (
        <section
          className={styles.card}
          aria-label={labels.runsTitle}
          data-testid={`${testId}-runs`}
        >
          <div className={styles.head}>
            <Icon
              src={ICONS.REFRESH_ICON}
              size={14}
              className={styles.headIcon}
            />
            <span className={styles.headTitle}>
              {labels.runsTitle}
              <span className={styles.runsCount}>
                {fill(labels.runsCount, { count: runs.length })}
              </span>
            </span>
            {onCompare && !picking && finished.length >= 2 && (
              <PillButton
                label={labels.compare}
                variant="secondary"
                size="sm"
                className={styles.runButton}
                onClick={() => setPicking(true)}
                data-testid={`${testId}-compare`}
              />
            )}
            {onDeleteAll && !picking && (
              <button
                type="button"
                className={styles.iconButton}
                aria-label={labels.moreRuns}
                title={labels.moreRuns}
                onClick={() => setConfirmingDeleteAll(open => !open)}
                data-testid={`${testId}-more`}
              >
                <Icon src={ICONS.MORE_VERTICAL} size={14} />
              </button>
            )}
          </div>
          {confirmingDeleteAll && onDeleteAll && (
            <div
              className={styles.confirm}
              role="group"
              data-testid={`${testId}-delete-all-confirm`}
            >
              <span>
                {finished.length === 1
                  ? labels.deleteAllConfirmOne
                  : fill(labels.deleteAllConfirm, { count: finished.length })}
              </span>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setConfirmingDeleteAll(false);
                  onDeleteAll();
                }}
                data-testid={`${testId}-delete-all`}
              >
                {labels.deleteAll}
              </button>
              <button
                type="button"
                className={styles.textButton}
                onClick={() => setConfirmingDeleteAll(false)}
              >
                {labels.cancel}
              </button>
            </div>
          )}
          <ul className={styles.runList}>
            {newestFirst.map(run => {
              const isTicked = ticked.includes(run.id);
              const pickable = picking && run.status !== 'running';
              return (
                <li
                  key={run.id}
                  className={`${styles.runItem} ${
                    !picking && run.id === shownRunId ? styles.runItemOn : ''
                  } ${isTicked ? styles.runItemTicked : ''}`}
                  data-testid={`${testId}-run-${run.number}`}
                  data-status={run.status}
                >
                  <button
                    type="button"
                    className={styles.runOpen}
                    aria-pressed={picking ? isTicked : run.id === shownRunId}
                    disabled={picking && !pickable}
                    onClick={() => (picking ? tick(run.id) : onShowRun(run.id))}
                  >
                    {picking && (
                      <span
                        className={`${styles.tickBox} ${isTicked ? styles.tickBoxOn : ''}`}
                        aria-hidden="true"
                      />
                    )}
                    <span className={styles.runBody}>
                      <span className={styles.runTop}>
                        <span className={styles.runName}>{runName(run)}</span>
                        <span
                          className={`${styles.runChip} ${styles[`runChip_${run.status}`] ?? ''}`}
                        >
                          {rowChip(run)}
                        </span>
                        <span className={styles.runWhen}>{when(run)}</span>
                      </span>
                      {run.question && (
                        <span className={styles.runQuestion}>
                          {run.question}
                        </span>
                      )}
                      {run.detail && (
                        <span className={styles.runDetail}>
                          {run.detail}
                          {run.editedSince && (
                            <span className={styles.edited}>
                              {labels.editedSince}
                            </span>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                  {onDeleteRun && !picking && run.status !== 'running' && (
                    <button
                      type="button"
                      className={styles.runTrash}
                      aria-label={fill(labels.deleteRun, { run: runName(run) })}
                      title={fill(labels.deleteRun, { run: runName(run) })}
                      onClick={() => onDeleteRun(run.id)}
                      data-testid={`${testId}-delete-${run.number}`}
                    >
                      <Icon src={ICONS.TRASH} size={13} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {picking && (
            <div className={styles.pickFoot}>
              <span className={styles.note}>
                {tickedRuns.length === 2
                  ? fill(labels.compareTicked, {
                      a: runName(tickedRuns[0]),
                      b: runName(tickedRuns[1]),
                    })
                  : labels.compareHint}
              </span>
              <PillButton
                label={labels.compareCancel}
                variant="secondary"
                size="sm"
                className={styles.runButton}
                onClick={stopPicking}
                data-testid={`${testId}-compare-cancel`}
              />
              <PillButton
                label={labels.compare}
                size="sm"
                className={styles.runButton}
                disabled={tickedRuns.length !== 2}
                onClick={() => {
                  if (tickedRuns.length !== 2 || !onCompare) return;
                  const [a, b] = [...tickedRuns].sort(
                    (x, y) => y.startedAt - x.startedAt
                  );
                  onCompare([a.id, b.id]);
                  stopPicking();
                }}
                data-testid={`${testId}-compare-go`}
              />
            </div>
          )}
        </section>
      )}

      {shown && (
        <section
          className={styles.card}
          aria-label={fill(labels.runTitle, {
            n: shown.number,
            when: when(shown),
          })}
          data-testid={`${testId}-shown`}
        >
          <div className={styles.head}>
            <Icon
              src={ICONS.REFRESH_ICON}
              size={14}
              className={styles.headIcon}
            />
            <span className={styles.headTitle}>
              {fill(labels.runTitle, { n: shown.number, when: when(shown) })}
            </span>
            <span className={styles.headNote}>{labels.testRun}</span>
          </div>
          {shown.error && (
            <div
              className={styles.error}
              role="alert"
              data-testid={`${testId}-error`}
            >
              {shown.error}
            </div>
          )}
          <ActivityPanel
            key={shown.id}
            events={shown.events}
            isLive={shown.status === 'running'}
            citedSources={shown.sources}
            stopReason={shown.stopReason}
            variant="run"
            defaultOpen
            className={styles.activity}
          />
        </section>
      )}
    </div>
  );
}
