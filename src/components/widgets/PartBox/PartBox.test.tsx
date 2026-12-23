import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import PartBox, { PartBoxMode, PartBoxPart, PartBoxProps } from './PartBox';

const citations: PartBoxPart = {
  id: 'PRT-1',
  name: 'Citations',
  creatorName: 'nkrt',
  visibility: 'yours',
  latestVersion: 4,
};

const libraryPart: PartBoxPart = {
  id: 'PRT-2',
  name: 'Cite or say you can’t',
  creatorName: 'maria',
  visibility: 'public',
  latestVersion: 6,
};

const savedText = 'Citations -\n1. Cite every claim in "[]".';

/** Feeds mode changes back, as a host does. */
function Hosted({
  initial = { version: null },
  onModeChange,
  ...props
}: Partial<Omit<PartBoxProps, 'mode'>> & {
  initial?: PartBoxMode;
}) {
  const [mode, setMode] = React.useState<PartBoxMode>(initial);
  return (
    <PartBox
      part={citations}
      savedText={savedText}
      {...(props as Partial<PartBoxProps>)}
      mode={mode}
      onModeChange={next => {
        onModeChange?.(next);
        setMode(next);
      }}
    />
  );
}

const openMenu = () => fireEvent.click(screen.getByTestId('part-box-menu'));

describe('PartBox', () => {
  test('the header reads like the instruction picker: Part, the name and whose it is', () => {
    render(<PartBox part={citations} savedText={savedText} />);
    expect(screen.getByText('Part')).toBeInTheDocument();
    expect(screen.getByTestId('part-box-name')).toHaveTextContent('Citations');
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent('yours');
  });

  test('someone else’s part says who made it and how it reaches you', () => {
    const { rerender } = render(
      <PartBox part={libraryPart} savedText={savedText} />
    );
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'by maria · public'
    );
    rerender(
      <PartBox
        part={{ ...libraryPart, creatorName: 'alex', visibility: 'shared' }}
        savedText={savedText}
      />
    );
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'by alex · shared'
    );
  });

  test('the saved text shows read-only', () => {
    render(<PartBox part={citations} savedText={savedText} />);
    const text = screen.getByTestId('part-box-text');
    expect(text.textContent).toBe(savedText);
    expect(text.tagName).toBe('DIV');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  test('follow and pin: pinning starts at the latest version, the field picks another, following clears it', () => {
    const onModeChange = jest.fn();
    render(<Hosted onModeChange={onModeChange} />);
    expect(screen.getByTestId('part-box-follow-latest')).toBeChecked();
    expect(
      screen.queryByTestId('part-box-version-input')
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('part-box-pin-version'));
    expect(onModeChange).toHaveBeenLastCalledWith({ version: 4 });

    const field = screen.getByTestId('part-box-version-input');
    expect(field).toHaveValue(4);
    expect(field).toHaveAccessibleName('Pinned version');
    fireEvent.change(field, { target: { value: '2' } });
    expect(onModeChange).toHaveBeenLastCalledWith({ version: 2 });
    expect(field).toHaveValue(2);

    fireEvent.click(screen.getByTestId('part-box-follow-latest'));
    expect(onModeChange).toHaveBeenLastCalledWith({ version: null });
    expect(
      screen.queryByTestId('part-box-version-input')
    ).not.toBeInTheDocument();
  });

  test('the pinned field shows the pinned version and stops at the latest', () => {
    const onModeChange = jest.fn();
    render(<Hosted initial={{ version: 3 }} onModeChange={onModeChange} />);
    expect(screen.getByTestId('part-box-pin-version')).toBeChecked();
    const field = screen.getByTestId('part-box-version-input');
    expect(field).toHaveValue(3);
    fireEvent.change(field, { target: { value: '12' } });
    expect(onModeChange).toHaveBeenLastCalledWith({ version: 4 });
  });

  test('two boxes keep separate radio groups', () => {
    render(
      <>
        <PartBox part={citations} data-testid="a" onModeChange={() => {}} />
        <PartBox part={libraryPart} data-testid="b" onModeChange={() => {}} />
      </>
    );
    const a = screen.getByTestId('a-follow-latest').getAttribute('name');
    const b = screen.getByTestId('b-follow-latest').getAttribute('name');
    expect(a).toBeTruthy();
    expect(a).not.toBe(b);
  });

  test('⋯ offers Update to latest while pinned, Open the part and Remove the part', () => {
    const onUpdateToLatest = jest.fn();
    const onOpenPart = jest.fn();
    const onRemove = jest.fn();
    const { rerender } = render(
      <PartBox
        part={citations}
        mode={{ version: 2 }}
        onModeChange={() => {}}
        onUpdateToLatest={onUpdateToLatest}
        onOpenPart={onOpenPart}
        onRemove={onRemove}
      />
    );
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Update to latest', 'Open the part', 'Remove the part']);
    fireEvent.click(screen.getByTestId('part-box-update'));
    expect(onUpdateToLatest).toHaveBeenCalledTimes(1);

    openMenu();
    fireEvent.click(screen.getByTestId('part-box-open'));
    expect(onOpenPart).toHaveBeenCalledTimes(1);

    openMenu();
    fireEvent.click(screen.getByTestId('part-box-remove'));
    expect(onRemove).toHaveBeenCalledTimes(1);

    rerender(
      <PartBox
        part={citations}
        mode={{ version: null }}
        onModeChange={() => {}}
        onUpdateToLatest={onUpdateToLatest}
        onOpenPart={onOpenPart}
        onRemove={onRemove}
      />
    );
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Open the part', 'Remove the part']);
  });

  test('the name is the link to the part', () => {
    const onOpenPart = jest.fn();
    render(<PartBox part={citations} onOpenPart={onOpenPart} />);
    const name = screen.getByRole('button', { name: 'Citations' });
    fireEvent.click(name);
    expect(onOpenPart).toHaveBeenCalledTimes(1);
  });

  test('without onOpenPart the name is plain text', () => {
    render(<PartBox part={citations} />);
    expect(
      screen.queryByRole('button', { name: 'Citations' })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('part-box-name').tagName).toBe('SPAN');
  });

  test('a Library part placed pinned carries the one-line note, whose Update to latest switches it', () => {
    const onUpdateToLatest = jest.fn();
    const { rerender } = render(
      <PartBox
        part={libraryPart}
        mode={{ version: 4 }}
        onModeChange={() => {}}
        onUpdateToLatest={onUpdateToLatest}
        pinnedNote
      />
    );
    const note = screen.getByTestId('part-box-pinned-note');
    expect(note).toHaveTextContent('Pinned to v4 · Update to latest');
    fireEvent.click(screen.getByTestId('part-box-pinned-note-update'));
    expect(onUpdateToLatest).toHaveBeenCalledTimes(1);

    rerender(
      <PartBox
        part={libraryPart}
        mode={{ version: null }}
        onModeChange={() => {}}
        onUpdateToLatest={onUpdateToLatest}
        pinnedNote
      />
    );
    expect(
      screen.queryByTestId('part-box-pinned-note')
    ).not.toBeInTheDocument();
  });

  test('no note without pinnedNote, and the box holds only its header and text', () => {
    render(
      <PartBox
        part={libraryPart}
        mode={{ version: 4 }}
        savedText={savedText}
        onModeChange={() => {}}
        onOpenPart={() => {}}
        onRemove={() => {}}
      />
    );
    expect(
      screen.queryByTestId('part-box-pinned-note')
    ).not.toBeInTheDocument();
    const box = screen.getByTestId('part-box');
    expect(box.children).toHaveLength(2);
    expect(box).not.toHaveTextContent(/used in|chats|lineage/i);
  });

  test('a part no longer shared with the reader keeps its text, says so and can’t be switched', () => {
    const onOpenPart = jest.fn();
    render(
      <PartBox
        part={{ ...libraryPart, unavailable: true, latestVersion: null }}
        mode={{ version: 3 }}
        savedText="Frozen text."
        onModeChange={() => {}}
        onOpenPart={onOpenPart}
        onUpdateToLatest={() => {}}
        onRemove={() => {}}
        pinnedNote
      />
    );
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'by maria · not shared with you'
    );
    expect(screen.getByTestId('part-box-text')).toHaveTextContent(
      'Frozen text.'
    );
    expect(screen.getByTestId('part-box-follow-latest')).toBeDisabled();
    expect(screen.getByTestId('part-box-pin-version')).toBeDisabled();
    expect(screen.getByTestId('part-box-version-input')).toBeDisabled();
    expect(screen.getByTestId('part-box-name').tagName).toBe('SPAN');
    expect(
      screen.queryByTestId('part-box-pinned-note-update')
    ).not.toBeInTheDocument();
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Remove the part']);
  });

  test('a deleted part keeps its frozen text, says it is no longer available and offers only Remove', () => {
    const onRemove = jest.fn();
    render(
      <PartBox
        part={{ ...libraryPart, unavailable: 'deleted', latestVersion: null }}
        mode={{ version: 3 }}
        savedText="Frozen text."
        onModeChange={() => {}}
        onOpenPart={() => {}}
        onUpdateToLatest={() => {}}
        onRemove={onRemove}
        pinnedNote
      />
    );
    const owner = screen.getByTestId('part-box-owner');
    expect(owner).toHaveTextContent('no longer available');
    expect(owner).not.toHaveTextContent('maria');
    expect(screen.getByTestId('part-box-text')).toHaveTextContent(
      'Frozen text.'
    );
    expect(screen.getByTestId('part-box-follow-latest')).toBeDisabled();
    expect(screen.getByTestId('part-box-pin-version')).toBeDisabled();
    expect(screen.getByTestId('part-box-version-input')).toBeDisabled();
    expect(screen.getByTestId('part-box-name').tagName).toBe('SPAN');
    expect(
      screen.queryByTestId('part-box-pinned-note-update')
    ).not.toBeInTheDocument();
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Remove the part']);
    fireEvent.click(screen.getByTestId('part-box-remove'));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  test('a deleted part’s wording comes from the host', () => {
    render(
      <PartBox
        part={{ ...libraryPart, unavailable: 'deleted' }}
        labels={{ noLongerAvailable: 'nicht mehr verfügbar' }}
      />
    );
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'nicht mehr verfügbar'
    );
  });

  test('unavailable: false is an ordinary part', () => {
    render(
      <PartBox
        part={{ ...libraryPart, unavailable: false }}
        onModeChange={() => {}}
        onOpenPart={() => {}}
      />
    );
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'by maria · public'
    );
    expect(screen.getByTestId('part-box-follow-latest')).toBeEnabled();
    expect(screen.getByTestId('part-box-name').tagName).toBe('BUTTON');
  });

  test('read-only: no ⋯, radios off, the name still opens the part', () => {
    const onOpenPart = jest.fn();
    render(
      <PartBox
        part={citations}
        mode={{ version: 2 }}
        onModeChange={() => {}}
        onOpenPart={onOpenPart}
        onRemove={() => {}}
        onUpdateToLatest={() => {}}
        readOnly
      />
    );
    expect(screen.queryByTestId('part-box-menu')).not.toBeInTheDocument();
    expect(screen.getByTestId('part-box-follow-latest')).toBeDisabled();
    expect(screen.getByTestId('part-box-version-input')).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Citations' }));
    expect(onOpenPart).toHaveBeenCalledTimes(1);
  });

  test('not editable: the radios are off and ⋯ only opens the part', () => {
    render(
      <PartBox
        part={citations}
        mode={{ version: 2 }}
        onModeChange={() => {}}
        onOpenPart={() => {}}
        onRemove={() => {}}
        onUpdateToLatest={() => {}}
        editable={false}
      />
    );
    expect(screen.getByTestId('part-box-pin-version')).toBeDisabled();
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map(item => item.textContent)
    ).toEqual(['Open the part']);
  });

  test('without onModeChange the radios are off', () => {
    render(<PartBox part={citations} />);
    expect(screen.getByTestId('part-box-follow-latest')).toBeDisabled();
  });

  test('highlight rings a box just placed', () => {
    const { rerender } = render(<PartBox part={citations} highlight />);
    expect(screen.getByTestId('part-box')).toHaveClass('highlight');
    rerender(<PartBox part={citations} />);
    expect(screen.getByTestId('part-box')).not.toHaveClass('highlight');
  });

  describe('naming a part just made', () => {
    function Naming({
      onDone,
      onChange,
    }: {
      onDone: () => void;
      onChange?: (value: string) => void;
    }) {
      const [value, setValue] = React.useState('Thought process');
      return (
        <PartBox
          part={{ ...citations, name: value, latestVersion: 1 }}
          savedText="Your thought process -"
          onModeChange={() => {}}
          naming={{
            value,
            onChange: next => {
              onChange?.(next);
              setValue(next);
            },
            onDone,
          }}
        />
      );
    }

    test('the name is a focused field with the name selected', () => {
      render(<Naming onDone={() => {}} />);
      const input = screen.getByTestId(
        'part-box-name-input'
      ) as HTMLInputElement;
      expect(input).toHaveFocus();
      expect(input).toHaveValue('Thought process');
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe('Thought process'.length);
      expect(screen.getByTestId('part-box-owner')).toHaveTextContent('yours');
      expect(screen.getByTestId('part-box-follow-latest')).toBeChecked();
    });

    test('typing renames; Enter finishes once, even as focus leaves after', () => {
      const onDone = jest.fn();
      const onChange = jest.fn();
      render(<Naming onDone={onDone} onChange={onChange} />);
      const input = screen.getByTestId('part-box-name-input');
      fireEvent.change(input, { target: { value: 'How you think' } });
      expect(onChange).toHaveBeenCalledWith('How you think');
      expect(input).toHaveValue('How you think');
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(onDone).toHaveBeenCalledTimes(1);
      fireEvent.blur(input);
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test('a host that re-renders before ending the naming still gets one onDone', () => {
      const onDone = jest.fn();
      function Slow() {
        const [, setTick] = React.useState(0);
        return (
          <PartBox
            part={citations}
            naming={{
              value: 'Citations',
              onChange: () => {},
              onDone: () => {
                onDone();
                setTick(n => n + 1);
              },
            }}
          />
        );
      }
      render(<Slow />);
      const input = screen.getByTestId('part-box-name-input');
      fireEvent.keyDown(input, { key: 'Enter' });
      fireEvent.blur(input);
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    test('Escape or leaving the field finishes too', () => {
      const onDone = jest.fn();
      const { unmount } = render(<Naming onDone={onDone} />);
      fireEvent.keyDown(screen.getByTestId('part-box-name-input'), {
        key: 'Escape',
      });
      expect(onDone).toHaveBeenCalledTimes(1);
      unmount();

      const onLeave = jest.fn();
      render(<Naming onDone={onLeave} />);
      fireEvent.blur(screen.getByTestId('part-box-name-input'));
      expect(onLeave).toHaveBeenCalledTimes(1);
    });
  });

  describe('a new part, not created yet', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    function NewPart({
      initial = { name: 'cita', text: '' },
      onCreate,
      onRemove,
      highlight = true,
    }: {
      initial?: { name: string; text: string };
      onCreate: () => void;
      onRemove?: () => void;
      highlight?: boolean;
    }) {
      const [draft, setDraft] = React.useState(initial);
      return (
        <div>
          <PartBox
            newPart={{ ...draft, onChange: setDraft, onCreate }}
            onRemove={onRemove}
            highlight={highlight}
          />
          <button type="button">Elsewhere</button>
        </div>
      );
    }

    const leave = () => {
      act(() => screen.getByRole('button', { name: 'Elsewhere' }).focus());
      act(() => {
        jest.runOnlyPendingTimers();
      });
    };

    test('the name and the text are fields, with no radios yet', () => {
      render(<NewPart onCreate={() => {}} />);
      expect(screen.getByTestId('part-box-name-input')).toHaveValue('cita');
      expect(screen.getByTestId('part-box-text-input')).toHaveValue('');
      expect(screen.getByTestId('part-box-text-input')).toHaveFocus();
      expect(
        screen.queryByTestId('part-box-follow-latest')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('part-box-owner')).toHaveTextContent('yours');
    });

    test('an unnamed new part focuses its name', () => {
      render(<NewPart initial={{ name: '', text: '' }} onCreate={() => {}} />);
      expect(screen.getByTestId('part-box-name-input')).toHaveFocus();
    });

    test('a restored new part (not just placed) leaves the focus alone', () => {
      render(<NewPart onCreate={() => {}} highlight={false} />);
      expect(document.body).toHaveFocus();
    });

    test('leaving the box with a name and text creates the part', () => {
      const onCreate = jest.fn();
      render(<NewPart onCreate={onCreate} />);
      fireEvent.change(screen.getByTestId('part-box-text-input'), {
        target: { value: 'Cite every claim.' },
      });
      fireEvent.change(screen.getByTestId('part-box-name-input'), {
        target: { value: 'Citations' },
      });
      act(() => screen.getByTestId('part-box-name-input').focus());
      act(() => screen.getByTestId('part-box-text-input').focus());
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expect(onCreate).not.toHaveBeenCalled();
      leave();
      expect(onCreate).toHaveBeenCalledTimes(1);
    });

    test('leaving it without text creates nothing', () => {
      const onCreate = jest.fn();
      render(<NewPart onCreate={onCreate} />);
      leave();
      expect(onCreate).not.toHaveBeenCalled();
    });

    test('going to its ⋯ menu stays inside; Remove the part discards it', () => {
      const onCreate = jest.fn();
      const onRemove = jest.fn();
      render(
        <NewPart
          initial={{ name: 'Citations', text: 'Cite every claim.' }}
          onCreate={onCreate}
          onRemove={onRemove}
        />
      );
      openMenu();
      expect(screen.getByTestId('part-box-remove')).toHaveFocus();
      expect(
        screen.getAllByRole('menuitem').map(item => item.textContent)
      ).toEqual(['Remove the part']);
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expect(onCreate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId('part-box-remove'));
      act(() => {
        jest.runOnlyPendingTimers();
      });
      expect(onRemove).toHaveBeenCalledTimes(1);
      expect(onCreate).not.toHaveBeenCalled();
    });
  });

  test('labels come from the host', () => {
    render(
      <PartBox
        part={libraryPart}
        mode={{ version: 4 }}
        onModeChange={() => {}}
        onUpdateToLatest={() => {}}
        pinnedNote
        labels={{
          part: 'Teil',
          byCreator: name => `von ${name}`,
          public: 'öffentlich',
          followLatest: 'Immer neueste',
          pinToVersion: 'Version festlegen',
          pinnedTo: version => `Festgelegt auf v${version}`,
          updateToLatest: 'Auf neueste',
        }}
      />
    );
    expect(screen.getByText('Teil')).toBeInTheDocument();
    expect(screen.getByTestId('part-box-owner')).toHaveTextContent(
      'von maria · öffentlich'
    );
    expect(screen.getByLabelText('Immer neueste')).toBeInTheDocument();
    expect(screen.getByTestId('part-box-pinned-note')).toHaveTextContent(
      'Festgelegt auf v4 · Auf neueste'
    );
  });
});
