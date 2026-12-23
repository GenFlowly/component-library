import React, { useEffect, useRef } from 'react';
import ActionMenu, { ActionMenuItem } from '../../common/ActionMenu/ActionMenu';
import { Icon } from '../../common/Icon/Icon';
import VersionModeRadios, {
  DEFAULT_VERSION_MODE_LABELS,
} from '../../common/VersionModeRadios/VersionModeRadios';
import { ICONS } from '../../../constants/icons';
import {
  DEFAULT_PART_OWNER_LABELS,
  PartOwnerLabels,
  PartSummary,
  partOwnerText,
} from './parts';
import styles from './PartBox.module.scss';

export interface PartBoxPart extends PartSummary {
  /**
   * The reader can't read the part, and the box keeps the text it was last
   * rendered with: `true` when its creator stopped sharing it ("not shared
   * with you"), `'deleted'` when it no longer exists ("no longer available").
   */
  unavailable?: boolean | 'deleted';
}

/** The version a part box renders: a number pins it, null follows the latest. */
export interface PartBoxMode {
  version: number | null;
}

/** A part just made from a selection: its name is a focused field. */
export interface PartBoxNaming {
  value: string;
  onChange: (value: string) => void;
  /** Enter, Escape or leaving the field. */
  onDone: () => void;
}

/** A part not created yet: its name and text are editable. */
export interface PartBoxNewPart {
  name: string;
  text: string;
  onChange: (next: { name: string; text: string }) => void;
  /** Focus left the box while it has a name and text. */
  onCreate: () => void;
}

export interface PartBoxLabels extends PartOwnerLabels {
  /** The label before the name, as the agent editor's "System Prompt". */
  part: string;
  followLatest: string;
  pinToVersion: string;
  versionField: string;
  notShared: string;
  noLongerAvailable: string;
  actions: string;
  updateToLatest: string;
  openPart: string;
  removePart: string;
  pinnedTo: (version: number) => string;
  name: string;
  namePlaceholder: string;
  text: string;
  textPlaceholder: string;
}

export const DEFAULT_PART_BOX_LABELS: PartBoxLabels = {
  ...DEFAULT_PART_OWNER_LABELS,
  part: 'Part',
  followLatest: DEFAULT_VERSION_MODE_LABELS.followLatest,
  pinToVersion: DEFAULT_VERSION_MODE_LABELS.pinToVersion,
  versionField: 'Pinned version',
  notShared: 'not shared with you',
  noLongerAvailable: 'no longer available',
  actions: 'Part actions',
  updateToLatest: 'Update to latest',
  openPart: 'Open the part',
  removePart: 'Remove the part',
  pinnedTo: version => `Pinned to v${version}`,
  name: 'Part name',
  namePlaceholder: 'Name this part',
  text: 'Part text',
  textPlaceholder: 'What this part says',
};

interface PartBoxCommonProps {
  /** The version the box renders. @default { version: null } */
  mode?: PartBoxMode;
  /** The text of the version the box renders, shown read-only. */
  savedText?: string;
  onModeChange?: (mode: PartBoxMode) => void;
  /** Opens the part's page; the name is its link. */
  onOpenPart?: () => void;
  /** Turns the box into a text block with its current text. */
  onRemove?: () => void;
  onUpdateToLatest?: () => void;
  /**
   * The reader may change the instruction around the box: the radios,
   * Update to latest and Remove the part. @default true
   */
  editable?: boolean;
  /**
   * The box is a record (a past version, a preview): only the name's link
   * works. @default false
   */
  readOnly?: boolean;
  /**
   * The brief ring of a box just placed; a new part placed so also takes
   * focus.
   */
  highlight?: boolean;
  naming?: PartBoxNaming;
  /** "Pinned to v4 · Update to latest", for a Library part placed pinned. */
  pinnedNote?: boolean;
  labels?: Partial<PartBoxLabels>;
  className?: string;
  /** @default 'part-box' */
  'data-testid'?: string;
}

export type PartBoxProps = PartBoxCommonProps &
  (
    | { part: PartBoxPart; newPart?: undefined }
    | { part?: PartBoxPart; newPart: PartBoxNewPart }
  );

let nextBoxId = 0;

/**
 * A part placed in an instruction: the agent editor's instruction picker row
 * (name · owner), its Follow latest version / Pin to version radios and the
 * part's saved text, read-only in the reading face. The part's own page is
 * where its text changes.
 */
export default function PartBox({
  part,
  newPart,
  mode = { version: null },
  savedText = '',
  onModeChange,
  onOpenPart,
  onRemove,
  onUpdateToLatest,
  editable = true,
  readOnly = false,
  highlight = false,
  naming,
  pinnedNote = false,
  labels,
  className = '',
  'data-testid': testId = 'part-box',
}: PartBoxProps): React.ReactElement {
  const strings = { ...DEFAULT_PART_BOX_LABELS, ...labels };
  const radiosName = useRef(`part-box-${++nextBoxId}-version`).current;
  const draft = readOnly ? undefined : newPart;
  const renaming = readOnly || draft ? undefined : naming;
  const unavailable = !draft && !!part?.unavailable;
  const deleted = unavailable && part?.unavailable === 'deleted';
  const canEdit = editable && !readOnly;
  const pinned = mode.version;

  const owner = draft
    ? strings.yours
    : !part
      ? ''
      : deleted
        ? strings.noLongerAvailable
        : unavailable
          ? `${strings.byCreator(part.creatorName)} · ${strings.notShared}`
          : partOwnerText(part, strings);

  const nameRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);

  const focusOnOpen = renaming ? 'name' : draft && highlight ? 'draft' : null;
  useEffect(() => {
    if (focusOnOpen === 'name') {
      nameRef.current?.focus();
      nameRef.current?.select();
    } else if (focusOnOpen === 'draft') {
      if (nameRef.current?.value) textRef.current?.focus();
      else nameRef.current?.focus();
    }
  }, [focusOnOpen]);

  const namingDone = useRef(false);
  const isNaming = renaming !== undefined;
  useEffect(() => {
    if (isNaming) namingDone.current = false;
  }, [isNaming]);
  const finishNaming = () => {
    if (!renaming || namingDone.current) return;
    namingDone.current = true;
    renaming.onDone();
  };

  // Focus moving to the ⋯ menu (portaled, but inside in React's tree)
  // reaches onFocus before the check runs, so only a real exit creates.
  const focusInside = useRef(false);
  const exitTimer = useRef<ReturnType<typeof setTimeout>>();
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => () => clearTimeout(exitTimer.current), []);
  const handleFocus = () => {
    focusInside.current = true;
  };
  const handleBlur = () => {
    if (!draft) return;
    focusInside.current = false;
    clearTimeout(exitTimer.current);
    exitTimer.current = setTimeout(() => {
      const current = draftRef.current;
      if (focusInside.current || !current) return;
      if (current.name.trim() && current.text.trim()) current.onCreate();
    }, 0);
  };

  const menuItems: ActionMenuItem[] = [];
  if (!readOnly) {
    if (
      canEdit &&
      !draft &&
      !unavailable &&
      pinned !== null &&
      onUpdateToLatest
    )
      menuItems.push({
        icon: <Icon src={ICONS.REFRESH_ICON} size={14} />,
        label: strings.updateToLatest,
        onClick: () => onUpdateToLatest(),
        testId: `${testId}-update`,
      });
    if (!draft && !unavailable && onOpenPart)
      menuItems.push({
        icon: <Icon src={ICONS.LINK} size={14} />,
        label: strings.openPart,
        onClick: () => onOpenPart(),
        testId: `${testId}-open`,
      });
    if (canEdit && onRemove)
      menuItems.push({
        icon: <Icon src={ICONS.TRASH} size={14} />,
        label: strings.removePart,
        onClick: () => onRemove(),
        testId: `${testId}-remove`,
      });
  }

  let name: React.ReactNode;
  if (renaming) {
    name = (
      <input
        ref={nameRef}
        className={styles.nameInput}
        value={renaming.value}
        placeholder={strings.namePlaceholder}
        aria-label={strings.name}
        onChange={e => renaming.onChange(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault();
            finishNaming();
          }
        }}
        onBlur={finishNaming}
        data-testid={`${testId}-name-input`}
      />
    );
  } else if (draft) {
    name = (
      <input
        ref={nameRef}
        className={styles.nameInput}
        value={draft.name}
        placeholder={strings.namePlaceholder}
        aria-label={strings.name}
        onChange={e =>
          draft.onChange({ name: e.target.value, text: draft.text })
        }
        data-testid={`${testId}-name-input`}
      />
    );
  } else if (part && onOpenPart && !unavailable) {
    name = (
      <button
        type="button"
        className={`${styles.name} ${styles.nameLink}`}
        onClick={onOpenPart}
        data-testid={`${testId}-name`}
      >
        {part.name}
      </button>
    );
  } else {
    name = (
      <span className={styles.name} data-testid={`${testId}-name`}>
        {part?.name}
      </span>
    );
  }

  const boxClass = [
    styles.box,
    highlight && styles.highlight,
    draft && styles.draft,
    unavailable && styles.unavailable,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      role="group"
      className={boxClass}
      aria-label={part?.name || draft?.name || strings.part}
      onFocus={handleFocus}
      onBlur={handleBlur}
      data-testid={testId}
    >
      <div className={styles.header}>
        <div className={styles.picker}>
          <span className={styles.prefix}>
            <Icon src={ICONS.LINK} size={16} className={styles.prefixIcon} />
            {strings.part}
          </span>
          <span className={styles.value}>
            {name}
            {owner && (
              <span className={styles.owner} data-testid={`${testId}-owner`}>
                {owner}
              </span>
            )}
          </span>
        </div>
        {!draft && part && (
          <div className={styles.radios}>
            <VersionModeRadios
              version={pinned}
              latestVersion={part.latestVersion}
              maxVersion={part.latestVersion}
              onChange={version => onModeChange?.({ version })}
              name={radiosName}
              disabled={!canEdit || unavailable || !onModeChange}
              direction="row"
              labels={{
                followLatest: strings.followLatest,
                pinToVersion: strings.pinToVersion,
                versionField: strings.versionField,
              }}
              data-testid={testId}
            />
          </div>
        )}
        {menuItems.length > 0 && (
          <div className={styles.menu}>
            <ActionMenu
              label={strings.actions}
              items={menuItems}
              data-testid={`${testId}-menu`}
              menuTestId={`${testId}-menu-list`}
            />
          </div>
        )}
      </div>
      {pinnedNote && !draft && pinned !== null && (
        <p className={styles.note} data-testid={`${testId}-pinned-note`}>
          {strings.pinnedTo(pinned)}
          {canEdit && !unavailable && onUpdateToLatest && (
            <>
              {' · '}
              <button
                type="button"
                className={styles.noteAction}
                onClick={onUpdateToLatest}
                data-testid={`${testId}-pinned-note-update`}
              >
                {strings.updateToLatest}
              </button>
            </>
          )}
        </p>
      )}
      {draft ? (
        <textarea
          ref={textRef}
          className={`${styles.text} ${styles.textInput}`}
          value={draft.text}
          placeholder={strings.textPlaceholder}
          aria-label={strings.text}
          rows={Math.max(3, draft.text.split('\n').length)}
          onChange={e =>
            draft.onChange({ name: draft.name, text: e.target.value })
          }
          data-testid={`${testId}-text-input`}
        />
      ) : (
        <div className={styles.text} data-testid={`${testId}-text`}>
          {savedText}
        </div>
      )}
    </div>
  );
}
