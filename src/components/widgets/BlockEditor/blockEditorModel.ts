import {
  EditorSelection,
  Transaction,
  type Extension,
  type StateField,
} from '@codemirror/state';
import { EditorView, type DecorationSet } from '@codemirror/view';
import { isolateHistory } from '@codemirror/commands';
import {
  blocksToDoc,
  boxToken,
  countWords,
  diffDocs,
  docToBlocks,
  encodeKey,
  findBoxes,
  isBox,
  sameBlocks,
  type Block,
  type BoxBlock,
  type BoxSpan,
  type PartBlock,
} from './blockDocument';
import { boxExtensions, boxSpans, type BoxHost } from './boxExtensions';
import { headingMarks } from './headingMarks';
import {
  settleSlash,
  slashSettled,
  slashTrigger,
  type SlashKey,
  type SlashState,
} from './slashTrigger';

const DEFAULT_BOX_HEIGHT = 96;

/** What the model reads from the component's latest props. */
export interface ModelProps {
  onChange: (blocks: Block[]) => void;
  partText?: (block: BoxBlock) => string;
  onRemoveRequest?: (index: number) => void;
  onSlash?: (query: string, caretRect: DOMRect | null) => void;
  onSlashCancel?: () => void;
  onSlashKey?: (key: SlashKey) => boolean;
  editorLabel: string;
}

/** What a box's host-rendered content can do to its box. */
export interface BlockEditorPartApi {
  /** Replace the box's block, e.g. Follow latest / Pin, or a new part's name. */
  update: (next: BoxBlock) => void;
  /** Turn the box into text (Remove the part: the text stays). Undoable. */
  replaceWithText: (text: string) => void;
  /** Delete the box, leaving nothing in its place. Undoable. */
  remove: () => void;
  /** Put the caret on the line after the box and focus the editor. */
  focusAfter: () => void;
}

const boxTextDefault = (block: BoxBlock) =>
  block.type === 'newpart' ? block.text : '';

function sameBox(a: BoxBlock | undefined, b: BoxBlock): boolean {
  if (!a || a.type !== b.type) return false;
  return a.type !== 'part' || a.partId === (b as PartBlock).partId;
}

function equalBlock(a: Block, b: Block): boolean {
  if (a === b) return true;
  if (a.type !== b.type) return false;
  if (a.type === 'text') return a.text === (b as typeof a).text;
  if (a.type === 'part') {
    const other = b as typeof a;
    return a.partId === other.partId && a.version === other.version;
  }
  const other = b as typeof a;
  return a.name === other.name && a.text === other.text;
}

const equalBlocks = (a: readonly Block[], b: readonly Block[]) =>
  a.length === b.length && a.every((block, i) => equalBlock(block, b[i]));

/**
 * The editor's state outside React: the blocks it holds, the key of every box
 * it ever made (so undo can bring a box back), the document those make, and
 * the elements CodeMirror mounted for the boxes.
 */
export class BlockEditorModel implements BoxHost {
  blocks: Block[] = [];
  /** The document as of the last change. */
  doc = '';
  /**
   * The document as of the last time the host's blocks were brought in: the
   * value CodeMirror's React wrapper is given, so typing (which it already
   * has) never makes it compare documents.
   */
  syncedDoc = '';
  private keys: string[] = [];
  private readonly boxes = new Map<string, BoxBlock>();
  private indexes = new Map<string, number>();
  private nextKey = 0;
  private readonly containers = new Map<string, HTMLElement>();
  private readonly heights = new Map<string, number>();
  private readonly apis = new Map<string, BlockEditorPartApi>();
  private readonly listeners = new Set<() => void>();
  private resizeObserver: ResizeObserver | null = null;
  private syncing = false;
  readonly extensions: Extension[];
  private readonly boxField: StateField<DecorationSet>;
  readonly slashField: StateField<SlashState | null>;

  constructor(
    private readonly props: () => ModelProps,
    private readonly view: () => EditorView | null,
    private readonly boxClassName: string,
    initial: Block[]
  ) {
    const plan = this.plan(initial);
    this.adopt(initial, plan.keys, plan.doc);
    this.syncedDoc = plan.doc;
    const boxes = boxExtensions(this);
    const slash = slashTrigger({
      onSlash: (query, rect) => this.props().onSlash?.(query, rect),
      onCancel: () => this.props().onSlashCancel?.(),
      onKey: key => this.props().onSlashKey?.(key) ?? false,
    });
    this.boxField = boxes.field;
    this.slashField = slash.field;
    this.extensions = [
      boxes.extension,
      slash.extension,
      headingMarks(),
      EditorView.contentAttributes.of(() => ({
        'aria-label': this.props().editorLabel,
      })),
    ];
  }

  // ---- BoxHost ----

  known = (key: string) => this.boxes.has(key);

  mount = (key: string): HTMLElement => {
    const existing = this.containers.get(key);
    if (existing && !existing.isConnected) return existing;
    const dom = document.createElement('div');
    dom.className = this.boxClassName;
    dom.setAttribute('data-block-box', '');
    this.containers.set(key, dom);
    this.observeHeight(key, dom);
    this.notify();
    return dom;
  };

  unmount = (key: string, dom: HTMLElement) => {
    // CodeMirror may move the same widget DOM in one update; drop it only if
    // it really left the document
    Promise.resolve().then(() => {
      if (dom.isConnected || this.containers.get(key) !== dom) return;
      this.containers.delete(key);
      this.resizeObserver?.unobserve(dom);
      this.notify();
    });
  };

  heightOf = (key: string) => this.heights.get(key) ?? DEFAULT_BOX_HEIGHT;

  textOf = (key: string) => {
    const block = this.boxes.get(key);
    if (!block) return '';
    return (this.props().partText ?? boxTextDefault)(block);
  };

  removeRequested = (key: string) => {
    const index = this.indexes.get(key);
    if (index !== undefined) this.props().onRemoveRequest?.(index);
  };

  // ---- React side ----

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** The mounted boxes: key, element, block and its index in `blocks`. */
  slots(): { key: string; dom: HTMLElement; block: BoxBlock; index: number }[] {
    const slots: {
      key: string;
      dom: HTMLElement;
      block: BoxBlock;
      index: number;
    }[] = [];
    this.containers.forEach((dom, key) => {
      const index = this.indexes.get(key);
      const block = this.boxes.get(key);
      if (index !== undefined && block) slots.push({ key, dom, block, index });
    });
    return slots;
  }

  api(key: string): BlockEditorPartApi {
    let api = this.apis.get(key);
    if (!api) {
      api = {
        update: next => this.updateBox(key, next),
        replaceWithText: text => this.replaceBox(key, text),
        remove: () => this.replaceBox(key, null),
        focusAfter: () => this.focusAfter(key),
      };
      this.apis.set(key, api);
    }
    return api;
  }

  /** The api of the box at `index` in `blocks`, or null when that is not a box. */
  apiAt(index: number): BlockEditorPartApi | null {
    let found: string | null = null;
    this.indexes.forEach((at, key) => {
      if (at === index) found = key;
    });
    return found ? this.api(found) : null;
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  // ---- blocks in, blocks out ----

  /** Keys for `value`'s boxes (reusing the current ones in order) and its document. */
  plan(value: readonly Block[]): { keys: string[]; doc: string } {
    const keys: string[] = [];
    let from = 0;
    for (const block of value) {
      if (!isBox(block)) continue;
      let found = this.keys.indexOf(this.keyOf(block), from);
      if (found < 0) {
        for (let i = from; i < this.keys.length; i++) {
          if (sameBox(this.boxes.get(this.keys[i]), block)) {
            found = i;
            break;
          }
        }
      }
      if (found >= 0) {
        keys.push(this.keys[found]);
        from = found + 1;
      } else {
        keys.push(this.newKey());
      }
    }
    return { keys, doc: blocksToDoc(value, keys) };
  }

  /** The host passed `value`: bring the document to it. */
  sync(value: Block[]) {
    if (value === this.blocks) return;
    if (equalBlocks(value, this.blocks)) {
      this.adopt(value, this.keys, this.doc);
      this.notify();
      return;
    }
    const plan = this.plan(value);
    const boxes = value.filter(isBox);
    plan.keys.forEach((key, i) => this.boxes.set(key, boxes[i]));
    const view = this.view();
    if (view) {
      const change = diffDocs(view.state.doc.toString(), plan.doc);
      if (change) {
        this.syncing = true;
        try {
          view.dispatch({
            changes: change,
            annotations: Transaction.addToHistory.of(false),
          });
        } finally {
          this.syncing = false;
        }
      }
    }
    this.adopt(value, plan.keys, plan.doc);
    this.syncedDoc = plan.doc;
    this.notify();
  }

  /** CodeMirror's document changed (typing, undo, a box inserted...). */
  docChanged(doc: string) {
    this.doc = doc;
    if (this.syncing) return;
    const view = this.view();
    const spans: BoxSpan[] = view
      ? boxSpans(view.state, this.boxField)
      : findBoxes(doc, this.known);
    const blocks = docToBlocks(
      doc,
      spans,
      key => this.boxes.get(key)!,
      this.blocks
    );
    this.keys = spans.map(span => span.key);
    if (sameBlocks(blocks, this.blocks)) {
      this.reindex();
      return;
    }
    this.blocks = blocks;
    this.reindex();
    this.props().onChange(blocks);
  }

  // ---- the handle ----

  /** Put a box at the caret (or the end); returns its index in the new blocks. */
  insertBox(at: 'cursor' | 'end', block: BoxBlock): number {
    const view = this.view();
    if (!view) return this.appendWithoutView(block);
    const pos =
      at === 'end' ? view.state.doc.length : view.state.selection.main.head;
    return this.placeBox(view, pos, pos, block);
  }

  /** Swap the selected text for a box; returns that text, or null if there is none or it holds a box. */
  replaceSelection(block: BoxBlock): string | null {
    const view = this.view();
    if (!view) return null;
    const { from, to } = view.state.selection.main;
    if (from === to) return null;
    const text = view.state.sliceDoc(from, to);
    if (
      boxSpans(view.state, this.boxField).some(
        span => span.from < to && span.to > from
      )
    ) {
      return null;
    }
    this.placeBox(view, from, to, block);
    return text;
  }

  /** Replace the open `/query` with a box; null when no query is open. */
  completeSlash(block: BoxBlock): number | null {
    const view = this.view();
    const slash = view?.state.field(this.slashField);
    if (!view || !slash) return null;
    return this.placeBox(
      view,
      slash.from,
      view.state.selection.main.head,
      block,
      true
    );
  }

  cancelSlash() {
    const view = this.view();
    if (view?.state.field(this.slashField)) settleSlash(view);
  }

  wordCount(): number {
    const textOf = this.props().partText ?? boxTextDefault;
    return this.blocks.reduce(
      (sum, block) =>
        sum + countWords(block.type === 'text' ? block.text : textOf(block)),
      0
    );
  }

  // ---- internals ----

  private keyOf(block: BoxBlock): string {
    for (const key of this.keys) if (this.boxes.get(key) === block) return key;
    return '';
  }

  private newKey(): string {
    return encodeKey(this.nextKey++);
  }

  private adopt(value: Block[], keys: string[], doc: string) {
    this.blocks = value;
    this.keys = keys;
    this.doc = doc;
    let k = 0;
    for (const block of value)
      if (isBox(block)) this.boxes.set(keys[k++], block);
    this.reindex();
  }

  private reindex() {
    const indexes = new Map<string, number>();
    let k = 0;
    this.blocks.forEach((block, index) => {
      if (isBox(block)) indexes.set(this.keys[k++], index);
    });
    this.indexes = indexes;
  }

  private notify() {
    this.listeners.forEach(listener => listener());
  }

  private observeHeight(key: string, dom: HTMLElement) {
    if (typeof ResizeObserver === 'undefined') return;
    if (!this.resizeObserver) {
      this.resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          const boxKey = this.keyOfContainer(target);
          if (boxKey)
            this.heights.set(boxKey, target.getBoundingClientRect().height);
        }
        this.view()?.requestMeasure();
      });
    }
    this.resizeObserver.observe(dom);
    this.heights.set(key, this.heights.get(key) ?? DEFAULT_BOX_HEIGHT);
  }

  private keyOfContainer(dom: HTMLElement): string | null {
    let found: string | null = null;
    this.containers.forEach((el, key) => {
      if (el === dom) found = key;
    });
    return found;
  }

  private spanOf(view: EditorView, key: string): BoxSpan | null {
    return (
      boxSpans(view.state, this.boxField).find(span => span.key === key) ?? null
    );
  }

  /**
   * Replace [from, to) with a box on its own line: text left on either side
   * stays on its own line (spaces at the split go), and a box that ends the
   * document gets an empty line after it to type in. The caret lands on the
   * line after the box. One undo step.
   */
  private placeBox(
    view: EditorView,
    fromPos: number,
    toPos: number,
    block: BoxBlock,
    settlesSlash = false
  ): number {
    const { doc } = view.state;
    let from = fromPos;
    let to = toPos;
    const startLine = doc.lineAt(from);
    const endLine = doc.lineAt(to);
    while (
      from > startLine.from &&
      /[ \t]/.test(doc.sliceString(from - 1, from))
    )
      from--;
    while (to < endLine.to && /[ \t]/.test(doc.sliceString(to, to + 1))) to++;
    const textBefore = from > startLine.from;
    const textAfter = to < endLine.to;
    const key = this.newKey();
    this.boxes.set(key, block);
    const token = boxToken(key);
    const endsDoc = !textAfter && endLine.to === doc.length;
    const insert =
      (textBefore ? '\n' : '') + token + (textAfter || endsDoc ? '\n' : '');
    const boxEnd = from + (textBefore ? 1 : 0) + token.length;
    view.dispatch({
      changes: { from, to, insert },
      selection: EditorSelection.cursor(boxEnd + 1),
      scrollIntoView: true,
      userEvent: 'input.part',
      annotations: [
        isolateHistory.of('full'),
        ...(settlesSlash ? [slashSettled.of(true)] : []),
      ],
    });
    return this.indexes.get(key) ?? -1;
  }

  private appendWithoutView(block: BoxBlock): number {
    const blocks = [...this.blocks, block];
    this.props().onChange(blocks);
    return blocks.length - 1;
  }

  private updateBox(key: string, next: BoxBlock) {
    const index = this.indexes.get(key);
    if (index === undefined) return;
    this.boxes.set(key, next);
    const blocks = this.blocks.slice();
    blocks[index] = next;
    this.blocks = blocks;
    this.props().onChange(blocks);
    this.notify();
  }

  private replaceBox(key: string, text: string | null) {
    const view = this.view();
    const span = view && this.spanOf(view, key);
    if (!view || !span) return;
    const { doc } = view.state;
    let change: { from: number; to: number; insert: string };
    if (text === null || !text) {
      change =
        span.to < doc.length
          ? { from: span.from, to: span.to + 1, insert: '' }
          : { from: Math.max(0, span.from - 1), to: span.to, insert: '' };
    } else {
      // Blank lines around the text keep it its own paragraph, as the box was
      const line = doc.lineAt(span.from);
      const textAbove = line.number > 1 && doc.line(line.number - 1).length > 0;
      const textBelow =
        line.number < doc.lines && doc.line(line.number + 1).length > 0;
      change = {
        from: span.from,
        to: span.to,
        insert: (textAbove ? '\n' : '') + text + (textBelow ? '\n' : ''),
      };
    }
    view.dispatch({
      changes: change,
      userEvent: 'delete.part',
      annotations: isolateHistory.of('full'),
    });
  }

  private focusAfter(key: string) {
    const view = this.view();
    const span = view && this.spanOf(view, key);
    if (!view || !span) return;
    const anchor = Math.min(span.to + 1, view.state.doc.length);
    view.focus();
    view.dispatch({ selection: { anchor }, scrollIntoView: true });
  }
}
