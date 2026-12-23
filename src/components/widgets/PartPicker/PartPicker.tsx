import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import MenuSearchField from '../../common/MenuSearchField/MenuSearchField';
import ScrollArea from '../../common/ScrollArea/ScrollArea';
import { Icon } from '../../common/Icon/Icon';
import { ICONS } from '../../../constants/icons';
import {
  MenuAnchorRect,
  MenuPlacement,
  placeMenu,
} from '../../common/ActionMenu/menuPlacement';
import { DEFAULT_PART_OWNER_LABELS, PartSummary } from '../PartBox/parts';
import styles from './PartPicker.module.scss';

export const PART_SEARCH_DEBOUNCE_MS = 200;

export type PartPickerGroupKey = 'mine' | 'shared' | 'library';

export interface PartPickerItem extends PartSummary {
  /** The start of the part's text. */
  preview?: string;
}

export interface PartPickerGroup {
  items: PartPickerItem[];
  /** A loading line in place of the items. */
  loading?: boolean;
  /** An empty line ("No matches" while searching) in place of the items. */
  empty?: boolean;
  /** A line in place of the items, such as "Sign in to see shared parts". */
  hint?: string;
}

export interface PartPickerLabels {
  /** The list's accessible name. */
  menu: string;
  searchPlaceholder: string;
  clearSearch: string;
  mine: string;
  shared: string;
  library: string;
  loading: string;
  emptyMine: string;
  emptyShared: string;
  emptyLibrary: string;
  noMatches: string;
  browseLibrary: string;
  newPart: string;
  newPartNamed: (name: string) => string;
  byCreator: (creatorName: string) => string;
}

export const DEFAULT_PART_PICKER_LABELS: PartPickerLabels = {
  menu: 'Parts',
  searchPlaceholder: 'Search parts',
  clearSearch: 'Clear search',
  mine: 'Mine',
  shared: 'Shared with me',
  library: 'Library',
  loading: 'Loading…',
  emptyMine: 'No parts of yours yet',
  emptyShared: 'Nothing shared with you yet',
  emptyLibrary: 'Nothing in the Library yet',
  noMatches: 'No matches',
  browseLibrary: 'Browse the whole library',
  newPart: 'New part',
  newPartNamed: name => `New part named “${name}”`,
  byCreator: DEFAULT_PART_OWNER_LABELS.byCreator,
};

export interface PartPickerProps {
  /** What it opens from: an element (Add a part) or a caret's rectangle. */
  anchor: HTMLElement | MenuAnchorRect;
  groups: Partial<Record<PartPickerGroupKey, PartPickerGroup>>;
  /**
   * The search text when something else drives it, such as the text after a
   * `/` typed in an editor; the field shows it and can still be edited.
   */
  query?: string;
  /** The search text, 200 ms after the last change. */
  onSearch?: (query: string) => void;
  /** The group tells the host how to place it: a Library part pinned. */
  onPick: (part: PartPickerItem, group: PartPickerGroupKey) => void;
  onBrowse?: () => void;
  /** The search text, trimmed, as the new part's name ('' when none). */
  onNew?: (name: string) => void;
  /** Escape, Tab out of the field, or a press outside. */
  onClose: () => void;
  /**
   * Focus the search field once the menu is placed. Off when `query` is
   * given, so the editor keeps the caret. @default query === undefined
   */
  autoFocus?: boolean;
  labels?: Partial<PartPickerLabels>;
  /** @default 'part-picker' */
  'data-testid'?: string;
}

const GROUP_ORDER: PartPickerGroupKey[] = ['mine', 'shared', 'library'];

type Option =
  | {
      key: string;
      kind: 'part';
      group: PartPickerGroupKey;
      part: PartPickerItem;
    }
  | { key: 'browse'; kind: 'browse' }
  | { key: 'new'; kind: 'new' };

const showsItems = (group: PartPickerGroup) =>
  !group.hint && !group.loading && !group.empty;

function isElement(anchor: PartPickerProps['anchor']): anchor is HTMLElement {
  return typeof (anchor as HTMLElement).getBoundingClientRect === 'function';
}

let nextPickerId = 0;

/**
 * The menu that adds a part to an instruction: a search field over Mine,
 * Shared with me and Library, then Browse the whole library and New part
 * (named after the search text). Arrow keys move through it and Enter picks,
 * wherever the focus is (the field, or the editor that typed `/`); Escape
 * closes it. Searching is the host's: it gets the text, debounced, and
 * passes the groups back.
 */
export default function PartPicker({
  anchor,
  groups,
  query,
  onSearch,
  onPick,
  onBrowse,
  onNew,
  onClose,
  autoFocus = query === undefined,
  labels,
  'data-testid': testId = 'part-picker',
}: PartPickerProps): React.ReactElement {
  const strings = { ...DEFAULT_PART_PICKER_LABELS, ...labels };
  const baseId = useRef(`part-picker-${++nextPickerId}`).current;
  const listId = `${baseId}-list`;

  const [text, setText] = useState(query ?? '');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [drivenBy, setDrivenBy] = useState(query);
  if (query !== drivenBy) {
    setDrivenBy(query);
    if (query !== undefined) {
      setText(query);
      setActiveKey(null);
    }
  }
  const trimmed = text.trim();

  const searched = useRef(trimmed);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  useEffect(() => {
    if (trimmed === searched.current) return undefined;
    const timer = setTimeout(() => {
      searched.current = trimmed;
      onSearchRef.current?.(trimmed);
    }, PART_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [trimmed]);

  const options = useMemo(() => {
    const list: Option[] = [];
    GROUP_ORDER.forEach(key => {
      const group = groups[key];
      if (!group || !showsItems(group)) return;
      group.items.forEach(part =>
        list.push({ key: `${key}:${part.id}`, kind: 'part', group: key, part })
      );
    });
    if (onBrowse) list.push({ key: 'browse', kind: 'browse' });
    if (onNew) list.push({ key: 'new', kind: 'new' });
    return list;
  }, [groups, onBrowse, onNew]);
  const active = options.find(o => o.key === activeKey) ?? options[0];
  const optionId = (option: Option) =>
    `${baseId}-option-${options.indexOf(option)}`;

  const choose = (option: Option) => {
    if (option.kind === 'part') onPick(option.part, option.group);
    else if (option.kind === 'browse') onBrowse?.();
    else onNew?.(trimmed);
  };

  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const scrollToActive = useRef(false);

  const latest = useRef({ options, active, choose, onClose });
  latest.current = { options, active, choose, onClose };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return;
      const current = latest.current;
      switch (event.key) {
        case 'ArrowDown':
        case 'ArrowUp': {
          const count = current.options.length;
          if (count === 0) return;
          const index = current.active
            ? current.options.indexOf(current.active)
            : -1;
          const step = event.key === 'ArrowDown' ? 1 : -1;
          scrollToActive.current = true;
          setActiveKey(current.options[(index + step + count) % count].key);
          break;
        }
        case 'Enter':
          if (!current.active) return;
          current.choose(current.active);
          break;
        case 'Escape':
          current.onClose();
          break;
        case 'Tab':
          if (menuRef.current?.contains(document.activeElement))
            current.onClose();
          return;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      if (isElement(anchor) && anchor.contains(target)) return;
      latest.current.onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [anchor]);

  const [placement, setPlacement] = useState<MenuPlacement | null>(null);
  const [layoutTick, relayout] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const handleMove = (event: Event) => {
      if (
        event.target instanceof Node &&
        menuRef.current?.contains(event.target)
      )
        return;
      relayout();
    };
    window.addEventListener('scroll', handleMove, true);
    window.addEventListener('resize', handleMove);
    return () => {
      window.removeEventListener('scroll', handleMove, true);
      window.removeEventListener('resize', handleMove);
    };
  }, []);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const list = listRef.current;
    const naturalHeight =
      menu.offsetHeight - (list?.clientHeight ?? 0) + (list?.scrollHeight ?? 0);
    const next = placeMenu(
      isElement(anchor) ? anchor.getBoundingClientRect() : anchor,
      { width: menu.offsetWidth, height: naturalHeight },
      { width: window.innerWidth, height: window.innerHeight },
      'start',
      { shrink: true }
    );
    setPlacement(prev =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.maxHeight === next.maxHeight
        ? prev
        : next
    );
  }, [anchor, groups, trimmed, onBrowse, onNew, layoutTick]);

  const placed = placement !== null;
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!autoFocus || !placed || focused.current) return;
    focused.current = true;
    inputRef.current?.focus({ preventScroll: true });
  }, [autoFocus, placed]);

  // Focus inside the menu goes back to the element it opened from.
  const anchorRef = useRef(anchor);
  anchorRef.current = anchor;
  useLayoutEffect(() => {
    const menu = menuRef.current;
    return () => {
      const opener = anchorRef.current;
      if (isElement(opener) && menu?.contains(document.activeElement))
        opener.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    if (!scrollToActive.current || !active) return;
    scrollToActive.current = false;
    document
      .getElementById(optionId(active))
      ?.scrollIntoView?.({ block: 'nearest' });
  });

  const renderOption = (option: Option, content: React.ReactNode) => {
    const isActive = option === active;
    return (
      <div
        key={option.key}
        id={optionId(option)}
        role="option"
        aria-selected={isActive}
        className={`${styles.option} ${isActive ? styles.active : ''}`}
        onMouseMove={() => {
          if (!isActive) setActiveKey(option.key);
        }}
        onMouseDown={event => event.preventDefault()}
        onClick={() => choose(option)}
        data-testid={
          option.kind === 'part'
            ? `${testId}-option-${option.group}-${option.part.id}`
            : `${testId}-${option.kind}`
        }
      >
        {content}
      </div>
    );
  };

  const emptyLine: Record<PartPickerGroupKey, string> = {
    mine: strings.emptyMine,
    shared: strings.emptyShared,
    library: strings.emptyLibrary,
  };

  const renderGroup = (key: PartPickerGroupKey) => {
    const group = groups[key];
    if (!group) return null;
    let line: { text: string; kind: string } | null = null;
    if (group.hint) line = { text: group.hint, kind: 'hint' };
    else if (group.loading) line = { text: strings.loading, kind: 'loading' };
    else if (group.empty)
      line = {
        text: trimmed ? strings.noMatches : emptyLine[key],
        kind: 'empty',
      };
    if (!line && group.items.length === 0) return null;
    const titleId = `${baseId}-${key}`;
    return (
      <div
        key={key}
        role="group"
        aria-labelledby={titleId}
        className={styles.group}
        data-testid={`${testId}-group-${key}`}
      >
        <div id={titleId} className={styles.groupTitle} role="presentation">
          {strings[key]}
        </div>
        {line ? (
          <div
            className={styles.line}
            role="presentation"
            data-testid={`${testId}-${key}-${line.kind}`}
          >
            {line.text}
          </div>
        ) : (
          options
            .filter(o => o.kind === 'part' && o.group === key)
            .map(option => {
              if (option.kind !== 'part') return null;
              const { part } = option;
              const meta = [
                part.visibility !== 'yours' &&
                  strings.byCreator(part.creatorName),
                part.preview,
              ]
                .filter(Boolean)
                .join(' · ');
              return renderOption(
                option,
                <>
                  <Icon
                    src={ICONS.LINK}
                    size={14}
                    className={styles.optionIcon}
                  />
                  <span className={styles.optionText}>
                    <span className={styles.optionName}>{part.name}</span>
                    {meta && <span className={styles.optionMeta}>{meta}</span>}
                  </span>
                </>
              );
            })
        )}
      </div>
    );
  };

  const browse = options.find(o => o.kind === 'browse');
  const create = options.find(o => o.kind === 'new');

  return createPortal(
    <div
      ref={menuRef}
      className={styles.picker}
      style={
        placement
          ? {
              top: placement.top,
              left: placement.left,
              maxHeight: placement.maxHeight,
            }
          : { top: 0, left: 0, visibility: 'hidden' }
      }
      data-testid={testId}
    >
      <div className={styles.search}>
        <MenuSearchField
          value={text}
          onChange={value => {
            setText(value);
            setActiveKey(null);
          }}
          placeholder={strings.searchPlaceholder}
          clearLabel={strings.clearSearch}
          variant="sidebar"
          inputRef={inputRef}
          listbox={{
            id: listId,
            activeOptionId: active ? optionId(active) : undefined,
          }}
          data-testid={`${testId}-search`}
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label={strings.menu}
        className={styles.listbox}
      >
        <ScrollArea ref={listRef} className={styles.list}>
          {GROUP_ORDER.map(renderGroup)}
        </ScrollArea>
        {(browse || create) && (
          <div className={styles.footer}>
            <div className={styles.separator} aria-hidden="true" />
            {browse &&
              renderOption(
                browse,
                <span className={`${styles.optionName} ${styles.browse}`}>
                  {strings.browseLibrary}
                </span>
              )}
            {create &&
              renderOption(
                create,
                <>
                  <Icon
                    src={ICONS.PLUS}
                    size={14}
                    className={styles.optionIcon}
                  />
                  <span className={styles.optionName}>
                    {trimmed ? strings.newPartNamed(trimmed) : strings.newPart}
                  </span>
                </>
              )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
