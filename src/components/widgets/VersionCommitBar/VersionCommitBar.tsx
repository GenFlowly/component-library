import React, { ReactNode, useMemo } from 'react';
import ActionMenu, { ActionMenuItem } from '../../common/ActionMenu/ActionMenu';
import PillButton from '../../common/PillButton/PillButton';
import type { VersionCommitPanelProps } from './VersionCommitPanel';
import {
  DEFAULT_VERSION_COMMIT_LABELS,
  isNeverCommitted,
  VersionCommitAction,
  VersionDraftStatus,
} from './versionCommit';
import styles from './VersionCommitBar.module.scss';

export interface VersionCommitBarProps extends VersionCommitPanelProps {
  /** The version the draft started from, when it's older than `version`. */
  draftFrom?: number;
  draftStatus?: VersionDraftStatus | null;
  /** Adds History. */
  onShowHistory?: () => void;
  /**
   * Buttons after History, such as Import and Export. While the bar is wide
   * each is a button; when it's narrow the enabled ones go into the menu
   * with History.
   */
  secondaryActions?: VersionCommitAction[];
  /** Shown at every width, after the menu and before the divider, e.g. Use in a new chat. */
  extraActions?: ReactNode;
  /** In place of Commit, for an item saved without versions (the agent editor's Save). */
  primaryAction?: VersionCommitAction;
  /**
   * The prefix of the test ids: `-commit-bar` (the bar), `-version`,
   * `-draft-status`, `-history`, `-more`, `-more-menu`, `-more-history`,
   * `-commit`, and the strip's.
   */
  'data-testid'?: string;
}

/**
 * The end of a versioned item's bar: "v12", or "Draft · changes since v12"
 * and how its autosave is going; History; the host's own actions; and
 * Commit, which opens the commit strip (`VersionCommitPanel`) the host puts
 * under its bar. Both take the same `useVersionCommit` state.
 *
 * It sits in the host's flex row and wraps what doesn't fit. Its narrow forms
 * follow the nearest size container, which should be the host's bar
 * (`container-type: inline-size`): under 640 px History and the secondary
 * actions move into a menu, under 400 px "Draft saved" and the divider hide.
 */
export default function VersionCommitBar({
  commit,
  version,
  changed,
  draftFrom,
  draftStatus,
  valid = true,
  committing = false,
  onCommit,
  onShowHistory,
  secondaryActions = [],
  extraActions,
  primaryAction,
  labels: labelsProp,
  size = 'sm',
  'data-testid': testId,
}: VersionCommitBarProps): React.ReactElement {
  const labels = useMemo(
    () => ({ ...DEFAULT_VERSION_COMMIT_LABELS, ...labelsProp }),
    [labelsProp]
  );
  const id = (part: string) => (testId ? `${testId}-${part}` : undefined);
  const neverCommitted = isNeverCommitted(version);
  const isDraft = changed || neverCommitted;

  const menuItems: ActionMenuItem[] = [
    ...(onShowHistory
      ? [
          {
            label: labels.history,
            onClick: () => onShowHistory(),
            testId: id('more-history'),
          },
        ]
      : []),
    ...secondaryActions
      .filter(action => !action.disabled)
      .map(action => ({
        label: action.label,
        onClick: () => action.onClick(),
        testId: action.menuTestId,
      })),
  ];

  const primary = onCommit ? (
    <PillButton
      label={committing ? labels.committing : labels.commit}
      className={styles.barButton}
      size={size}
      disabled={!changed || !valid || committing}
      onClick={() => commit.setOpen(open => !open)}
      aria-expanded={commit.open}
      data-testid={id('commit')}
    />
  ) : primaryAction ? (
    <PillButton
      label={primaryAction.label}
      className={styles.barButton}
      size={size}
      disabled={primaryAction.disabled}
      onClick={() => primaryAction.onClick()}
      data-testid={primaryAction.testId}
    />
  ) : null;

  return (
    <div className={styles.bar} data-testid={id('commit-bar')}>
      {version !== undefined && (
        <span
          className={`${styles.versionStatus} ${isDraft ? styles.versionDraft : ''}`}
          data-testid={id('version')}
        >
          <span className={styles.versionText}>
            {neverCommitted
              ? labels.draftNew
              : changed
                ? labels.draftChanges.replace(
                    '{version}',
                    String(draftFrom ?? version)
                  )
                : labels.versionCurrent.replace('{version}', String(version))}
          </span>
          {draftStatus && (
            <span
              className={`${styles.draftStatus} ${draftStatus === 'saved' ? styles.draftSaved : ''} ${draftStatus === 'failed' ? styles.draftFailed : ''}`}
              role={draftStatus === 'failed' ? 'alert' : undefined}
              data-testid={id('draft-status')}
            >
              {draftStatus === 'saving'
                ? labels.draftSaving
                : draftStatus === 'saved'
                  ? labels.draftSaved
                  : labels.draftFailed}
            </span>
          )}
        </span>
      )}
      <div className={styles.actions}>
        {onShowHistory && (
          <PillButton
            label={labels.history}
            className={`${styles.barButton} ${styles.wideOnly}`}
            variant="secondary"
            size={size}
            onClick={() => onShowHistory()}
            data-testid={id('history')}
          />
        )}
        {secondaryActions.map((action, index) => (
          <PillButton
            key={action.testId ?? index}
            label={action.label}
            className={`${styles.barButton} ${styles.wideOnly}`}
            variant="secondary"
            size={size}
            disabled={action.disabled}
            onClick={() => action.onClick()}
            data-testid={action.testId}
          />
        ))}
        {menuItems.length > 0 && (
          <div className={styles.more}>
            <ActionMenu
              label={labels.moreActions}
              items={menuItems}
              data-testid={id('more')}
              menuTestId={id('more-menu')}
            />
          </div>
        )}
        {extraActions}
        {primary && (
          <>
            <span className={styles.divider} aria-hidden="true" />
            {primary}
          </>
        )}
      </div>
    </div>
  );
}
