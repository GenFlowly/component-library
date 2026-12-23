import React from 'react';
import { createPortal } from 'react-dom';
import type { EditorView } from '@codemirror/view';
import TextEditorCore, {
  type TextEditorHandle,
  type TextEditorSelectionChange,
} from '../TextEditorWidget/TextEditorCore';
import type { Block, BoxBlock } from './blockDocument';
import {
  BlockEditorModel,
  type BlockEditorPartApi,
  type ModelProps,
} from './blockEditorModel';
import type { SlashKey } from './slashTrigger';
import styles from './BlockEditor.module.scss';

export type {
  Block,
  BoxBlock,
  NewPartBlock,
  PartBlock,
  TextBlock,
} from './blockDocument';
export type { BlockEditorPartApi } from './blockEditorModel';
export type { SlashKey } from './slashTrigger';
export { HEADING_CLASS, isHeadingLine } from './headingMarks';

export interface BlockEditorLabels {
  /** The text area's accessible name. */
  editor: string;
}

const DEFAULT_LABELS: BlockEditorLabels = {
  editor: 'Instruction text',
};

export interface BlockEditorProps {
  /** The content: text, part and newpart blocks (the I-8 contract). */
  value: Block[];
  /**
   * Every change, as blocks: adjacent text merges into one text block, empty
   * text is dropped, and a box keeps its block object (by its key in the
   * document). Pass the array back as `value` unchanged.
   */
  onChange: (blocks: Block[]) => void;
  /**
   * Draws a box (the host's PartBox). Called again only when the box's block,
   * its index or this function changes, so keep it stable (useCallback). `api`
   * is stable per box.
   */
  renderPart: (
    block: BoxBlock,
    index: number,
    api: BlockEditorPartApi
  ) => React.ReactNode;
  /** A box's saved text, for copy and the word count. Default: a new part's own text. */
  partText?: (block: BoxBlock) => string;
  /**
   * Backspace or Delete reached the box at `index`: the editor never deletes
   * a box on its own (a selection that spans one still deletes it, undoably).
   * Act through the handle's `partApi(index)` so the change can be undone.
   */
  onRemoveRequest?: (index: number) => void;
  /**
   * A `/` at the start of a word opened a query, or its text changed: what
   * follows the `/` up to the caret, and the caret's box in viewport
   * coordinates (null when it isn't drawn). Mount the picker there and finish
   * with the handle's `completeSlash`.
   */
  onSlash?: (query: string, caretRect: DOMRect | null) => void;
  /** The query closed: Escape, a space, the caret left it, or its `/` was deleted. */
  onSlashCancel?: () => void;
  /** ArrowUp, ArrowDown, Enter or Tab while a query is open; return true to take the key. */
  onSlashKey?: (key: SlashKey) => boolean;
  /**
   * The editor's own selection (see TextEditorSelectionChange): `text` is what
   * a copy gives (a box's text for a box), `rect` the range's box. This is the
   * feed for SelectionPill's `selection` prop ("Make this a part").
   */
  onSelectionChange?: TextEditorSelectionChange;
  placeholder?: string;
  readOnly?: boolean;
  labels?: Partial<BlockEditorLabels>;
  className?: string;
  id?: string;
  'data-testid'?: string;
}

export interface BlockEditorHandle {
  /** Put a box at the caret or at the end; returns its index in the new blocks. */
  insertPartAt: (at: 'cursor' | 'end', block: BoxBlock) => number;
  /**
   * Swap the selection for a box ("Make this a part"); returns the selected
   * text, or null when the selection is empty or holds a box.
   */
  replaceSelectionWithPart: (block: BoxBlock) => string | null;
  /** Replace the open `/query` with a box; returns its index, or null when no query is open. */
  completeSlash: (block: BoxBlock) => number | null;
  /** Close the open query without calling onSlashCancel. */
  cancelSlash: () => void;
  /** What the box at `index` can do (the api renderPart gets); null if it isn't a box. */
  partApi: (index: number) => BlockEditorPartApi | null;
  focus: () => void;
  /** Words in the text blocks plus the boxes' text (partText). */
  wordCount: () => number;
  /** The CodeMirror view, for the host's own transactions. */
  view: () => EditorView | null;
}

// Re-rendered only when its props change (they are stable while typing), so a
// box mounting or the host re-rendering never touches CodeMirror
const DocumentEditor = React.memo(TextEditorCore);

const PartSlot = React.memo(function PartSlot({
  block,
  index,
  api,
  renderPart,
}: {
  block: BoxBlock;
  index: number;
  api: BlockEditorPartApi;
  renderPart: BlockEditorProps['renderPart'];
}) {
  return <>{renderPart(block, index, api)}</>;
});

/**
 * The instruction sheet: one CodeMirror document holding text and part boxes,
 * so the caret, selection, undo and copy behave like a plain text editor's.
 * Each box is a line with a private-use token, drawn as an atomic block
 * widget whose content the host renders (renderPart) through a portal.
 * Lines that read as headings show bold; the text is never changed.
 */
const BlockEditor = React.forwardRef<BlockEditorHandle, BlockEditorProps>(
  function BlockEditor(
    {
      value,
      onChange,
      renderPart,
      partText,
      onRemoveRequest,
      onSlash,
      onSlashCancel,
      onSlashKey,
      onSelectionChange,
      placeholder,
      readOnly = false,
      labels,
      className,
      id = 'block-editor',
      'data-testid': testId,
    },
    ref
  ) {
    const text: BlockEditorLabels = { ...DEFAULT_LABELS, ...labels };
    const coreRef = React.useRef<TextEditorHandle>(null);
    const propsRef = React.useRef<ModelProps>(null!);
    propsRef.current = {
      onChange,
      partText,
      onRemoveRequest,
      onSlash,
      onSlashCancel,
      onSlashKey,
      editorLabel: text.editor,
    };
    const selectionRef = React.useRef(onSelectionChange);
    selectionRef.current = onSelectionChange;

    const [model] = React.useState(
      () =>
        new BlockEditorModel(
          () => propsRef.current,
          () => coreRef.current?.view() ?? null,
          styles.box,
          value
        )
    );
    const [, rerender] = React.useReducer((n: number) => n + 1, 0);

    React.useLayoutEffect(() => {
      const unsubscribe = model.subscribe(rerender);
      rerender();
      return unsubscribe;
    }, [model]);
    React.useLayoutEffect(() => model.sync(value), [model, value]);
    React.useEffect(() => () => model.dispose(), [model]);

    const handleDoc = React.useCallback(
      (doc: string) => model.docChanged(doc),
      [model]
    );
    const handleSelection = React.useCallback<TextEditorSelectionChange>(
      (range, selected, rect) => selectionRef.current?.(range, selected, rect),
      []
    );

    React.useImperativeHandle(
      ref,
      () => ({
        insertPartAt: (at, block) => model.insertBox(at, block),
        replaceSelectionWithPart: block => model.replaceSelection(block),
        completeSlash: block => model.completeSlash(block),
        cancelSlash: () => model.cancelSlash(),
        partApi: index => model.apiAt(index),
        focus: () => coreRef.current?.view()?.focus(),
        wordCount: () => model.wordCount(),
        view: () => coreRef.current?.view() ?? null,
      }),
      [model]
    );

    return (
      <div
        className={`${styles.blockEditor} ${className ?? ''}`}
        data-testid={testId}
      >
        <DocumentEditor
          ref={coreRef}
          id={id}
          value={model.syncedDoc}
          onChange={handleDoc}
          variant="document"
          fullWidth
          height="auto"
          readOnly={readOnly}
          placeholder={placeholder}
          extensions={model.extensions}
          onSelectionChange={onSelectionChange ? handleSelection : undefined}
        />
        {model
          .slots()
          .map(slot =>
            createPortal(
              <PartSlot
                block={slot.block}
                index={slot.index}
                api={model.api(slot.key)}
                renderPart={renderPart}
              />,
              slot.dom,
              slot.key
            )
          )}
      </div>
    );
  }
);

export default BlockEditor;
