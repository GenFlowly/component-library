import {
  Annotation,
  Prec,
  StateEffect,
  StateField,
  type EditorSelection,
  type Extension,
  type Text,
  type Transaction,
} from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { caretRect } from '../TextEditorWidget/editorRects';

/** Keys a host's picker can take while a `/` query is open. */
export type SlashKey = 'ArrowUp' | 'ArrowDown' | 'Enter' | 'Tab';

export interface SlashHost {
  /** The query (what follows the `/`, up to the caret) and the caret's box. */
  onSlash: (query: string, caretRect: DOMRect | null) => void;
  /** The query was abandoned: Escape, whitespace, the caret left it, the `/` went. */
  onCancel: () => void;
  /** A picker key while the query is open; true means the host took it. */
  onKey: (key: SlashKey) => boolean;
}

/** Marks a transaction that ends the query on the host's behalf (no onCancel). */
export const slashSettled = Annotation.define<boolean>();
const closeSlash = StateEffect.define<null>();

/** Where an open query's `/` is. */
export interface SlashState {
  from: number;
}

const precededBySpace = (doc: Text, pos: number) =>
  pos === 0 || /\s/.test(doc.sliceString(pos - 1, pos));

function opened(tr: Transaction): SlashState | null {
  if (!tr.isUserEvent('input.type')) return null;
  let slashAt = -1;
  let count = 0;
  tr.changes.iterChanges((_fromA, _toA, _fromB, toB, inserted) => {
    count++;
    const text = inserted.toString();
    if (text.endsWith('/') && !text.slice(0, -1).trim()) slashAt = toB - 1;
  });
  if (count !== 1 || slashAt < 0) return null;
  const head = tr.newSelection.main;
  if (!head.empty || head.head !== slashAt + 1) return null;
  return precededBySpace(tr.newDoc, slashAt) ? { from: slashAt } : null;
}

function stillOpen(
  slash: SlashState,
  doc: Text,
  selection: EditorSelection
): boolean {
  const { main } = selection;
  if (!main.empty || main.head <= slash.from) return false;
  if (doc.sliceString(slash.from, slash.from + 1) !== '/') return false;
  if (doc.lineAt(slash.from).to < main.head) return false;
  return !/\s/.test(doc.sliceString(slash.from + 1, main.head));
}

/**
 * The `/` trigger: a `/` typed at the start of a word opens a query that
 * follows the caret until Escape, whitespace, the caret leaving it, or the
 * host settling it.
 */
export function slashTrigger(host: SlashHost): {
  extension: Extension;
  field: StateField<SlashState | null>;
} {
  const field = StateField.define<SlashState | null>({
    create: () => null,
    update(slash, tr) {
      for (const effect of tr.effects) if (effect.is(closeSlash)) return null;
      let next = slash;
      if (next && tr.docChanged) {
        next = { from: tr.changes.mapPos(next.from, 1) };
      }
      if (!next && tr.docChanged) next = opened(tr);
      if (next && (tr.docChanged || tr.selection)) {
        if (!stillOpen(next, tr.newDoc, tr.newSelection)) next = null;
      }
      return next;
    },
  });

  let lastQuery: string | null = null;
  const report = EditorView.updateListener.of(update => {
    const before = update.startState.field(field);
    const after = update.state.field(field);
    if (after) {
      const head = update.state.selection.main.head;
      const query = update.state.doc.sliceString(after.from + 1, head);
      if (!before || before.from !== after.from || query !== lastQuery) {
        lastQuery = query;
        host.onSlash(query, caretRect(update.view, head));
      }
      return;
    }
    if (before) {
      lastQuery = null;
      if (!update.transactions.some(tr => tr.annotation(slashSettled))) {
        host.onCancel();
      }
    }
  });

  const pickerKey = (key: SlashKey) => (view: EditorView) =>
    Boolean(view.state.field(field)) && host.onKey(key);

  const keys = Prec.highest(
    keymap.of([
      {
        key: 'Escape',
        run: view => {
          if (!view.state.field(field)) return false;
          view.dispatch({ effects: closeSlash.of(null) });
          return true;
        },
      },
      { key: 'ArrowUp', run: pickerKey('ArrowUp') },
      { key: 'ArrowDown', run: pickerKey('ArrowDown') },
      { key: 'Enter', run: pickerKey('Enter') },
      { key: 'Tab', run: pickerKey('Tab') },
    ])
  );

  return { field, extension: [field, report, keys] };
}

/** Ends an open query without telling the host (it asked for it). */
export const settleSlash = (view: EditorView) =>
  view.dispatch({
    effects: closeSlash.of(null),
    annotations: slashSettled.of(true),
  });
