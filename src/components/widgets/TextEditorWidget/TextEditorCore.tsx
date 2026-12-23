import React from 'react';
import '@uiw/react-markdown-editor/markdown-editor.css';
import '@uiw/react-markdown-preview/markdown.css';
import MarkdownEditor, {
  type IMarkdownEditor,
  type MarkdownEditorRef,
} from '@uiw/react-markdown-editor';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import { EditorState, type Extension } from '@codemirror/state';
import { completionPopupExtensions } from './completionPopup';
import { rangeRect } from './editorRects';
import styles from './TextEditor.module.scss';

// The editor forwards its ref (that's what MarkdownEditorRef exists for) but
// its published type is a plain FC that hides it — recover the real shape
const MarkdownEditorWithRef =
  MarkdownEditor as unknown as React.ForwardRefExoticComponent<
    IMarkdownEditor & React.RefAttributes<MarkdownEditorRef>
  >;

// Stable extension arrays: an inline array would get a new identity every
// render, making the editor reconfigure itself on every keystroke.
const EDITABLE_EXTENSIONS = [
  EditorView.lineWrapping,
  ...completionPopupExtensions,
];
const READONLY_EXTENSIONS = [
  EditorView.lineWrapping,
  EditorView.editable.of(false),
  EditorState.readOnly.of(true),
];
// The desktop chat composer draws its controls under the text and grows
// instead of scrolling, so the page follows the caret: keep the controls in
// view too. The phone one scrolls inside its docked box instead.
const COMPOSER_CONTROLS_SPACE_PX = 64;
const COMPOSER_EXTENSIONS = [
  ...EDITABLE_EXTENSIONS,
  EditorView.scrollMargins.of(() => ({ bottom: COMPOSER_CONTROLS_SPACE_PX })),
];

// The document variant is plain prose: no markdown language (so no code
// styling), and none of basicSetup's code-editor habits (auto-closed
// brackets, completion, active-line and match highlights, gutters). A
// module constant: a new object would reconfigure the editor.
const DOCUMENT_BASIC_SETUP = {
  lineNumbers: false,
  foldGutter: false,
  highlightActiveLine: false,
  highlightActiveLineGutter: false,
  highlightSelectionMatches: false,
  bracketMatching: false,
  closeBrackets: false,
  closeBracketsKeymap: false,
  autocompletion: false,
  completionKeymap: false,
  indentOnInput: false,
  rectangularSelection: false,
  crosshairCursor: false,
  foldKeymap: false,
  lintKeymap: false,
};
// CodeMirror's base theme assumes a light page (black caret, grey
// selection); the document follows the app's theme instead.
const DOCUMENT_THEME = EditorView.theme({
  '.cm-content': { caretColor: 'var(--color-text-primary)' },
  '.cm-cursor, .cm-dropCursor': {
    borderLeftColor: 'var(--color-text-primary)',
  },
  '.cm-selectionBackground': {
    background:
      'color-mix(in srgb, var(--color-primary) 18%, transparent) !important',
  },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
    background:
      'color-mix(in srgb, var(--color-primary) 28%, transparent) !important',
  },
});
const DOCUMENT_EXTENSIONS = [EditorView.lineWrapping, DOCUMENT_THEME];
const DOCUMENT_READONLY_EXTENSIONS = [
  ...DOCUMENT_EXTENSIONS,
  EditorView.editable.of(false),
  EditorState.readOnly.of(true),
];

/** A selection's document positions (`from <= to`). */
export interface TextEditorSelectionRange {
  from: number;
  to: number;
}

/**
 * Called when the editor's own selection changes (CodeMirror's, not the DOM's:
 * they differ when the selection runs past the rendered viewport). `text` is
 * what a copy of the range would put on the clipboard (after the editor's
 * `EditorView.clipboardOutputFilter`s); `rect` is the range's box in viewport
 * coordinates, null for an empty range or when neither end is on screen.
 * While the editor isn't focused the range is reported empty, at the head.
 */
export type TextEditorSelectionChange = (
  range: TextEditorSelectionRange,
  text: string,
  rect: DOMRect | null
) => void;

function copiedText(state: EditorState, from: number, to: number): string {
  let text = state.sliceDoc(from, to);
  for (const filter of state.facet(EditorView.clipboardOutputFilter)) {
    text = filter(text, state);
  }
  return text;
}

function selectionReporter(
  listener: React.MutableRefObject<TextEditorSelectionChange | undefined>
): Extension {
  return EditorView.updateListener.of(update => {
    const report = listener.current;
    if (!report) return;
    if (!update.selectionSet && !update.docChanged && !update.focusChanged) {
      return;
    }
    const { view, state } = update;
    const { from, to, head } = state.selection.main;
    if ((update.focusChanged && !view.hasFocus) || from === to) {
      report({ from: head, to: head }, '', null);
      return;
    }
    report(
      { from, to },
      copiedText(state, from, to),
      rangeRect(view, from, to)
    );
  });
}

interface TextEditorCoreProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disableCache?: boolean;
  height?: string;
  className?: string;
  'data-testid'?: string;
  readOnly?: boolean;
  maxLength?: number;
  // 'composer': a bare text area for a host that draws its own box
  // 'document': plain prose on the host's sheet, in the reading typeface
  variant?: 'default' | 'seamless' | 'composer' | 'document';
  fullWidth?: boolean;
  compact?: boolean;
  placeholder?: string;
  /**
   * Extra CodeMirror extensions, after the variant's own. Keep the array's
   * identity stable (module constant or memo): a new array reconfigures the
   * editor.
   */
  extensions?: Extension[];
  onSelectionChange?: TextEditorSelectionChange;
}

/** Imperative surface the editor exposes to its host (via ref). */
export interface TextEditorHandle {
  /** Focus the editor with the caret after the last character. */
  focusEnd: () => void;
  /** The CodeMirror view, for the host's own transactions; null until it mounts. */
  view: () => EditorView | null;
}

const TextEditorCore = React.forwardRef<TextEditorHandle, TextEditorCoreProps>(
  function TextEditorCore(
    {
      id,
      value,
      onChange,
      disableCache = false,
      height = '50vh',
      className = '',
      'data-testid': testId,
      readOnly = false,
      maxLength,
      variant = 'default',
      fullWidth = false,
      compact = false,
      placeholder,
      extensions,
      onSelectionChange,
    }: TextEditorCoreProps,
    ref
  ): React.ReactElement {
    const editorRef = React.useRef<MarkdownEditorRef>(null);
    const documentRef = React.useRef<ReactCodeMirrorRef>(null);
    const selectionListenerRef = React.useRef(onSelectionChange);
    selectionListenerRef.current = onSelectionChange;
    const reportsSelection = Boolean(onSelectionChange);

    React.useImperativeHandle(ref, () => {
      const currentView = () =>
        documentRef.current?.view ??
        editorRef.current?.editor?.current?.view ??
        null;
      return {
        focusEnd: () => {
          const view = currentView();
          if (!view) return;
          view.focus();
          view.dispatch({
            selection: { anchor: view.state.doc.length },
            scrollIntoView: true,
          });
        },
        view: currentView,
      };
    });

    const isDocument = variant === 'document';
    const editorExtensions = React.useMemo(() => {
      const base = isDocument
        ? readOnly
          ? DOCUMENT_READONLY_EXTENSIONS
          : DOCUMENT_EXTENSIONS
        : readOnly
          ? READONLY_EXTENSIONS
          : variant === 'composer' && !compact
            ? COMPOSER_EXTENSIONS
            : EDITABLE_EXTENSIONS;
      if (!reportsSelection && !extensions) return base;
      return [
        ...base,
        ...(reportsSelection ? [selectionReporter(selectionListenerRef)] : []),
        ...(extensions ?? []),
      ];
    }, [isDocument, readOnly, variant, compact, reportsSelection, extensions]);

    const handleChange = React.useCallback(
      (newValue: string) => {
        if (maxLength && newValue.length > maxLength) {
          onChange(newValue.slice(0, maxLength));
        } else {
          onChange(newValue);
        }
      },
      [maxLength, onChange]
    );

    return (
      <div
        className={`${styles.container} ${variant !== 'default' ? styles[variant] : ''} ${fullWidth ? styles.fullWidth : ''} ${compact ? styles.compact : ''} ${className}`}
        data-testid={testId}
        style={height === '100%' ? { height: '100%' } : {}}
      >
        <div
          className={styles.editorWrapper}
          style={height === '100%' ? { height: '100%' } : {}}
        >
          <div
            className={styles.innerContainer}
            style={height === '100%' ? { height: '100%' } : {}}
          >
            {/* Ghost spacer for perfect centering */}
            <div className={styles.spacer} />
            <div
              className={styles.mdxEditorRoot}
              style={
                height === '100%'
                  ? { height: '100%', display: 'flex', flexDirection: 'column' }
                  : {}
              }
            >
              {isDocument ? (
                // No toolbar or preview to host, so CodeMirror itself: with
                // stable props it never reconfigures on a re-render (the
                // markdown editor's wrapper does, on every keystroke)
                <CodeMirror
                  ref={documentRef}
                  value={value}
                  onChange={handleChange}
                  height={height}
                  placeholder={placeholder}
                  className={styles.markdownEditor}
                  extensions={editorExtensions}
                  basicSetup={DOCUMENT_BASIC_SETUP}
                  theme="none"
                />
              ) : (
                <MarkdownEditorWithRef
                  ref={editorRef}
                  value={value}
                  onChange={handleChange}
                  height={height}
                  visible={false}
                  enablePreview={false}
                  showToolbar={false}
                  placeholder={placeholder}
                  className={styles.markdownEditor}
                  extensions={editorExtensions}
                />
              )}
            </div>
            <div className={styles.controlsRow}></div>
          </div>
        </div>
      </div>
    );
  }
);

export default TextEditorCore;
