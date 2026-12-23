import { Dispatch, SetStateAction, useEffect, useMemo, useState } from 'react';

/** How the host's autosave of the draft is going. */
export type VersionDraftStatus = 'saving' | 'saved' | 'failed';

export interface VersionCommitLabels {
  commit: string;
  committing: string;
  /** The strip's input: its placeholder and accessible name. */
  commitMessage: string;
  /** Under the input; {version} is the version the commit makes. */
  commitHint: string;
  cancel: string;
  /** No changes since the committed version. */
  versionCurrent: string;
  draftChanges: string;
  /** An item with no committed version yet. */
  draftNew: string;
  draftSaving: string;
  draftSaved: string;
  draftFailed: string;
  history: string;
  /** The menu: the menu actions, and History and the secondary actions when the bar is narrow. */
  moreActions: string;
}

export const DEFAULT_VERSION_COMMIT_LABELS: VersionCommitLabels = {
  commit: 'Commit',
  committing: 'Committing…',
  commitMessage: 'What changed? (optional)',
  commitHint: 'Commit makes your draft v{version}, the version chats run.',
  cancel: 'Cancel',
  versionCurrent: 'v{version}',
  draftChanges: 'Draft · changes since v{version}',
  draftNew: 'Draft · not committed yet',
  draftSaving: 'Saving draft…',
  draftSaved: 'Draft saved',
  draftFailed: 'Couldn’t save the draft',
  history: 'History',
  moreActions: 'More actions',
};

/** A button in the bar: its label, what it does, and its test ids. */
export interface VersionCommitAction {
  label: string;
  onClick: () => void;
  /** Shown greyed out in the bar, and left out of the menu. */
  disabled?: boolean;
  /** A destructive action, such as Delete: the danger colour in the menu, PillButton's danger variant as a button. */
  danger?: boolean;
  testId?: string;
  /** The test id of its item in the menu; a menu action falls back to `testId`. */
  menuTestId?: string;
}

/** Whether the commit strip is open and the message typed in it, shared by the bar and the strip. */
export interface VersionCommitState {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  message: string;
  setMessage: Dispatch<SetStateAction<string>>;
}

export interface UseVersionCommitOptions {
  /** A new value closes the strip and clears its message, e.g. the committed item after a commit. */
  resetKey?: unknown;
  /** The strip stays as it is while a commit runs, then closes and clears. */
  committing?: boolean;
}

/** The state `VersionCommitBar` and `VersionCommitPanel` share; pass the same object to both. */
export function useVersionCommit({
  resetKey,
  committing = false,
}: UseVersionCommitOptions = {}): VersionCommitState {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (committing) return;
    setOpen(false);
    setMessage('');
  }, [resetKey, committing]);
  return useMemo(
    () => ({ open, setOpen, message, setMessage }),
    [open, message]
  );
}

export const isNeverCommitted = (version: number | null | undefined) =>
  version === null || version === 0;
