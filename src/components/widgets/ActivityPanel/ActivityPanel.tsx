import React, {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import Chevron from '../../common/SidebarListPanel/Chevron';
import {
  WebSource,
  isTrainingSource,
} from '../ConversationWidget/conversation.models';
import { ActivityEvent } from './activity.models';
import { isWaitingOnPerson, reduceActivity } from './activity.reduce';
import { headerParts } from './activity.format';
import ActivityReceipt from './ActivityReceipt';
import ThinkingStory, {
  ReaderPart,
  StepTextsById,
  rowTitle,
} from './ThinkingStory';
import StepReader from './StepReader';
import { thinkingRun } from './thinking';
import ActivityEvidence, {
  EvidenceFilter,
  defaultEvidenceFilter,
} from './ActivityEvidence';
import styles from './ActivityPanel.module.scss';

export type ActivityPanelView = 'story' | 'evidence';

export interface ActivityPanelProps {
  /** The turn's activity log, in stream order. */
  events?: ActivityEvent[] | null;
  /** The turn is still generating. Drives the live clock and, with the log, the open state. */
  isLive: boolean;
  /**
   * The message's sources. Older logs carry no citations on turn.end; for a
   * finished turn this list then stands in for what the answer cites.
   */
  citedSources?: WebSource[] | null;
  /** The message's stop reason ("cancelled" when the user stopped it). */
  stopReason?: string | null;
  /** The view the panel opens on. */
  defaultView?: ActivityPanelView;
  /** Start expanded. Defaults to open while the agent thinks and folded otherwise. */
  defaultOpen?: boolean;
  /**
   * 'run': a test run in the agent editor's Try it. The loop shows round by
   * round, the numbers count rounds and branches, and the panel stays open
   * once the answer streams.
   * @default 'chat'
   */
  variant?: 'chat' | 'run';
  /**
   * Fetches the steps' whole prompts and responses, kept with the message for
   * its author. Called once, the first time someone opens a step or its text.
   */
  loadStepTexts?: () => Promise<StepTextsById | null>;
  className?: string;
  'data-testid'?: string;
}

const LIVE_TICK_MS = 250;
const FOCUS_HIGHLIGHT_MS = 1600;

/**
 * Where a reply's clock stood when it stopped being live, by its log: a panel
 * mounted again for the same log (another vendor shown, then this one) still
 * knows when the reply stopped. A new log, such as the saved copy, has its own
 * end.
 */
const clockAtStop = new WeakMap<ActivityEvent[], number>();

/**
 * Milliseconds since the turn started on the server's clock: ticking while
 * live, then held where it stood when the reply stopped being live. Anchored
 * to the newest event's `at`, so network delay never makes the clock run
 * behind the events it shows. It stands still while the run waits on the
 * person: that wait isn't the agent's time. A panel that never saw the reply
 * live has none.
 */
function useTurnClock(
  events: ActivityEvent[] | null | undefined,
  isLive: boolean
): number | undefined {
  const lastAt = (events ?? []).reduce(
    (max, e) => (typeof e.at === 'number' && e.at > max ? e.at : max),
    0
  );
  const anchor = useRef<{ at: number; local: number } | null>(null);
  if (!anchor.current || lastAt > anchor.current.at) {
    anchor.current = { at: lastAt, local: performance.now() };
  }
  const paused = isWaitingOnPerson(events ?? []);
  const waiting = isLive && paused;
  const sawLive = useRef(false);
  const stopped = useRef<{ log: unknown; ms: number } | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isLive || waiting) return undefined;
    const id = setInterval(() => setTick(n => n + 1), LIVE_TICK_MS);
    return () => clearInterval(id);
  }, [isLive, waiting]);
  const now = paused
    ? anchor.current.at
    : anchor.current.at + (performance.now() - anchor.current.local);
  if (isLive) {
    sawLive.current = true;
    return now;
  }
  if (sawLive.current) {
    sawLive.current = false;
    stopped.current = { log: events, ms: now };
    if (events) clockAtStop.set(events, now);
  }
  const held = stopped.current;
  if (held && held.log === events) return held.ms;
  return events ? clockAtStop.get(events) : undefined;
}

/**
 * The agent's activity for one response: what it thought, what it ran and
 * why, what came back, how long each step took, and which sources the answer
 * rests on. Open while the agent thinks, folded to one summary line once the
 * answer streams (the log says so, never the answer text, so a tool-call
 * preamble can't fold it) or the turn ends, and reopened on demand. Two views
 * of the same turn: Story, the step-by-step narrative, and Evidence, every
 * source grouped by the step that found it.
 */
export default function ActivityPanel({
  events,
  isLive,
  citedSources,
  stopReason,
  defaultView = 'story',
  defaultOpen,
  variant = 'chat',
  loadStepTexts,
  className = '',
  'data-testid': testId = 'activity-panel',
}: ActivityPanelProps) {
  const { t } = useTranslation();
  const uid = useId();
  const log = useMemo(() => events ?? [], [events]);
  const nowMs = useTurnClock(events, isLive);
  const view = useMemo(
    () =>
      reduceActivity(log, {
        isLive,
        nowMs,
        stopReason,
        citedFallback: citedSources?.map(s => s.index) ?? null,
        knowledgeSources: citedSources?.filter(isTrainingSource) ?? null,
        rounds: true,
      }),
    [log, isLive, nowMs, stopReason, citedSources]
  );

  const run = useMemo(
    () => thinkingRun(log, view, { isLive, nowMs, stopReason }),
    [log, view, isLive, nowMs, stopReason]
  );
  const [texts, setTexts] = useState<StepTextsById | undefined>(undefined);
  const [textsLoading, setTextsLoading] = useState(false);
  const textsAsked = useRef(false);
  const needTexts = useCallback(() => {
    if (!loadStepTexts || textsAsked.current) return;
    textsAsked.current = true;
    setTextsLoading(true);
    loadStepTexts()
      .then(found => setTexts(found ?? {}))
      .catch(() => setTexts({}))
      .finally(() => setTextsLoading(false));
  }, [loadStepTexts]);
  const [reader, setReader] = useState<{
    rowIndex: number;
    part: ReaderPart;
  } | null>(null);

  const isThinking = view.status === 'live' && !view.answering;
  const [open, setOpen] = useState(defaultOpen ?? isThinking);
  const wasThinking = useRef(isThinking);
  useEffect(() => {
    if (isThinking && !wasThinking.current) setOpen(true);
    if (!isThinking && wasThinking.current && variant === 'chat')
      setOpen(false);
    wasThinking.current = isThinking;
  }, [isThinking, variant]);

  const [mode, setMode] = useState<ActivityPanelView>(defaultView);
  const [filter, setFilter] = useState<EvidenceFilter | null>(null);
  const [focus, setFocus] = useState<{ beat?: string; step?: string } | null>(
    null
  );
  const focusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (focusTimer.current) clearTimeout(focusTimer.current);
    },
    []
  );

  const jump = useCallback(
    (
      to: ActivityPanelView,
      target: { beat?: string; step?: string },
      elementId: string
    ) => {
      setMode(to);
      setFocus(target);
      if (focusTimer.current) clearTimeout(focusTimer.current);
      focusTimer.current = setTimeout(() => setFocus(null), FOCUS_HIGHLIGHT_MS);
      requestAnimationFrame(() => {
        const el = document.getElementById(elementId);
        el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      });
    },
    []
  );

  if (view.isEmpty && !isLive) return null;

  const { title, summary: parts } = headerParts(t, view, variant);
  const toolCalls = run.rows.reduce(
    (n, row) =>
      n +
      row.rounds.reduce(
        (m, r) => m + r.calls.filter(c => c.view.name !== 'web_search').length,
        0
      ),
    0
  );
  const stepCount = run.rows.length;
  const summary =
    variant === 'run'
      ? parts
      : view.status === 'live'
        ? [
            ...parts.slice(0, 1),
            ...(stepCount
              ? [t('conversation.activity.steps.soFar', { count: stepCount })]
              : []),
            ...parts.slice(1),
          ]
        : [
            ...(stepCount
              ? [t('conversation.activity.steps.count', { count: stepCount })]
              : []),
            ...parts,
            ...(toolCalls
              ? [
                  t('conversation.activity.steps.toolCalls', {
                    count: toolCalls,
                  }),
                ]
              : []),
          ];
  const bodyId = `${uid}-activity-body`;
  const evidenceCount = view.sources.found;
  const evidenceFilter = filter ?? defaultEvidenceFilter(view);

  return (
    <section
      className={`${styles.panel} ${className}`}
      aria-label={t('conversation.activity.panelLabel')}
      data-testid={testId}
      data-status={view.status}
      data-thinking={isThinking || undefined}
    >
      <button
        type="button"
        className={styles.header}
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-controls={bodyId}
        aria-label={
          open
            ? t('conversation.activity.header.hide')
            : t('conversation.activity.header.show')
        }
        data-testid="activity-header"
      >
        {view.status === 'live' && (
          <span className={styles.pulse} aria-hidden="true" />
        )}
        {view.status === 'done' && (
          <span
            className={`${styles.statusIcon} ${styles.statusDone}`}
            aria-hidden="true"
          >
            <Check size={14} strokeWidth={3} />
          </span>
        )}
        <span className={styles.headerText}>
          <span className={styles.headerTitle}>{title}</span>
          {summary.map((part, i) => (
            <span key={i} className={styles.headerSummary}>
              {` · ${part}`}
            </span>
          ))}
        </span>
        <span className={styles.headerChevron}>
          <Chevron expanded={open} />
        </span>
      </button>

      {open && (
        <div id={bodyId} className={styles.panel} style={{ margin: 0 }}>
          {view.hasReceipt && (
            <ActivityReceipt
              view={view}
              variant={variant}
              timeline={run.timeline}
              steps={stepCount}
              toolCalls={toolCalls}
            />
          )}
          {!view.isEmpty && (
            <>
              <div
                className={styles.switch}
                role="tablist"
                aria-label={t('conversation.activity.view.label')}
              >
                <button
                  type="button"
                  role="tab"
                  id={`${uid}-tab-story`}
                  aria-selected={mode === 'story'}
                  aria-controls={`${uid}-panel-story`}
                  className={`${styles.switchTab} ${mode === 'story' ? styles.switchTabOn : ''}`}
                  onClick={() => setMode('story')}
                  data-testid="activity-tab-story"
                >
                  {t('conversation.activity.view.story')}
                  <span className={styles.countBadge}>{stepCount}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id={`${uid}-tab-evidence`}
                  aria-selected={mode === 'evidence'}
                  aria-controls={`${uid}-panel-evidence`}
                  className={`${styles.switchTab} ${mode === 'evidence' ? styles.switchTabOn : ''}`}
                  onClick={() => setMode('evidence')}
                  data-testid="activity-tab-evidence"
                >
                  {t('conversation.activity.view.evidence')}
                  <span className={styles.countBadge}>{evidenceCount}</span>
                </button>
              </div>
              {mode === 'story' ? (
                <div
                  role="tabpanel"
                  id={`${uid}-panel-story`}
                  aria-labelledby={`${uid}-tab-story`}
                >
                  <ThinkingStory
                    run={run}
                    view={view}
                    texts={texts}
                    onNeedTexts={loadStepTexts ? needTexts : undefined}
                    onOpenReader={(rowIndex, part) =>
                      setReader({ rowIndex, part })
                    }
                    idPrefix={uid}
                    focusedStepId={focus?.beat ?? null}
                    onShowEvidence={stepId => {
                      setFilter('all');
                      jump(
                        'evidence',
                        { step: stepId },
                        `${uid}-evidence-${stepId}`
                      );
                    }}
                  />
                </div>
              ) : (
                <div
                  role="tabpanel"
                  id={`${uid}-panel-evidence`}
                  aria-labelledby={`${uid}-tab-evidence`}
                >
                  <ActivityEvidence
                    view={view}
                    idPrefix={uid}
                    filter={evidenceFilter}
                    onFilterChange={setFilter}
                    focusedStepId={focus?.step ?? null}
                    stepOf={stepId => {
                      const steps = run.rows.filter(r => r.kind !== 'memory');
                      const n = steps.findIndex(r =>
                        r.rounds.some(
                          round =>
                            round.stepId === stepId ||
                            round.calls.some(c => c.stepId === stepId)
                        )
                      );
                      return n < 0
                        ? null
                        : { n: n + 1, title: rowTitle(t, steps[n]) };
                    }}
                    onShowInStory={beatId => {
                      const row = run.rows.find(r =>
                        r.rounds.some(
                          round =>
                            round.stepId === beatId ||
                            round.calls.some(c => c.stepId === beatId)
                        )
                      );
                      const target = row?.rounds[0].stepId ?? beatId;
                      jump(
                        'story',
                        { beat: target },
                        `${uid}-step-${row?.id ?? beatId}`
                      );
                    }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )}
      {reader && run.rows[reader.rowIndex] && (
        <StepReader
          rows={run.rows}
          rowIndex={reader.rowIndex}
          part={reader.part}
          texts={texts}
          loading={textsLoading}
          onNavigate={(rowIndex, part) => setReader({ rowIndex, part })}
          onClose={() => setReader(null)}
        />
      )}
    </section>
  );
}
