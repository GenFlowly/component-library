import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDuration } from './activity.format';
import { ThinkingLane, ThinkingSegment, ThinkingTimeline } from './thinking';
import styles from './Thinking.module.scss';

export function laneLabel(
  t: (key: string) => string,
  lane: ThinkingLane
): string {
  return t(`conversation.activity.lane.${lane}`);
}

/**
 * Where the run's time went, in order: memory, reasoning and each tool in its
 * own color, sized by how long it took. Steps of one kind that ran at once
 * are one segment. The legend reads the sequence; a segment shows what ran
 * on hover or tap.
 */
export default function ActivityTimeline({
  timeline,
}: {
  timeline: ThinkingTimeline;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<ThinkingSegment | null>(null);
  const total = Math.max(timeline.totalMs, 1);
  const label = t('conversation.activity.lane.barLabel', {
    parts: timeline.legend
      .map(l => `${laneLabel(t, l.lane)} ${formatDuration(l.ms)}`)
      .join(', '),
  });
  return (
    <div className={styles.timeline} data-testid="activity-timeline">
      <div className={styles.bar} role="group" aria-label={label}>
        {timeline.segments.map(segment => {
          const left = (segment.startMs / total) * 100;
          const width = Math.max(
            ((segment.endMs - segment.startMs) / total) * 100,
            0.8
          );
          const name = `${laneLabel(t, segment.lane)} · ${segment.name} · ${formatDuration(
            segment.endMs - segment.startMs
          )}`;
          return (
            <button
              type="button"
              key={`${segment.lane}-${segment.startMs}`}
              className={`${styles.segment} ${styles[`lane-${segment.lane}`]} ${
                segment.running ? styles.segmentRunning : ''
              }`}
              style={{
                left: `${left}%`,
                width: `${width}%`,
                background: 'var(--lane)',
              }}
              aria-label={name}
              title={name}
              onClick={() => setPicked(p => (p === segment ? null : segment))}
              data-testid="activity-timeline-segment"
              data-lane={segment.lane}
            />
          );
        })}
      </div>
      <ul className={styles.lanes} data-testid="activity-timeline-legend">
        {timeline.legend.map((entry, i) => (
          <React.Fragment key={entry.lane}>
            {i > 0 && (
              <li className={styles.arrow} aria-hidden="true">
                →
              </li>
            )}
            <li className={`${styles.lane} ${styles[`lane-${entry.lane}`]}`}>
              <span
                className={styles.laneSwatch}
                style={{ background: 'var(--lane)' }}
              />
              {laneLabel(t, entry.lane)}
              <span className={styles.laneTime}>
                {formatDuration(entry.ms)}
                {entry.running ? '…' : ''}
              </span>
            </li>
          </React.Fragment>
        ))}
      </ul>
      {picked && (
        <div
          className={styles.segmentTip}
          role="status"
          data-testid="activity-timeline-tip"
        >
          <span className={styles.segmentTipName}>
            {picked.name} · {formatDuration(picked.endMs - picked.startMs)}
          </span>
          {picked.detail && (
            <span className={styles.muted}>{picked.detail}</span>
          )}
          {picked.resultCount != null && (
            <span className={styles.muted}>
              {t('conversation.activity.call.results', {
                count: picked.resultCount,
              })}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
