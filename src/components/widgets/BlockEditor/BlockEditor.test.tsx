import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { EditorSelection } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { redo, undo } from '@codemirror/commands';
import { UNSELECTED_ATTR } from './boxExtensions';
import BlockEditor, {
  HEADING_CLASS,
  isHeadingLine,
  type Block,
  type BlockEditorHandle,
  type BlockEditorProps,
  type BoxBlock,
  type PartBlock,
} from './BlockEditor';
import {
  blocksToDoc,
  boxToken,
  docToBlocks,
  encodeKey,
  findBoxes,
  countWords,
  diffDocs,
} from './blockDocument';

// jest.setup.js stubs CodeMirror and the markdown editor out; these tests
// drive the real editor. Only its (unused, ESM-only) preview stays stubbed.
jest.unmock('@uiw/react-markdown-editor');
jest.unmock('@codemirror/view');
jest.unmock('@codemirror/state');
jest.mock('@uiw/react-markdown-preview', () => ({
  __esModule: true,
  default: () => null,
}));

// jsdom has no layout: CodeMirror measures through these
const LINE_RECT = {
  left: 10,
  top: 20,
  right: 11,
  bottom: 40,
  width: 1,
  height: 20,
  x: 10,
  y: 20,
  toJSON: () => ({}),
};
beforeAll(() => {
  const rects = () =>
    Object.assign([LINE_RECT], { item: (i: number) => (i ? null : LINE_RECT) });
  Range.prototype.getClientRects = rects as unknown as () => DOMRectList;
  Range.prototype.getBoundingClientRect = () => LINE_RECT as DOMRect;
});

const P1: PartBlock = { type: 'part', partId: 'PRT-citations', version: null };
const P2: PartBlock = { type: 'part', partId: 'PRT-format', version: 3 };
const N1: BoxBlock = { type: 'newpart', name: 'Tone', text: 'Be brief.' };

const PART_TEXT: Record<string, string> = {
  'PRT-citations': 'Cite every source inline.',
  'PRT-format': 'Answer in three bullet points.',
};
const partText = (block: BoxBlock) =>
  block.type === 'part' ? PART_TEXT[block.partId] : block.text;

const renderPart: BlockEditorProps['renderPart'] = (block, index, api) => (
  <div data-testid={`box-${index}`}>
    {block.type === 'part' ? block.partId : block.name}
    <button type="button" onClick={() => api.replaceWithText(partText(block))}>
      to text
    </button>
    {block.type === 'part' && (
      <button
        type="button"
        onClick={() => api.update({ ...block, version: 2 })}
      >
        pin
      </button>
    )}
  </div>
);

type HostProps = Partial<BlockEditorProps> & { initial: Block[] };

function setup({ initial, ...props }: HostProps) {
  const handle = React.createRef<BlockEditorHandle>();
  const onChange = jest.fn();
  let latest = initial;
  let setValue: (blocks: Block[]) => void = () => {};
  function Host() {
    const [value, set] = React.useState(initial);
    setValue = set;
    return (
      <BlockEditor
        ref={handle}
        value={value}
        onChange={blocks => {
          latest = blocks;
          onChange(blocks);
          set(blocks);
        }}
        renderPart={renderPart}
        partText={partText}
        data-testid="sheet"
        {...props}
      />
    );
  }
  render(<Host />);
  const view = () => handle.current!.view() as EditorView;
  return {
    handle,
    view,
    onChange,
    blocks: () => latest,
    setValue: (blocks: Block[]) => act(() => setValue(blocks)),
    doc: () => view().state.doc.toString(),
    /** Positions of the boxes' lines, in document order. */
    boxes: () => findBoxes(view().state.doc.toString(), () => true),
    select: (anchor: number, head = anchor) =>
      act(() => {
        view().dispatch({ selection: EditorSelection.single(anchor, head) });
      }),
    type: (text: string) =>
      act(() => {
        const v = view();
        const { from, to } = v.state.selection.main;
        v.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          userEvent: 'input.type',
        });
      }),
    key: (key: string, init: KeyboardEventInit = {}) =>
      act(() => {
        fireEvent.keyDown(view().contentDOM, { key, ...init });
      }),
  };
}

const FIXTURE: Block[] = [
  { type: 'text', text: 'Intro line' },
  P1,
  { type: 'text', text: 'Middle\nmore' },
  N1,
  { type: 'text', text: 'End' },
];

describe('blocks and the document', () => {
  const keys = [encodeKey(0), encodeKey(1)];

  test('round trip: each box on its own line, text between, adjacent text merged', () => {
    const doc = blocksToDoc(FIXTURE, keys);
    expect(doc).toBe(
      `Intro line\n${boxToken(keys[0])}\nMiddle\nmore\n${boxToken(keys[1])}\nEnd`
    );
    const byKey: Record<string, BoxBlock> = { [keys[0]]: P1, [keys[1]]: N1 };
    const boxes = findBoxes(doc, key => key in byKey);
    const back = docToBlocks(doc, boxes, key => byKey[key]);
    expect(back).toEqual(FIXTURE);
    expect(back[1]).toBe(P1);
    expect(back[3]).toBe(N1);

    const merged = docToBlocks(
      blocksToDoc(
        [
          { type: 'text', text: 'one' },
          { type: 'text', text: 'two' },
        ],
        []
      ),
      [],
      () => P1
    );
    expect(merged).toEqual([{ type: 'text', text: 'one\n\ntwo' }]);
  });

  test('a box at the end gets an empty line to type in; empty text is dropped', () => {
    const doc = blocksToDoc(
      [{ type: 'text', text: 'Hi' }, P1, { type: 'text', text: '' }, P2],
      keys
    );
    expect(doc).toBe(`Hi\n${boxToken(keys[0])}\n\n${boxToken(keys[1])}\n`);
    const byKey: Record<string, BoxBlock> = { [keys[0]]: P1, [keys[1]]: P2 };
    expect(
      docToBlocks(
        doc,
        findBoxes(doc, key => key in byKey),
        key => byKey[key]
      )
    ).toEqual([{ type: 'text', text: 'Hi' }, P1, P2]);
  });

  test('keys are private-use characters, unique per box', () => {
    const many = Array.from({ length: 600 }, (_, n) => encodeKey(n));
    expect(new Set(many).size).toBe(600);
    expect(many.join('')).toMatch(/^[-]+$/);
  });

  test('diff: the smallest single change', () => {
    expect(diffDocs('abcdef', 'abXYef')).toEqual({
      from: 2,
      to: 4,
      insert: 'XY',
    });
    expect(diffDocs('same', 'same')).toBeNull();
  });

  test('word count skips markdown punctuation', () => {
    expect(countWords('# Your thought process -\n\n- one two')).toBe(5);
  });
});

describe('BlockEditor', () => {
  test('renders the boxes through renderPart and the text around them', () => {
    const { doc, boxes } = setup({ initial: FIXTURE });
    expect(screen.getByTestId('box-1')).toHaveTextContent('PRT-citations');
    expect(screen.getByTestId('box-3')).toHaveTextContent('Tone');
    expect(boxes()).toHaveLength(2);
    expect(doc().startsWith('Intro line\n')).toBe(true);
    expect(doc().endsWith('\nEnd')).toBe(true);
  });

  test('typing maps back to blocks with the boxes kept by key (same objects, same DOM)', () => {
    const { select, type, onChange, blocks } = setup({ initial: FIXTURE });
    const boxDom = screen.getByTestId('box-1').parentElement;
    select('Intro line'.length);
    type('!');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(blocks()).toEqual([
      { type: 'text', text: 'Intro line!' },
      P1,
      { type: 'text', text: 'Middle\nmore' },
      N1,
      { type: 'text', text: 'End' },
    ]);
    expect(blocks()[1]).toBe(P1);
    expect(blocks()[3]).toBe(N1);
    expect(blocks()[2]).toBe(FIXTURE[2]);
    expect(screen.getByTestId('box-1').parentElement).toBe(boxDom);
  });

  test('inserts a box at the cursor, splitting the line, and at the end', () => {
    const { select, handle, blocks } = setup({ initial: FIXTURE });
    select('Intro'.length);
    let index = -1;
    act(() => {
      index = handle.current!.insertPartAt('cursor', P2);
    });
    expect(index).toBe(1);
    expect(blocks().slice(0, 4)).toEqual([
      { type: 'text', text: 'Intro' },
      P2,
      { type: 'text', text: 'line' },
      P1,
    ]);
    expect(screen.getByTestId('box-1')).toHaveTextContent('PRT-format');

    act(() => {
      index = handle.current!.insertPartAt('end', {
        type: 'newpart',
        name: '',
        text: '',
      });
    });
    expect(index).toBe(blocks().length - 1);
    expect(blocks()[index]).toEqual({ type: 'newpart', name: '', text: '' });
  });

  test('the caret lands after an inserted box, so typing goes after it', () => {
    const { handle, type, blocks } = setup({
      initial: [{ type: 'text', text: 'Hello' }],
    });
    act(() => {
      handle.current!.insertPartAt('end', P1);
    });
    type('After');
    expect(blocks()).toEqual([
      { type: 'text', text: 'Hello' },
      P1,
      { type: 'text', text: 'After' },
    ]);
  });

  test('replaces the selection with a box and returns the selected text', () => {
    const { doc, select, handle, blocks } = setup({ initial: FIXTURE });
    const from = doc().indexOf('Middle');
    select(from, from + 'Middle'.length);
    let picked: string | null = null;
    act(() => {
      picked = handle.current!.replaceSelectionWithPart(P2);
    });
    expect(picked).toBe('Middle');
    expect(blocks()).toEqual([
      { type: 'text', text: 'Intro line' },
      P1,
      P2,
      { type: 'text', text: 'more' },
      N1,
      { type: 'text', text: 'End' },
    ]);
  });

  test('refuses a selection that holds a box, or none', () => {
    const { doc, select, handle, onChange } = setup({ initial: FIXTURE });
    select(0, doc().indexOf('Middle') + 3);
    expect(handle.current!.replaceSelectionWithPart(P2)).toBeNull();
    select(2);
    expect(handle.current!.replaceSelectionWithPart(P2)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  describe('the browser selection highlight on a box', () => {
    // Microtask: the marks follow CodeMirror's DOM and selection writes
    const settle = () => act(async () => {});
    // FIXTURE's boxes are its blocks 1 and 3
    const boxElement = (index: 1 | 3) =>
      screen.getByTestId(`box-${index}`).closest('[data-block-box]')!;

    test('off a box the selection stops in front of, as a triple-click of the line above does', async () => {
      const { boxes, select } = setup({ initial: FIXTURE });
      const [box] = boxes();
      select(0, box.from);
      await settle();
      expect(boxElement(1)).toHaveAttribute(UNSELECTED_ATTR);
      expect(boxElement(3)).toHaveAttribute(UNSELECTED_ATTR);
    });

    test('on a box the selection holds', async () => {
      const { boxes, select } = setup({ initial: FIXTURE });
      const [first, second] = boxes();
      select(0, first.to);
      await settle();
      expect(boxElement(1)).not.toHaveAttribute(UNSELECTED_ATTR);
      expect(boxElement(3)).toHaveAttribute(UNSELECTED_ATTR);
      select(second.to, first.from);
      await settle();
      expect(boxElement(1)).not.toHaveAttribute(UNSELECTED_ATTR);
      expect(boxElement(3)).not.toHaveAttribute(UNSELECTED_ATTR);
    });

    test('on a selection begun inside the box, so its text can be copied', async () => {
      const { boxes, select } = setup({ initial: FIXTURE });
      select(0, boxes()[0].from);
      await settle();
      act(() => {
        document.getSelection()!.selectAllChildren(screen.getByTestId('box-1'));
        fireEvent(document, new Event('selectionchange'));
      });
      expect(boxElement(1)).not.toHaveAttribute(UNSELECTED_ATTR);
      expect(boxElement(3)).toHaveAttribute(UNSELECTED_ATTR);
    });

    test('the theme turns the highlight off only under the mark', () => {
      setup({ initial: FIXTURE });
      const css = Array.from(document.querySelectorAll('style'))
        .map(style => style.textContent ?? '')
        .join('\n');
      expect(css).toMatch(
        new RegExp(
          `\\[${UNSELECTED_ATTR}\\] ::selection[^{]*\\{background-color: transparent`
        )
      );
    });
  });

  test('the cursor skips over a box', () => {
    const { boxes, select, key, view } = setup({ initial: FIXTURE });
    const [box] = boxes();
    select(box.from);
    key('ArrowRight');
    expect(view().state.selection.main.head).toBe(box.to);
    key('ArrowLeft');
    expect(view().state.selection.main.head).toBe(box.from);
  });

  test('Backspace and Delete at a box edge ask for Remove instead of deleting it', () => {
    const onRemoveRequest = jest.fn();
    const { boxes, select, key, doc, onChange } = setup({
      initial: FIXTURE,
      onRemoveRequest,
    });
    const before = doc();
    const [box] = boxes();

    select(box.to);
    key('Backspace');
    expect(onRemoveRequest).toHaveBeenLastCalledWith(1);

    select(box.to + 1);
    key('Backspace');
    expect(onRemoveRequest).toHaveBeenCalledTimes(2);

    select(box.from);
    key('Delete');
    select(box.from - 1);
    key('Delete');
    expect(onRemoveRequest).toHaveBeenCalledTimes(4);
    expect(onRemoveRequest).toHaveBeenLastCalledWith(1);

    expect(doc()).toBe(before);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('Backspace on an empty line under a box deletes the line, not the box', () => {
    const onRemoveRequest = jest.fn();
    const { boxes, select, key, blocks, doc } = setup({
      initial: [P1, { type: 'text', text: '\nAfter' }],
      onRemoveRequest,
    });
    const [box] = boxes();
    select(box.to + 1);
    key('Backspace');
    expect(onRemoveRequest).not.toHaveBeenCalled();
    expect(blocks()).toEqual([P1, { type: 'text', text: 'After' }]);
    expect(doc()).toBe(`${boxToken(box.key)}\nAfter`);
  });

  test('text typed onto a box line moves to a line of its own', () => {
    const { boxes, select, type, blocks } = setup({ initial: [P1] });
    const [box] = boxes();
    select(box.from);
    type('Before');
    expect(blocks()).toEqual([{ type: 'text', text: 'Before' }, P1]);
    const [moved] = boxes();
    select(moved.to);
    type('x');
    // The empty line that followed the box stays under the new one
    expect(blocks()).toEqual([
      { type: 'text', text: 'Before' },
      P1,
      { type: 'text', text: 'x\n' },
    ]);
  });

  test('undo and redo cross an insertion; the box comes back as the same block', () => {
    const { select, handle, view, blocks, type } = setup({ initial: FIXTURE });
    select(2);
    type('x');
    select(FIXTURE[0].type === 'text' ? 'Intro line'.length + 1 : 0);
    act(() => {
      handle.current!.insertPartAt('cursor', P2);
    });
    expect(blocks()).toContain(P2);

    act(() => {
      undo(view());
    });
    expect(blocks()).not.toContain(P2);
    expect(blocks()[0]).toEqual({ type: 'text', text: 'Inxtro line' });

    act(() => {
      redo(view());
    });
    expect(blocks()).toContain(P2);
    expect(blocks().find(block => block === P2)).toBe(P2);
  });

  test('copy of a range holding a box puts the box text on the clipboard', () => {
    const { doc, select, view } = setup({ initial: FIXTURE });
    const from = doc().indexOf('line');
    const to = doc().indexOf('Middle') + 'Middle'.length;
    act(() => view().focus());
    select(from, to);
    const setData = jest.fn();
    act(() => {
      fireEvent.copy(view().contentDOM, {
        clipboardData: { setData, clearData: jest.fn(), getData: jest.fn() },
      });
    });
    expect(setData).toHaveBeenCalledWith(
      'text/plain',
      'line\nCite every source inline.\nMiddle'
    );
  });

  test('pasted text never brings box tokens in', () => {
    const { select, view, blocks } = setup({ initial: FIXTURE });
    act(() => view().focus());
    select(0);
    act(() => {
      fireEvent.paste(view().contentDOM, {
        clipboardData: {
          getData: (type: string) =>
            type === 'text/plain' ? `A${boxToken(encodeKey(0))}B ` : '',
        },
      });
    });
    expect(blocks()[0]).toEqual({ type: 'text', text: 'AB Intro line' });
  });

  test('word count: text blocks plus the boxes text', () => {
    const { handle } = setup({ initial: FIXTURE });
    // Intro line (2) + Cite every source inline. (4) + Middle more (2)
    // + Be brief. (2) + End (1)
    expect(handle.current!.wordCount()).toBe(11);
  });

  describe('the / trigger', () => {
    test('a / at the start of a word opens a query that follows the caret', () => {
      const onSlash = jest.fn();
      const { select, type } = setup({ initial: FIXTURE, onSlash });
      select('Intro line'.length);
      type(' ');
      type('/');
      expect(onSlash).toHaveBeenLastCalledWith('', expect.anything());
      const rect = onSlash.mock.calls[0][1] as DOMRect;
      expect(rect.top).toBe(LINE_RECT.top);
      expect(rect.bottom).toBe(LINE_RECT.bottom);
      type('c');
      type('i');
      expect(onSlash).toHaveBeenLastCalledWith('ci', expect.anything());
    });

    test('not inside a word', () => {
      const onSlash = jest.fn();
      const { select, type } = setup({ initial: FIXTURE, onSlash });
      select('Intro'.length);
      type('/');
      expect(onSlash).not.toHaveBeenCalled();
    });

    test('Escape cancels, and so does a space', () => {
      const onSlash = jest.fn();
      const onSlashCancel = jest.fn();
      const { select, type, key } = setup({
        initial: [{ type: 'text', text: '' }],
        onSlash,
        onSlashCancel,
      });
      select(0);
      type('/');
      type('ci');
      key('Escape');
      expect(onSlashCancel).toHaveBeenCalledTimes(1);

      type(' ');
      type('/');
      expect(onSlash).toHaveBeenCalledTimes(3);
      type(' ');
      expect(onSlashCancel).toHaveBeenCalledTimes(2);
    });

    test('completeSlash removes the typed /query and puts the box there', () => {
      const onSlashCancel = jest.fn();
      const { select, type, handle, blocks } = setup({
        initial: [{ type: 'text', text: 'Rules' }],
        onSlashCancel,
      });
      select('Rules'.length);
      type('\n');
      type('/');
      type('cit');
      let index: number | null = null;
      act(() => {
        index = handle.current!.completeSlash(P1);
      });
      expect(index).toBe(1);
      expect(blocks()).toEqual([{ type: 'text', text: 'Rules' }, P1]);
      expect(onSlashCancel).not.toHaveBeenCalled();
      expect(handle.current!.completeSlash(P2)).toBeNull();
    });

    test('the host can take the picker keys while a query is open', () => {
      const onSlashKey = jest.fn(() => true);
      const { select, type, key, view } = setup({
        initial: [{ type: 'text', text: '' }],
        onSlashKey,
      });
      key('ArrowDown');
      expect(onSlashKey).not.toHaveBeenCalled();
      select(0);
      type('/');
      key('ArrowDown');
      key('Enter');
      expect(onSlashKey.mock.calls).toEqual([['ArrowDown'], ['Enter']]);
      expect(view().state.doc.toString()).toBe('/');
    });
  });

  describe('bold headings', () => {
    test('the three forms read as headings; a 61-character line does not', () => {
      expect(isHeadingLine('# Instructions')).toBe(true);
      expect(isHeadingLine('Your thought process -')).toBe(true);
      expect(isHeadingLine('Output format:')).toBe(true);
      expect(isHeadingLine(`${'x'.repeat(59)}:`)).toBe(true);
      expect(isHeadingLine(`${'x'.repeat(60)}:`)).toBe(false);
      expect(isHeadingLine('A normal sentence.')).toBe(false);
      expect(isHeadingLine('#hashtag')).toBe(false);
      expect(isHeadingLine('a-b')).toBe(false);
    });

    test('heading lines carry the heading class; the text is untouched', () => {
      const text = [
        '# Instructions',
        'Your thought process -',
        'Output format:',
        `${'x'.repeat(60)}:`,
        'Plain text.',
      ].join('\n');
      const { doc } = setup({ initial: [{ type: 'text', text }] });
      const lines = Array.from(
        screen.getByTestId('sheet').querySelectorAll('.cm-line')
      );
      expect(lines.map(line => line.classList.contains(HEADING_CLASS))).toEqual(
        [true, true, true, false, false]
      );
      expect(doc()).toBe(text);
    });
  });

  test('onSelectionChange reports the range, the copied text and a rect', () => {
    const onSelectionChange = jest.fn();
    const { doc, select } = setup({ initial: FIXTURE, onSelectionChange });
    const from = doc().indexOf('Intro');
    select(from, from + 5);
    expect(onSelectionChange).toHaveBeenLastCalledWith(
      { from, to: from + 5 },
      'Intro',
      expect.objectContaining({ top: LINE_RECT.top, bottom: LINE_RECT.bottom })
    );
    select(3);
    expect(onSelectionChange).toHaveBeenLastCalledWith(
      { from: 3, to: 3 },
      '',
      null
    );
  });

  test('a box can turn into its text', async () => {
    const { blocks } = setup({ initial: FIXTURE });
    // The box's element is let go a microtask later
    await act(async () => {
      fireEvent.click(screen.getAllByText('to text')[0]);
    });
    expect(blocks()).toEqual([
      {
        type: 'text',
        text: 'Intro line\n\nCite every source inline.\n\nMiddle\nmore',
      },
      N1,
      { type: 'text', text: 'End' },
    ]);
  });

  test('the handle gives the api of the box at an index', async () => {
    const { handle, blocks, view } = setup({ initial: FIXTURE });
    expect(handle.current!.partApi(0)).toBeNull();
    await act(async () => {
      handle.current!.partApi(3)!.remove();
    });
    expect(blocks()).toEqual([
      FIXTURE[0],
      P1,
      { type: 'text', text: 'Middle\nmore\nEnd' },
    ]);
    act(() => {
      undo(view());
    });
    expect(blocks()).toEqual(FIXTURE);
    expect(blocks()[3]).toBe(N1);
  });

  test('a box can change its own block (Pin to version) without touching the text', () => {
    const { blocks, doc } = setup({ initial: FIXTURE });
    const before = doc();
    act(() => {
      fireEvent.click(screen.getByText('pin'));
    });
    expect(blocks()[1]).toEqual({ ...P1, version: 2 });
    expect(blocks()[0]).toBe(FIXTURE[0]);
    expect(doc()).toBe(before);
  });

  test('a new value from the host: an equal box keeps its DOM, new text arrives without a reset', () => {
    const { setValue, select, view, doc } = setup({ initial: FIXTURE });
    const boxDom = screen.getByTestId('box-1').parentElement;
    select(3);
    const pinned: PartBlock = { ...P1, version: 7 };
    setValue([FIXTURE[0], pinned, FIXTURE[2], FIXTURE[3], FIXTURE[4]]);
    expect(screen.getByTestId('box-1').parentElement).toBe(boxDom);

    setValue([
      { type: 'text', text: 'Intro line, longer' },
      pinned,
      FIXTURE[2],
      FIXTURE[3],
      FIXTURE[4],
    ]);
    expect(doc().startsWith('Intro line, longer\n')).toBe(true);
    expect(view().state.selection.main.head).toBe(3);
    expect(screen.getByTestId('box-1').parentElement).toBe(boxDom);
  });

  test('read-only: no edits and no Remove requests', () => {
    const onRemoveRequest = jest.fn();
    const { boxes, select, key, view } = setup({
      initial: FIXTURE,
      readOnly: true,
      onRemoveRequest,
    });
    select(boxes()[0].to);
    key('Backspace');
    expect(onRemoveRequest).not.toHaveBeenCalled();
    expect(view().state.readOnly).toBe(true);
  });

  test('labels name the text area; the placeholder shows while empty', () => {
    setup({
      initial: [],
      placeholder: 'Write the instruction',
      labels: { editor: 'Instruction' },
    });
    const sheet = screen.getByTestId('sheet');
    expect(sheet.querySelector('.cm-content')).toHaveAttribute(
      'aria-label',
      'Instruction'
    );
    expect(sheet).toHaveTextContent('Write the instruction');
  });
});
