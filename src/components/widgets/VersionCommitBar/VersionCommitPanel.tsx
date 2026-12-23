import React, { useMemo } from 'react';
import PillButton, {
  PillButtonProps,
} from '../../common/PillButton/PillButton';
import {
  DEFAULT_VERSION_COMMIT_LABELS,
  VersionCommitLabels,
  VersionCommitState,
} from './versionCommit';
import styles from './VersionCommitBar.module.scss';

export interface VersionCommitPanelProps {
  /** From `useVersionCommit`: the same object the bar gets. */
  commit: VersionCommitState;
  /**
   * The committed version. `null` (or 0) is an item never committed: the bar
   * says so and the commit makes v1. Left out, the bar shows no version.
   */
  version?: number | null;
  /** Whether the draft differs from the committed version; Commit waits for it. */
  changed: boolean;
  /** @default true */
  valid?: boolean;
  committing?: boolean;
  /**
   * Called with the strip's message, trimmed. Without it there's no Commit
   * and no strip: a read-only item, or one the bar's `primaryAction` saves.
   */
  onCommit?: (message: string) => void;
  labels?: Partial<VersionCommitLabels>;
  /** The buttons' size. @default 'sm' */
  size?: PillButtonProps['size'];
  /** The prefix of the test ids: `-commit-panel`, `-commit-message`, `-commit-cancel`, `-commit-confirm`. */
  'data-testid'?: string;
}

/**
 * The commit strip: an optional message of up to 500 characters, the version
 * the commit makes, Cancel and Commit. It opens from the bar's Commit; the
 * host places it under its bar. Enter commits, Escape closes.
 */
export default function VersionCommitPanel({
  commit,
  version,
  changed,
  valid = true,
  committing = false,
  onCommit,
  labels: labelsProp,
  size = 'sm',
  'data-testid': testId,
}: VersionCommitPanelProps): React.ReactElement | null {
  const labels = useMemo(
    () => ({ ...DEFAULT_VERSION_COMMIT_LABELS, ...labelsProp }),
    [labelsProp]
  );
  if (!onCommit || !commit.open || !changed) return null;
  const id = (part: string) => (testId ? `${testId}-${part}` : undefined);

  return (
    <form
      className={styles.commitPanel}
      onSubmit={e => {
        e.preventDefault();
        if (committing || !valid) return;
        onCommit(commit.message.trim());
      }}
      data-testid={id('commit-panel')}
    >
      <input
        className={styles.commitInput}
        value={commit.message}
        placeholder={labels.commitMessage}
        aria-label={labels.commitMessage}
        maxLength={500}
        autoFocus
        disabled={committing}
        onChange={e => commit.setMessage(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') commit.setOpen(false);
        }}
        data-testid={id('commit-message')}
      />
      <span className={styles.commitHint}>
        {labels.commitHint.replace('{version}', String((version ?? 0) + 1))}
      </span>
      <span className={styles.commitButtons}>
        <PillButton
          label={labels.cancel}
          className={styles.barButton}
          variant="secondary"
          size={size}
          type="button"
          disabled={committing}
          onClick={() => commit.setOpen(false)}
          data-testid={id('commit-cancel')}
        />
        <PillButton
          label={committing ? labels.committing : labels.commit}
          className={styles.barButton}
          size={size}
          type="submit"
          disabled={committing || !valid}
          data-testid={id('commit-confirm')}
        />
      </span>
    </form>
  );
}
