import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styles from './TemplateField.module.scss';
import tagStyles from './VariableTag.module.scss';
import InfoTip from '../../common/InfoTip/InfoTip';
import VariableTag, {
  BUILTIN_SOURCE,
  tagColorOf,
  tagIconOf,
} from './VariableTag';
import {
  groupBySource,
  isReadable,
  parseTemplate,
  partsOf,
  ReadableKey,
  replaceVariable,
  sourceOf,
  variableLabel,
} from './variables';

export interface TemplateFieldLabels {
  variables: string;
  addVariable: string;
  tapToAdd: string;
  start: string;
  fromStep: string;
  pickerTitle: string;
  search: string;
  earlier: string;
  later: string;
  laterNote: string;
  laterFrom: string;
  pickerNote: string;
  noMatches: string;
  notAvailable: string;
  notAvailableLong: string;
  comesFrom: string;
  comesFromRun: string;
  useWhichPart: string;
  remove: string;
  done: string;
  saveToSee: string;
}

export const DEFAULT_TEMPLATE_FIELD_LABELS: TemplateFieldLabels = {
  variables: 'Variables',
  addVariable: '+ Variables',
  tapToAdd: 'Tap a variable to add it.',
  start: 'Start',
  fromStep: 'From {step}',
  pickerTitle: 'Choose a variable',
  search: 'Search variables',
  earlier: 'Values from earlier steps',
  later: 'Later in the flow',
  laterNote: 'Not ready yet at this step.',
  laterFrom: 'from {step}',
  pickerNote:
    'Pick one to add it where the cursor is. Greyed ones come after this step, so this step can’t use them.',
  noMatches: 'No variables match.',
  notAvailable: 'Not available here',
  notAvailableLong:
    'Not available here: no step before this one gives this value.',
  comesFrom: 'Comes from {step}.',
  comesFromRun:
    'Comes from Start: what the person asked, and the run’s own values.',
  useWhichPart: 'Use which part',
  remove: 'Remove',
  done: 'Done',
  saveToSee: 'Save the agent to see the values from earlier steps.',
};

/** The run's labelled values, for a step the agent check hasn't seen yet. */
const RUN_VALUES: ReadableKey[] = [
  { key: 'original_query', label: 'Question', sourceType: BUILTIN_SOURCE },
  { key: 'current_date', label: 'Today’s date', sourceType: BUILTIN_SOURCE },
];

/**
 * Run values every template may read that the check doesn't list (the
 * runtime's own state), so they never show as "Not available here".
 */
const UNLISTED_RUN_VALUES = [
  'query',
  'context',
  'chunks_text',
  'web_context',
  'rewritten_query',
  'customer_id',
  'client',
  'data_type',
  'request_source',
  'query_intent',
  'needs_rewrite',
  'llm_provider',
  'llm_model',
  'request_system_prompt',
  'memories_block',
  'web_search_answer',
  'turn_id',
  'agent_depth',
  'error',
  'loop_pass',
  'item_index',
];

const EDITOR_TEXT = 3; // Node.TEXT_NODE

function serializeNodes(nodes: ArrayLike<Node>): string {
  let out = '';
  Array.from(nodes).forEach((node, index, all) => {
    if (node.nodeType === EDITOR_TEXT) {
      out += node.textContent ?? '';
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.dataset.key) {
      out += `{${node.dataset.key}}`;
    } else if (node.tagName === 'BR') {
      // The browser's placeholder line break after the last line isn't text.
      if (index < all.length - 1) out += '\n';
    } else {
      const inner = serializeNodes(node.childNodes);
      const block = node.tagName === 'DIV' || node.tagName === 'P';
      out += block && out && !out.endsWith('\n') ? `\n${inner}` : inner;
    }
  });
  return out;
}

/**
 * How many placeholders the text holds before `tag`. Typed ones count too:
 * they stay plain text until the field is left, and replaceVariable counts
 * every `{key}` in the text.
 */
function placeholdersBefore(editor: HTMLElement, tag: HTMLElement): number {
  const range = document.createRange();
  range.setStart(editor, 0);
  range.setEndBefore(tag);
  const text = serializeNodes(range.cloneContents().childNodes);
  return parseTemplate(text).filter(part => part.kind === 'variable').length;
}

export interface TemplateFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** What this step can read; null while the check hasn't seen it (no error tags then). */
  readable: ReadableKey[] | null;
  /** Values only later steps can read, greyed in the picker. */
  later?: ReadableKey[];
  stepName: (stepId: string) => string;
  colorOfType: (nodeType: string) => string | undefined;
  placeholder?: string;
  labels?: Partial<TemplateFieldLabels>;
  'aria-label': string;
  'data-testid'?: string;
}

interface OpenTag {
  index: number;
  key: string;
  top: number;
  left: number;
}

/**
 * A template as text with tags: `{key}` placeholders show as the values'
 * names and are deleted, copied and pasted whole; the text it gives back
 * keeps the placeholders exactly. Under it, the values this step can use.
 */
export default function TemplateField({
  value,
  onChange,
  readable,
  later = [],
  stepName,
  colorOfType,
  placeholder,
  labels: labelsProp,
  'aria-label': ariaLabel,
  'data-testid': testId = 'template-field',
}: TemplateFieldProps): React.ReactElement {
  const labels = { ...DEFAULT_TEMPLATE_FIELD_LABELS, ...labelsProp };
  const offered = readable ?? RUN_VALUES;
  const known = useMemo(() => [...offered, ...later], [offered, later]);
  const editorRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const savedRange = useRef<Range | null>(null);
  const [openTag, setOpenTag] = useState<OpenTag | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');

  const canRead = (key: string) =>
    readable === null ||
    isReadable(key, readable) ||
    UNLISTED_RUN_VALUES.includes(key.split('.')[0]);
  const sourceName = (source: ReadableKey | undefined) =>
    !source?.sourceStepId ? labels.start : stepName(source.sourceStepId);

  const buildTag = (key: string): HTMLElement => {
    const source = sourceOf(key, known);
    const error = !canRead(key);
    const sourceType = source?.sourceType ?? (error ? '' : BUILTIN_SOURCE);
    const tag = document.createElement('span');
    tag.className = `${tagStyles.tag} ${styles.inlineTag} ${
      error ? tagStyles.error : ''
    }`;
    tag.setAttribute('contenteditable', 'false');
    tag.dataset.key = key;
    tag.title = error ? labels.notAvailable : sourceName(source);
    const color = tagColorOf(sourceType, colorOfType);
    if (color && !error) tag.style.setProperty('--tag-color', color);
    const icon = document.createElement('span');
    icon.className = tagStyles.icon;
    icon.setAttribute('aria-hidden', 'true');
    const glyph = document.createElement('span');
    const url = `url(${tagIconOf(sourceType)})`;
    glyph.className = styles.glyph;
    glyph.style.setProperty('mask-image', url);
    glyph.style.setProperty('-webkit-mask-image', url);
    icon.appendChild(glyph);
    const label = document.createElement('span');
    label.className = tagStyles.label;
    label.textContent = variableLabel(key, known);
    tag.append(icon, label);
    return tag;
  };

  /** Where a range sits, counted in the text the field gives back. */
  const offsetOf = (range: Range): number | null => {
    const editor = editorRef.current;
    if (!editor || !editor.contains(range.startContainer)) return null;
    const before = document.createRange();
    before.selectNodeContents(editor);
    before.setEnd(range.startContainer, range.startOffset);
    return serializeNodes(before.cloneContents().childNodes).length;
  };

  /** A collapsed range at `offset` in the given-back text; never inside a tag. */
  const rangeAt = (offset: number): Range => {
    const editor = editorRef.current as HTMLDivElement;
    const range = document.createRange();
    let left = offset;
    for (const node of Array.from(editor.childNodes)) {
      const length =
        node.nodeType === EDITOR_TEXT
          ? (node.textContent ?? '').length
          : serializeNodes([node]).length;
      if (left <= length) {
        if (node.nodeType === EDITOR_TEXT) range.setStart(node, left);
        else if (left === 0) range.setStartBefore(node);
        else range.setStartAfter(node);
        range.collapse(true);
        return range;
      }
      left -= length;
    }
    range.selectNodeContents(editor);
    range.collapse(false);
    return range;
  };

  const draw = (text: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    // The remembered cursor keeps its place in the text across the redraw.
    const caret = savedRange.current ? offsetOf(savedRange.current) : null;
    editor.textContent = '';
    parseTemplate(text).forEach(part =>
      editor.appendChild(
        part.kind === 'text'
          ? document.createTextNode(part.text)
          : buildTag(part.key)
      )
    );
    shown.current = text;
    savedRange.current =
      caret === null ? null : rangeAt(Math.min(caret, text.length));
  };

  /** A placeholder typed by hand, still plain text. */
  const hasTypedPlaceholder = () =>
    Array.from(editorRef.current?.childNodes ?? []).some(
      node =>
        node.nodeType === EDITOR_TEXT &&
        parseTemplate(node.textContent ?? '').some(p => p.kind === 'variable')
    );

  // Names and readability arrive with the agent check: redraw then too.
  const tagsKey = JSON.stringify([readable, later]);
  const drawnTags = useRef(tagsKey);
  useLayoutEffect(() => {
    if (value !== shown.current || tagsKey !== drawnTags.current) {
      drawnTags.current = tagsKey;
      draw(value);
    }
    // `draw` reads the latest labels; these are what decide a redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, tagsKey]);

  const emit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const text = serializeNodes(editor.childNodes);
    shown.current = text;
    if (text !== value) onChange(text);
  };

  const rememberRange = () => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || selection.rangeCount === 0 || !editor) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.startContainer)) {
      savedRange.current = range.cloneRange();
    }
  };

  const placeCaretAfter = (node: Node) => {
    const range = document.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    savedRange.current = range;
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const insertNodes = (nodes: Node[]) => {
    const editor = editorRef.current;
    if (!editor || nodes.length === 0) return;
    const range =
      savedRange.current && editor.contains(savedRange.current.startContainer)
        ? savedRange.current
        : null;
    const fragment = document.createDocumentFragment();
    nodes.forEach(n => fragment.appendChild(n));
    if (range) {
      range.deleteContents();
      range.insertNode(fragment);
    } else {
      editor.appendChild(fragment);
    }
    placeCaretAfter(nodes[nodes.length - 1]);
    emit();
  };

  const insertVariable = (key: string) => {
    insertNodes([buildTag(key)]);
    setPickerOpen(false);
  };

  /** The node just before a collapsed caret, skipping empty text. */
  const nodeBeforeCaret = (): Node | null => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !selection.isCollapsed || selection.rangeCount === 0) {
      return null;
    }
    const range = selection.getRangeAt(0);
    let before: Node | null = null;
    if (range.startContainer === editor) {
      before = editor.childNodes[range.startOffset - 1] ?? null;
    } else if (
      range.startContainer.nodeType === EDITOR_TEXT &&
      range.startOffset === 0
    ) {
      before = range.startContainer.previousSibling;
    }
    while (before && before.nodeType === EDITOR_TEXT && !before.textContent) {
      before = before.previousSibling;
    }
    return before;
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Backspace') {
      const before = nodeBeforeCaret();
      if (before instanceof HTMLElement && before.dataset.key) {
        e.preventDefault();
        const anchor = before.previousSibling;
        before.remove();
        if (anchor) placeCaretAfter(anchor);
        emit();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      rememberRange();
      insertNodes([document.createTextNode('\n')]);
    }
  };

  const onCopy = (e: React.ClipboardEvent<HTMLDivElement>, cut: boolean) => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      return;
    }
    const range = selection.getRangeAt(0);
    e.clipboardData.setData(
      'text/plain',
      serializeNodes(range.cloneContents().childNodes)
    );
    e.preventDefault();
    if (cut) {
      range.deleteContents();
      emit();
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    rememberRange();
    insertNodes(
      parseTemplate(e.clipboardData.getData('text/plain')).map(part =>
        part.kind === 'text'
          ? document.createTextNode(part.text)
          : buildTag(part.key)
      )
    );
  };

  const onEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
    const editor = editorRef.current;
    const box = boxRef.current;
    if (!tag || !editor || !box) return;
    const index = placeholdersBefore(editor, tag);
    const tagRect = tag.getBoundingClientRect();
    const boxRect = box.getBoundingClientRect();
    setPickerOpen(false);
    setOpenTag({
      index,
      key: tag.dataset.key ?? '',
      top: tagRect.bottom - boxRect.top + 6,
      left: Math.max(0, tagRect.left - boxRect.left),
    });
  };

  useEffect(() => {
    if (!openTag && !pickerOpen) return undefined;
    const close = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) {
        setOpenTag(null);
        setPickerOpen(false);
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenTag(null);
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [openTag, pickerOpen]);

  /** A value's tags: an item's parts one by one, anything else whole. */
  const choicesOf = (value: ReadableKey): string[] =>
    value.key === 'item' && value.fields?.length
      ? value.fields
          .filter(f => !f.includes('.') && f !== 'result' && f !== 'error')
          .map(f => `item.${f}`)
      : [value.key];

  const tagFor = (
    key: string,
    opts: {
      disabled?: boolean;
      error?: boolean;
      onClick?: () => void;
      testId?: string;
    } = {}
  ) => {
    const source = sourceOf(key, known);
    const sourceType = source?.sourceType ?? (opts.error ? '' : BUILTIN_SOURCE);
    return (
      <VariableTag
        key={key}
        label={variableLabel(key, known)}
        sourceType={sourceType}
        color={opts.error ? undefined : tagColorOf(sourceType, colorOfType)}
        error={opts.error}
        errorText={labels.notAvailable}
        disabled={opts.disabled}
        onClick={opts.onClick}
        title={sourceName(source)}
        data-testid={opts.testId}
      />
    );
  };

  const groups = groupBySource(offered);
  const query = search.trim().toLowerCase();
  const matches = (key: string) =>
    !query || variableLabel(key, known).toLowerCase().includes(query);

  const open = openTag;
  const openSource = open ? sourceOf(open.key, known) : undefined;
  const openParts = open ? partsOf(open.key, known) : [];

  return (
    <div className={styles.field} ref={boxRef} data-testid={testId}>
      <div
        ref={editorRef}
        className={styles.editor}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={ariaLabel}
        data-placeholder={placeholder}
        onInput={() => {
          rememberRange();
          emit();
        }}
        onKeyDown={onKeyDown}
        onKeyUp={rememberRange}
        onMouseUp={rememberRange}
        onBlur={() => {
          rememberRange();
          // Placeholders typed by hand become tags once the field is left.
          if (hasTypedPlaceholder()) draw(value);
        }}
        onCopy={e => onCopy(e, false)}
        onCut={e => onCopy(e, true)}
        onPaste={onPaste}
        onClick={onEditorClick}
        data-testid={`${testId}-editor`}
      />

      <div className={styles.variables}>
        <div className={styles.variablesHead}>
          <span className={styles.variablesTitle}>
            {labels.variables}
            <InfoTip
              text={labels.tapToAdd}
              data-testid={`${testId}-variables-info`}
            />
          </span>
          <span className={styles.spacer} />
          <button
            type="button"
            className={styles.link}
            aria-expanded={pickerOpen}
            onClick={() => {
              setOpenTag(null);
              setPickerOpen(o => !o);
            }}
            data-testid={`${testId}-picker-toggle`}
          >
            {labels.addVariable}
          </button>
        </div>
        {groups.map(group => (
          <div
            key={group.sourceStepId ?? 'run'}
            className={styles.group}
            data-testid={`${testId}-group-${group.sourceStepId ?? 'run'}`}
          >
            <span className={styles.groupTitle}>
              {labels.fromStep.replace(
                '{step}',
                group.sourceStepId ? stepName(group.sourceStepId) : labels.start
              )}
            </span>
            {group.values.flatMap(choicesOf).map(key =>
              tagFor(key, {
                onClick: () => insertVariable(key),
                testId: `${testId}-use-${key}`,
              })
            )}
          </div>
        ))}
        {readable === null && (
          <span className={styles.hint}>{labels.saveToSee}</span>
        )}
      </div>

      {pickerOpen && (
        <div
          className={styles.popover}
          role="dialog"
          aria-label={labels.pickerTitle}
          data-testid={`${testId}-picker`}
        >
          <div className={styles.popoverTitle}>
            {labels.pickerTitle}
            <InfoTip
              text={labels.pickerNote}
              data-testid={`${testId}-picker-info`}
            />
          </div>
          <input
            className={styles.search}
            value={search}
            placeholder={labels.search}
            aria-label={labels.search}
            onChange={e => setSearch(e.target.value)}
            data-testid={`${testId}-picker-search`}
          />
          <div className={styles.pickerSection}>{labels.earlier}</div>
          {groups.map(group => {
            const keys = group.values.flatMap(choicesOf).filter(matches);
            if (keys.length === 0) return null;
            return (
              <div
                key={group.sourceStepId ?? 'run'}
                className={styles.pickerGroup}
              >
                <span className={styles.groupTitle}>
                  {group.sourceStepId
                    ? stepName(group.sourceStepId)
                    : labels.start}
                </span>
                {keys.map(key =>
                  tagFor(key, {
                    onClick: () => insertVariable(key),
                    testId: `${testId}-pick-${key}`,
                  })
                )}
              </div>
            );
          })}
          {later.some(v => matches(v.key)) && (
            <>
              <div className={styles.pickerSection}>
                {labels.later}
                <InfoTip
                  text={labels.laterNote}
                  data-testid={`${testId}-later-info`}
                />
              </div>
              {later
                .filter(v => matches(v.key))
                .map(v => (
                  <div key={v.key} className={styles.laterRow}>
                    {tagFor(v.key, {
                      disabled: true,
                      onClick: () => undefined,
                      testId: `${testId}-pick-${v.key}`,
                    })}
                    <span className={styles.hint}>
                      {labels.laterFrom.replace('{step}', sourceName(v))}
                    </span>
                  </div>
                ))}
            </>
          )}
          {!groups.some(g => g.values.flatMap(choicesOf).some(matches)) &&
            !later.some(v => matches(v.key)) && (
              <span className={styles.hint}>{labels.noMatches}</span>
            )}
        </div>
      )}

      {open && (
        <div
          className={styles.popover}
          style={{ top: open.top, left: open.left }}
          role="dialog"
          aria-label={variableLabel(open.key, known)}
          data-testid={`${testId}-tag-popover`}
        >
          <div className={styles.popoverHead}>
            {tagFor(open.key, { error: !canRead(open.key) })}
          </div>
          <span className={canRead(open.key) ? styles.hint : styles.errorText}>
            {!canRead(open.key)
              ? labels.notAvailableLong
              : openSource?.sourceStepId
                ? labels.comesFrom.replace('{step}', sourceName(openSource))
                : labels.comesFromRun}
          </span>
          {openParts.length > 0 && (
            <div
              className={styles.parts}
              role="radiogroup"
              aria-label={labels.useWhichPart}
            >
              <span className={styles.groupTitle}>{labels.useWhichPart}</span>
              {openParts.map(part => (
                <label key={part.key} className={styles.part}>
                  <input
                    type="radio"
                    name={`${testId}-part`}
                    checked={part.key === open.key}
                    onChange={() => {
                      onChange(replaceVariable(value, open.index, part.key));
                      setOpenTag({ ...open, key: part.key });
                    }}
                    data-testid={`${testId}-part-${part.key}`}
                  />
                  {part.label}
                </label>
              ))}
            </div>
          )}
          <div className={styles.popoverActions}>
            <button
              type="button"
              className={styles.removeLink}
              onClick={() => {
                onChange(replaceVariable(value, open.index, null));
                setOpenTag(null);
              }}
              data-testid={`${testId}-tag-remove`}
            >
              {labels.remove}
            </button>
            <span className={styles.spacer} />
            <button
              type="button"
              className={styles.link}
              onClick={() => setOpenTag(null)}
              data-testid={`${testId}-tag-done`}
            >
              {labels.done}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
