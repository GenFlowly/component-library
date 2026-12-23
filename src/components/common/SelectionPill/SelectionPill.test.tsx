import React, { useRef } from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import SelectionPill, { type SelectionPillSelection } from './SelectionPill';

function Harness({
  onPick,
  label = 'Ask',
}: {
  onPick: (text: string, range: Range) => void;
  label?: string;
}) {
  const scopeRef = useRef<HTMLDivElement>(null);
  return (
    <div>
      <div ref={scopeRef}>
        <p data-testid="inside">Hello selectable world</p>
        <SelectionPill scopeRef={scopeRef} label={label} onPick={onPick} />
      </div>
      <p data-testid="outside">Unrelated text</p>
    </div>
  );
}

function selectNodeContents(node: Node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = document.getSelection()!;
  selection.removeAllRanges();
  selection.addRange(range);
  act(() => {
    document.dispatchEvent(new Event('selectionchange'));
  });
}

function clearSelection() {
  document.getSelection()?.removeAllRanges();
  act(() => {
    document.dispatchEvent(new Event('selectionchange'));
  });
}

const rect = (left: number, top: number, width: number, height: number) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  }) as DOMRect;

describe('SelectionPill', () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
  });

  test('hidden while nothing is selected', () => {
    render(<Harness onPick={jest.fn()} />);
    expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
  });

  test('selection inside the scope shows the pill; clicking hands over the text and clears the selection', () => {
    const onPick = jest.fn();
    render(<Harness onPick={onPick} />);

    selectNodeContents(screen.getByTestId('inside'));
    const pill = screen.getByTestId('selection-pill');

    fireEvent.click(pill);
    expect(onPick).toHaveBeenCalledWith(
      'Hello selectable world',
      expect.anything()
    );
    expect(onPick.mock.calls[0][1].toString()).toBe('Hello selectable world');
    expect(document.getSelection()?.isCollapsed ?? true).toBe(true);
    expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
  });

  test('shows the label the host gives it', () => {
    render(<Harness onPick={jest.fn()} label="Make this a part" />);
    selectNodeContents(screen.getByTestId('inside'));
    expect(screen.getByTestId('selection-pill')).toHaveTextContent(
      'Make this a part'
    );
  });

  test('selection outside the scope never shows the pill', () => {
    render(<Harness onPick={jest.fn()} />);
    selectNodeContents(screen.getByTestId('outside'));
    expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
  });

  test('collapsing the selection hides the pill again', () => {
    render(<Harness onPick={jest.fn()} />);
    selectNodeContents(screen.getByTestId('inside'));
    expect(screen.getByTestId('selection-pill')).toBeInTheDocument();

    clearSelection();
    expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
  });

  test('a press on the pill keeps the selection (mousedown is prevented)', () => {
    render(<Harness onPick={jest.fn()} />);
    selectNodeContents(screen.getByTestId('inside'));
    const pressed = fireEvent.mouseDown(screen.getByTestId('selection-pill'));
    expect(pressed).toBe(false);
  });

  describe('coarse-pointer (touch) devices', () => {
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
      window.matchMedia = (query: string) => ({
        ...originalMatchMedia(query),
        matches: query === '(pointer: coarse)',
      });
    });

    afterEach(() => {
      window.matchMedia = originalMatchMedia;
    });

    test('pill docks instead of anchoring to the selection', () => {
      render(<Harness onPick={jest.fn()} />);
      selectNodeContents(screen.getByTestId('inside'));

      const pill = screen.getByTestId('selection-pill');
      expect(pill).toHaveClass('docked');
      // Docked position comes from CSS alone — no per-selection coordinates
      expect(pill.style.top).toBe('');
      expect(pill.style.left).toBe('');
      // Portaled past the response card so paint containment can't clip it
      expect(pill.parentElement).toBe(document.body);
    });

    test('a tap (touchend, no click) hands over the text and clears the selection', () => {
      const onPick = jest.fn();
      render(<Harness onPick={onPick} />);
      selectNodeContents(screen.getByTestId('inside'));

      fireEvent.touchEnd(screen.getByTestId('selection-pill'));
      expect(onPick).toHaveBeenCalledWith(
        'Hello selectable world',
        expect.anything()
      );
      expect(document.getSelection()?.isCollapsed ?? true).toBe(true);
      expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
    });
  });

  describe('a selection the host keeps (an editor)', () => {
    type EditorRange = { from: number; to: number };

    function Controlled({
      selection,
      onPick,
    }: {
      selection: SelectionPillSelection<EditorRange> | null;
      onPick: (text: string, range: EditorRange) => void;
    }) {
      const scopeRef = useRef<HTMLDivElement>(null);
      return (
        <div ref={scopeRef} data-testid="scope">
          <p data-testid="inside">Hello selectable world</p>
          <SelectionPill<EditorRange>
            scopeRef={scopeRef}
            label="Make this a part"
            onPick={onPick}
            selection={selection}
          />
        </div>
      );
    }

    test('anchors above the given rect and hands back the given range', () => {
      const onPick = jest.fn();
      jest
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue(rect(100, 0, 600, 400));
      const selection = {
        text: 'Your thought process',
        range: { from: 4, to: 24 },
        rect: rect(200, 120, 80, 20),
      };
      render(<Controlled selection={selection} onPick={onPick} />);

      const pill = screen.getByTestId('selection-pill');
      expect(pill).not.toHaveClass('below');
      expect(pill.style.top).toBe(`${120 - 8}px`);
      expect(pill.style.left).toBe(`${200 - 100 + 40}px`);

      fireEvent.click(pill);
      expect(onPick).toHaveBeenCalledWith('Your thought process', {
        from: 4,
        to: 24,
      });
      expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
      jest.restoreAllMocks();
    });

    test('flips below a selection near the top of the scope', () => {
      jest
        .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
        .mockReturnValue(rect(0, 100, 600, 400));
      render(
        <Controlled
          selection={{
            text: 'first line',
            range: { from: 0, to: 10 },
            rect: rect(10, 110, 50, 20),
          }}
          onPick={jest.fn()}
        />
      );
      const pill = screen.getByTestId('selection-pill');
      expect(pill).toHaveClass('below');
      expect(pill.style.top).toBe(`${130 - 100 + 8}px`);
      jest.restoreAllMocks();
    });

    test('ignores the document selection, and blank or absent selections show nothing', () => {
      const { rerender } = render(
        <Controlled selection={null} onPick={jest.fn()} />
      );
      selectNodeContents(screen.getByTestId('inside'));
      expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();

      rerender(
        <Controlled
          selection={{ text: '  \n', range: { from: 0, to: 3 }, rect: null }}
          onPick={jest.fn()}
        />
      );
      expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();
    });

    test('a selection off screen (no rect) docks the pill', () => {
      render(
        <Controlled
          selection={{ text: 'long', range: { from: 0, to: 4 }, rect: null }}
          onPick={jest.fn()}
        />
      );
      const pill = screen.getByTestId('selection-pill');
      expect(pill).toHaveClass('docked');
      expect(pill.parentElement).toBe(document.body);
    });

    test('stays hidden after a pick until the selection changes', () => {
      const first = {
        text: 'one',
        range: { from: 0, to: 3 },
        rect: rect(0, 200, 10, 10),
      };
      const { rerender } = render(
        <Controlled selection={first} onPick={jest.fn()} />
      );
      fireEvent.click(screen.getByTestId('selection-pill'));
      rerender(<Controlled selection={first} onPick={jest.fn()} />);
      expect(screen.queryByTestId('selection-pill')).not.toBeInTheDocument();

      rerender(
        <Controlled
          selection={{ ...first, range: { from: 0, to: 2 }, text: 'on' }}
          onPick={jest.fn()}
        />
      );
      expect(screen.getByTestId('selection-pill')).toBeInTheDocument();
    });
  });
});
