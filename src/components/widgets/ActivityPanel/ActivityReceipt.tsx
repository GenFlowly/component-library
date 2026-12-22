import React from 'react';
import { useTranslation } from 'react-i18next';
import StatTile from '../../common/StatTile/StatTile';
import { Grid, GridCol } from '../../common/Grid/Grid';
import { ActivityView } from './activity.reduce';
import { formatDuration, phaseLabel } from './activity.format';
import { ThinkingTimeline } from './thinking';
import ActivityTimeline from './ActivityTimeline';
import styles from './ActivityPanel.module.scss';

/**
 * The turn's numbers at a glance and where its time went; ticks while live.
 * A chat turn shows its time, the memories it recalled, every source it
 * found and how many of them the answer cites. A run in the agent editor
 * shows its steps and searches, or its loop's rounds, or its branches.
 */
export default function ActivityReceipt({
  view,
  variant = 'chat',
  timeline,
  steps = 0,
  toolCalls = 0,
}: {
  view: ActivityView;
  variant?: 'chat' | 'run';
  /** The run's time as a series of steps and tool calls, when the log has timings. */
  timeline?: ThinkingTimeline | null;
  /** Steps the run ran, and its tool calls other than searches. */
  steps?: number;
  toolCalls?: number;
}) {
  const { t } = useTranslation();
  const { searches, sources, memories } = view;
  const totalPhaseMs = view.phases.reduce((sum, p) => sum + p.ms, 0);

  const searchesValue =
    searches.max != null
      ? t('conversation.activity.tile.searchesOf', {
          used: searches.used,
          max: searches.max,
        })
      : String(searches.used);
  const sourcesSub =
    sources.found === 0
      ? undefined
      : sources.cited != null
        ? t('conversation.activity.tile.sourcesCited', { count: sources.cited })
        : view.status === 'live'
          ? t('conversation.activity.tile.sourcesPending')
          : undefined;
  const memoriesSub =
    memories.recalled > 0
      ? t('conversation.activity.tile.memoriesSplit', memories)
      : undefined;
  const citedValue =
    sources.cited != null
      ? String(sources.cited)
      : sources.found === 0
        ? '0'
        : '–';
  const citedSub =
    sources.cited == null && sources.found > 0 && view.status === 'live'
      ? t('conversation.activity.tile.citedPending')
      : undefined;

  const time = (
    <StatTile
      className={styles.tile}
      label={t('conversation.activity.tile.time')}
      value={formatDuration(view.totalMs) || '–'}
      data-testid="activity-tile-time"
    />
  );
  const searchesTile = (
    <StatTile
      className={styles.tile}
      label={t('conversation.activity.tile.searches')}
      value={searchesValue}
      data-testid="activity-tile-searches"
    />
  );
  const sourcesTile = (
    <StatTile
      className={styles.tile}
      label={t('conversation.activity.tile.sources')}
      value={String(sources.found)}
      sub={sourcesSub}
      data-testid="activity-tile-sources"
    />
  );
  const memoriesTile = (
    <StatTile
      className={styles.tile}
      label={t('conversation.activity.tile.memoryRecalled')}
      value={String(memories.core + memories.recalled)}
      sub={memoriesSub}
      data-testid="activity-tile-memories"
    />
  );
  const stepsTile = (
    <StatTile
      className={styles.tile}
      label={t('conversation.activity.tile.steps')}
      value={String(steps)}
      sub={
        toolCalls
          ? t('conversation.activity.steps.toolCalls', { count: toolCalls })
          : undefined
      }
      data-testid="activity-tile-steps"
    />
  );
  const rounds = variant === 'run' ? view.rounds : undefined;
  const branches = variant === 'run' && !rounds ? view.branches : 0;
  const tiles = rounds
    ? [
        time,
        <StatTile
          className={styles.tile}
          label={t('conversation.activity.tile.rounds')}
          value={
            rounds.max != null
              ? t('conversation.activity.tile.roundsOf', {
                  used: rounds.used,
                  max: rounds.max,
                })
              : String(rounds.used)
          }
          data-testid="activity-tile-rounds"
        />,
        sourcesTile,
        memoriesTile,
      ]
    : branches > 0
      ? [
          time,
          <StatTile
            className={styles.tile}
            label={t('conversation.activity.tile.branches')}
            value={String(branches)}
            data-testid="activity-tile-branches"
          />,
          sourcesTile,
          searchesTile,
        ]
      : variant === 'run'
        ? [time, stepsTile, sourcesTile, searchesTile]
        : [
            time,
            memoriesTile,
            <StatTile
              className={styles.tile}
              label={t('conversation.activity.tile.allSources')}
              value={String(sources.found)}
              data-testid="activity-tile-sources"
            />,
            <StatTile
              className={styles.tile}
              label={t('conversation.activity.tile.cited')}
              value={citedValue}
              sub={citedSub}
              data-testid="activity-tile-cited"
            />,
          ];

  const barLabel = t('conversation.activity.phase.barLabel', {
    parts: view.phases
      .map(p => `${phaseLabel(t, p.id, view)} ${formatDuration(p.ms)}`)
      .join(', '),
  });

  return (
    <div className={styles.receipt} data-testid="activity-receipt">
      <Grid gap="sm">
        {tiles.map((tile, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <GridCol key={i} span={6} md={3}>
            {tile}
          </GridCol>
        ))}
      </Grid>
      {timeline ? (
        <ActivityTimeline timeline={timeline} />
      ) : (
        view.phases.length > 0 &&
        totalPhaseMs > 0 && (
          <>
            <div
              className={styles.phaseBar}
              role="img"
              aria-label={barLabel}
              data-testid="activity-phase-bar"
            >
              {view.phases.map(phase => (
                <div
                  key={phase.id}
                  className={`${styles.phaseSegment} ${styles[`phase-${phase.id}`]} ${
                    phase.running ? styles.phaseRunning : ''
                  }`}
                  style={{ flexGrow: phase.ms, flexBasis: 0 }}
                  data-testid={`activity-phase-${phase.id}`}
                />
              ))}
            </div>
            <ul className={styles.legend} aria-hidden="true">
              {view.phases.map(phase => (
                <li key={phase.id}>
                  <span
                    className={`${styles.legendSwatch} ${styles[`phase-${phase.id}`]}`}
                  />
                  {phaseLabel(t, phase.id, view)}
                  <span className={styles.legendValue}>
                    {formatDuration(phase.ms)}
                    {phase.running ? '…' : ''}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )
      )}
    </div>
  );
}
