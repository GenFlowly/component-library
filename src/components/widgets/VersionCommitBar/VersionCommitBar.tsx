import React, { ReactNode, useMemo, useRef, useState } from 'react';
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
  /**
   * Items only the menu holds, such as Discard draft and Delete, after
   * History and the secondary actions it holds. With any, the menu shows at
   * every width; while the bar is wide it holds only these.
   */
  menuActions?: VersionCommitAction[];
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
 * It sits in the host's flex row on one line and doesn't shrink, so the
 * host's own items (a title) give way first. Its narrow forms follow the
 * nearest size container, which should be the host's bar
 * (`container-type: inline-size`): under 640 px History and the secondary
 * actions move into the menu, under 400 px "Draft saved" and the divider hide.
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
  menuActions = [],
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

  const actionsRef = useRef<HTMLDivElement>(null);
  const menuOnly = menuActions.filter(action => !action.disabled);
  const menuAlways = menuOnly.length > 0;
  // The buttons the container queries hide, read as the menu opens, since
  // the menu is portaled out of the bar's container.
  const [hidden, setHidden] = useState<string[]>([]);
  const readHidden = (event: React.MouseEvent<HTMLElement>) => {
    if (!menuAlways || !actionsRef.current) return;
    // A press inside the menu reaches here too: the portal is a React child.
    if (!event.currentTarget.contains(event.target as Node)) return;
    setHidden(
      Array.from(
        actionsRef.current.querySelectorAll<HTMLElement>('[data-folds]')
      )
        .filter(button => window.getComputedStyle(button).display === 'none')
        .map(button => button.dataset.folds ?? '')
    );
  };
  // Without menu actions the menu shows only when narrow, where all of them are folded.
  const folded = (key: string) => !menuAlways || hidden.includes(key);
  const foldable: (ActionMenuItem & { key: string })[] = [
    ...(onShowHistory
      ? [
          {
            key: 'history',
            label: labels.history,
            onClick: () => onShowHistory(),
            testId: id('more-history'),
          },
        ]
      : []),
    ...secondaryActions.flatMap((action, index) =>
      action.disabled
        ? []
        : [
            {
              key: `secondary-${index}`,
              label: action.label,
              onClick: () => action.onClick(),
              danger: action.danger,
              testId: action.menuTestId,
            },
          ]
    ),
  ];
  const menuItems: ActionMenuItem[] = [
    ...foldable
      .filter(item => folded(item.key))
      .map(({ key: _key, ...item }) => item),
    ...menuOnly.map(action => ({
      label: action.label,
      onClick: () => action.onClick(),
      danger: action.danger,
      testId: action.menuTestId ?? action.testId,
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
      variant={primaryAction.danger ? 'danger' : 'primary'}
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
      <div ref={actionsRef} className={styles.actions}>
        {onShowHistory && (
          <PillButton
            label={labels.history}
            className={`${styles.barButton} ${styles.wideOnly}`}
            variant="secondary"
            size={size}
            onClick={() => onShowHistory()}
            data-folds="history"
            data-testid={id('history')}
          />
        )}
        {secondaryActions.map((action, index) => (
          <PillButton
            key={action.testId ?? index}
            label={action.label}
            className={`${styles.barButton} ${styles.wideOnly}`}
            variant={action.danger ? 'danger' : 'secondary'}
            size={size}
            disabled={action.disabled}
            onClick={() => action.onClick()}
            data-folds={`secondary-${index}`}
            data-testid={action.testId}
          />
        ))}
        {foldable.length + menuOnly.length > 0 && (
          <div
            className={`${styles.more} ${menuAlways ? styles.always : ''}`}
            onClickCapture={readHidden}
          >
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
