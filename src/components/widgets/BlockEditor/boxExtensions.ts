import {
  EditorState,
  Prec,
  RangeSetBuilder,
  StateField,
  type ChangeSpec,
  type Extension,
  type Range,
  type Text,
  type TransactionSpec,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  keymap,
  type DecorationSet,
} from '@codemirror/view';
import {
  BOX_TOKEN,
  PRIVATE_CHARS,
  SENTINEL,
  readToken,
  type BoxSpan,
} from './blockDocument';

/** What the box extensions need from the editor that owns them. */
export interface BoxHost {
  /** Whether `key` names a box this editor made. */
  known: (key: string) => boolean;
  /** The element the box's React content is portaled into. */
  mount: (key: string) => HTMLElement;
  unmount: (key: string, dom: HTMLElement) => void;
  /** The box's last measured height, for CodeMirror's height estimate. */
  heightOf: (key: string) => number;
  /** The text a copy of the box puts on the clipboard. */
  textOf: (key: string) => string;
  /** Backspace or Delete would delete the box: the host decides instead. */
  removeRequested: (key: string) => void;
}

/** On a box's element: its key, so the selection marks can find its range. */
const BOX_KEY_ATTR = 'data-box-key';
/** On a box's element while the editor's selection doesn't hold the box. */
export const UNSELECTED_ATTR = 'data-unselected';

interface BoxWidget extends WidgetType {
  readonly key: string;
  readonly host: BoxHost;
}

// Not a `class ... extends WidgetType`: the library compiles to ES5, where a
// subclass constructor calls its parent as a function, and WidgetType is a
// native class that refuses that. WidgetType has no constructor state, so the
// widget is its prototype plus a key and host. One shared prototype keeps
// CodeMirror's `constructor` comparison true between boxes, false otherwise.
function BoxWidgetType() {}
const boxWidgetPrototype: BoxWidget = Object.create(WidgetType.prototype, {
  constructor: { value: BoxWidgetType },
  eq: {
    value(this: BoxWidget, other: BoxWidget) {
      return other.key === this.key && other.host === this.host;
    },
  },
  toDOM: {
    value(this: BoxWidget) {
      const dom = this.host.mount(this.key);
      dom.setAttribute(BOX_KEY_ATTR, this.key);
      return dom;
    },
  },
  destroy: {
    value(this: BoxWidget, dom: HTMLElement) {
      this.host.unmount(this.key, dom);
    },
  },
  estimatedHeight: {
    get(this: BoxWidget) {
      return this.host.heightOf(this.key);
    },
  },
  ignoreEvent: {
    value() {
      return true;
    },
  },
});
BoxWidgetType.prototype = boxWidgetPrototype;

const boxWidget = (key: string, host: BoxHost): BoxWidget =>
  Object.create(boxWidgetPrototype, {
    key: { value: key, enumerable: true },
    host: { value: host, enumerable: true },
  });

/** The key of a line that is exactly one box token, else null. */
function boxKeyOfLine(text: string, host: BoxHost): string | null {
  if (text.charCodeAt(0) !== 0xe000) return null;
  const token = readToken(text, 0);
  return token && token.end === text.length && host.known(token.key)
    ? token.key
    : null;
}

function decorateLines(
  doc: Text,
  from: number,
  to: number,
  host: BoxHost
): Range<Decoration>[] {
  const ranges: Range<Decoration>[] = [];
  const last = doc.lineAt(to).number;
  for (let n = doc.lineAt(from).number; n <= last; n++) {
    const line = doc.line(n);
    const key = boxKeyOfLine(line.text, host);
    if (key) {
      ranges.push(
        Decoration.replace({
          widget: boxWidget(key, host),
          block: true,
        }).range(line.from, line.to)
      );
    }
  }
  return ranges;
}

function decorateAll(doc: Text, host: BoxHost): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const text = doc.toString();
  let pos = text.indexOf(SENTINEL);
  while (pos >= 0) {
    const line = doc.lineAt(pos);
    const key = line.from === pos ? boxKeyOfLine(line.text, host) : null;
    if (key) {
      builder.add(
        line.from,
        line.to,
        Decoration.replace({ widget: boxWidget(key, host), block: true })
      );
    }
    pos = text.indexOf(SENTINEL, line.to);
  }
  return builder.finish();
}

/** The boxes' decorations: mapped through each change, rescanned only on the lines it touched. */
function boxField(host: BoxHost) {
  return StateField.define<DecorationSet>({
    create: state => decorateAll(state.doc, host),
    update(decorations, tr) {
      if (!tr.docChanged) return decorations;
      let next = decorations.map(tr.changes);
      const doc = tr.newDoc;
      tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
        const from = doc.lineAt(fromB).from;
        const to = doc.lineAt(toB).to;
        next = next.update({
          filterFrom: from,
          filterTo: to,
          filter: (start, end) => end < from || start > to,
          add: decorateLines(doc, from, to, host),
          sort: true,
        });
      });
      return next;
    },
    provide: field => [
      EditorView.decorations.from(field),
      EditorView.atomicRanges.of(view => view.state.field(field)),
    ],
  });
}

/** The boxes in document order, read from the decorations (no document scan). */
export function boxSpans(
  state: EditorState,
  field: StateField<DecorationSet>
): BoxSpan[] {
  const spans: BoxSpan[] = [];
  const cursor = state.field(field).iter();
  while (cursor.value) {
    const widget = cursor.value.spec.widget as BoxWidget;
    spans.push({ key: widget.key, from: cursor.from, to: cursor.to });
    cursor.next();
  }
  return spans;
}

/**
 * Keeps every box token on a line of its own: text typed, pasted or joined
 * onto a box's line is moved to the line before or after it, in the same
 * transaction (one undo step).
 */
const boxLinesStayWhole = () =>
  EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged) return tr;
    const doc = tr.newDoc;
    const breaks = new Set<number>();
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => {
      const last = doc.lineAt(toB).number;
      for (let n = doc.lineAt(fromB).number; n <= last; n++) {
        const line = doc.line(n);
        if (line.text.indexOf(SENTINEL) < 0) continue;
        BOX_TOKEN.lastIndex = 0;
        let match: RegExpExecArray | null;
        while ((match = BOX_TOKEN.exec(line.text))) {
          const start = line.from + match.index;
          const end = start + match[0].length;
          if (start > line.from) breaks.add(start);
          if (end < line.to) breaks.add(end);
        }
      }
    });
    if (!breaks.size) return tr;
    const changes: ChangeSpec[] = Array.from(breaks)
      .sort((a, b) => a - b)
      .map(at => ({ from: at, insert: '\n' }));
    return [tr, { changes, sequential: true } as TransactionSpec];
  });

/** Backspace and Delete next to a box: never delete it, never join onto its line. */
function edgeKeys(host: BoxHost, field: StateField<DecorationSet>): Extension {
  const boxAt = (state: EditorState, pos: number, side: 'before' | 'after') => {
    let found: { key: string; from: number; to: number } | null = null;
    state.field(field).between(pos, pos, (from, to, value) => {
      if (
        (side === 'before' && to === pos) ||
        (side === 'after' && from === pos)
      ) {
        found = { key: (value.spec.widget as BoxWidget).key, from, to };
        return false;
      }
      return undefined;
    });
    return found as { key: string; from: number; to: number } | null;
  };

  const run = (forward: boolean) => (view: EditorView) => {
    const { state } = view;
    if (state.readOnly || state.selection.ranges.length > 1) return false;
    const { main } = state.selection;
    if (!main.empty) return false;
    const pos = main.head;
    const { doc } = state;
    const line = doc.lineAt(pos);
    if (!forward) {
      // The box ends right here: Backspace would delete it
      const behind = boxAt(state, pos, 'before');
      if (behind) {
        host.removeRequested(behind.key);
        return true;
      }
      if (pos !== line.from || line.number === 1) return false;
      const above = doc.line(line.number - 1);
      const boxAbove = boxAt(state, above.to, 'before');
      if (boxAbove) {
        // The line under a box: an empty one goes away, else ask
        if (line.length === 0 && line.number < doc.lines) {
          view.dispatch({
            changes: { from: line.from, to: line.from + 1 },
            userEvent: 'delete.backward',
          });
        } else {
          host.removeRequested(boxAbove.key);
        }
        return true;
      }
      const ahead = boxAt(state, pos, 'after');
      if (ahead) {
        // Before a box: an empty line above goes away, else step onto it
        if (above.length === 0) {
          view.dispatch({
            changes: { from: above.from, to: above.from + 1 },
            userEvent: 'delete.backward',
          });
        } else {
          view.dispatch({
            selection: { anchor: above.to },
            userEvent: 'select',
          });
        }
        return true;
      }
      return false;
    }
    const ahead = boxAt(state, pos, 'after');
    if (ahead) {
      host.removeRequested(ahead.key);
      return true;
    }
    if (pos !== line.to || line.number === doc.lines) return false;
    const below = doc.line(line.number + 1);
    const boxBelow = boxAt(state, below.from, 'after');
    if (boxBelow) {
      if (line.length === 0) {
        view.dispatch({
          changes: { from: line.from, to: line.from + 1 },
          userEvent: 'delete.forward',
        });
      } else {
        host.removeRequested(boxBelow.key);
      }
      return true;
    }
    const behind = boxAt(state, pos, 'before');
    if (behind) {
      // After a box: an empty line below goes away (not the last one, which
      // is where typing after the box goes), else step onto it
      if (below.length === 0 && below.number < doc.lines) {
        view.dispatch({
          changes: { from: below.from, to: below.from + 1 },
          userEvent: 'delete.forward',
        });
      } else {
        view.dispatch({
          selection: { anchor: below.from },
          userEvent: 'select',
        });
      }
      return true;
    }
    return false;
  };

  const backward = run(false);
  const forward = run(true);
  return Prec.high(
    keymap.of([
      { key: 'Backspace', run: backward },
      { key: 'Mod-Backspace', run: backward },
      { key: 'Alt-Backspace', run: backward },
      { key: 'Ctrl-Backspace', run: backward },
      { key: 'Delete', run: forward },
      { key: 'Mod-Delete', run: forward },
      { key: 'Alt-Delete', run: forward },
      { key: 'Ctrl-Delete', run: forward },
    ])
  );
}

/** Copy and cut put a box's text on the clipboard; pasted text never carries box tokens. */
function clipboard(host: BoxHost): Extension {
  return [
    EditorView.clipboardOutputFilter.of(text =>
      text.indexOf(SENTINEL) < 0
        ? text
        : text.replace(BOX_TOKEN, token =>
            host.known(token.slice(1)) ? host.textOf(token.slice(1)) : ''
          )
    ),
    EditorView.clipboardInputFilter.of(text => text.replace(PRIVATE_CHARS, '')),
  ];
}

/**
 * The browser's selection highlight stays off a box the editor's selection
 * doesn't hold. A selection that ends where a box's line starts sits, in the
 * DOM, on the line after the box (CodeMirror keeps the DOM selection in
 * lines), so the browser would paint the box as selected though it isn't. A
 * selection begun inside the box, to copy its text, keeps its highlight.
 */
function selectionHighlight(field: StateField<DecorationSet>): Extension {
  const mark = (view: EditorView) => {
    const spans = new Map(
      boxSpans(view.state, field).map(span => [span.key, span])
    );
    const { ranges } = view.state.selection;
    const anchor =
      view.contentDOM.ownerDocument.getSelection()?.anchorNode ?? null;
    view.contentDOM
      .querySelectorAll<HTMLElement>(`[${BOX_KEY_ATTR}]`)
      .forEach(dom => {
        const span = spans.get(dom.getAttribute(BOX_KEY_ATTR) ?? '');
        const held =
          !!span &&
          ranges.some(
            range =>
              !range.empty && range.from <= span.from && range.to >= span.to
          );
        const inside = !!anchor && dom.contains(anchor);
        dom.toggleAttribute(UNSELECTED_ATTR, !held && !inside);
      });
  };

  return [
    ViewPlugin.define(view => {
      const doc = view.contentDOM.ownerDocument;
      let live = true;
      // After the update: CodeMirror writes the DOM and its selection first
      const later = () =>
        queueMicrotask(() => {
          if (live) mark(view);
        });
      const onSelectionChange = () => mark(view);
      doc.addEventListener('selectionchange', onSelectionChange);
      later();
      return {
        update(update) {
          if (
            update.selectionSet ||
            update.docChanged ||
            update.viewportChanged
          )
            later();
        },
        destroy() {
          live = false;
          doc.removeEventListener('selectionchange', onSelectionChange);
        },
      };
    }),
    EditorView.baseTheme({
      [`[${UNSELECTED_ATTR}] ::selection, [${UNSELECTED_ATTR}]::selection`]: {
        backgroundColor: 'transparent',
      },
    }),
  ];
}

/** Everything that makes box lines behave as boxes, plus the field holding them. */
export function boxExtensions(host: BoxHost): {
  extension: Extension;
  field: StateField<DecorationSet>;
} {
  const field = boxField(host);
  return {
    field,
    extension: [
      field,
      boxLinesStayWhole(),
      edgeKeys(host, field),
      clipboard(host),
      selectionHighlight(field),
    ],
  };
}
