import React, { ReactNode, useEffect, useMemo, useRef } from 'react';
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
}

export const DEFAULT_TRY_IT_LABELS: TryItLabels = {
  title: 'Try it',
  placeholder: 'Ask what a person would ask this agent',
  note: 'Test run · runs the saved version on your AI keys · counts in usage, not saved to chats, not learned into memory.',
  run: 'Run',
  stop: 'Stop',
  chip: 'Run {n} · {time}',
  chipRunning: 'Run {n} · running',
  chipStopped: 'Run {n} · stopped',
  chipFailed: 'Run {n} · failed',
  runTitle: 'Run {n} · {when}',
  justNow: 'just now',
  minutesAgo: '{count} min ago',
  testRun: 'test run · not saved',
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
  /** The chat's reply box, while the shown run waits for the person. */
  replyBox?: ReactNode;
  /** Why Run is off (e.g. the agent isn't saved yet); null when it's on. */
  disabledReason?: string | null;
  /** For "just now"; defaults to the time of rendering. */
  now?: number;
  /** Puts the cursor in the question when the pane first shows. */
  autoFocus?: boolean;
  labels?: Partial<TryItLabels>;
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
 * Steps view) shows. A run waiting on the person shows the chat's reply box.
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
  'data-testid': testId = 'agent-try-it',
}: AgentTryItProps) {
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
  const chipText = (run: TryItRun) =>
    run.status === 'running'
      ? fill(labels.chipRunning, { n: run.number })
      : run.status === 'stopped'
        ? fill(labels.chipStopped, { n: run.number })
        : run.status === 'failed'
          ? fill(labels.chipFailed, { n: run.number })
          : fill(labels.chip, {
              n: run.number,
              time: formatDuration(run.durationMs) || '–',
            });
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
          {runs.length > 0 && (
            <div className={styles.chips} data-testid={`${testId}-chips`}>
              {runs.map(run => (
                <button
                  key={run.id}
                  type="button"
                  className={`${styles.chip} ${
                    run.id === shownRunId ? styles.chipOn : ''
                  }`}
                  aria-pressed={run.id === shownRunId}
                  onClick={() => onShowRun(run.id)}
                  data-testid={`${testId}-chip-${run.number}`}
                  data-status={run.status}
                >
                  {chipText(run)}
                </button>
              ))}
            </div>
          )}
        </form>
      </section>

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
          {replyBox && <div className={styles.reply}>{replyBox}</div>}
        </section>
      )}
    </div>
  );
}
