import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import PartPicker, {
  PartPickerGroup,
  PartPickerGroupKey,
  PartPickerItem,
  PartPickerProps,
} from './PartPicker';

const outputFormat: PartPickerItem = {
  id: 'PRT-out',
  name: 'Output format',
  creatorName: 'nkrt',
  visibility: 'yours',
  latestVersion: 2,
  preview: 'You respond in markdown…',
};
const traits: PartPickerItem = {
  id: 'PRT-traits',
  name: 'Traits',
  creatorName: 'nkrt',
  visibility: 'yours',
  latestVersion: 1,
};
const optionsRisk: PartPickerItem = {
  id: 'PRT-risk',
  name: 'Options risk rules',
  creatorName: 'alex',
  visibility: 'shared',
  latestVersion: 3,
  preview: 'Never size a position above 2%…',
};
const concise: PartPickerItem = {
  id: 'PRT-concise',
  name: 'Concise markdown answers',
  creatorName: 'maria',
  visibility: 'public',
  latestVersion: 7,
};

const allGroups: Partial<Record<PartPickerGroupKey, PartPickerGroup>> = {
  mine: { items: [outputFormat, traits] },
  shared: { items: [optionsRisk] },
  library: { items: [concise] },
};

const anchorRect = { top: 100, bottom: 120, left: 60, right: 62 };

function renderPicker(props: Partial<PartPickerProps> = {}) {
  const handlers = {
    onPick: jest.fn(),
    onBrowse: jest.fn(),
    onNew: jest.fn(),
    onClose: jest.fn(),
    onSearch: jest.fn(),
  };
  const utils = render(
    <PartPicker
      anchor={anchorRect}
      groups={allGroups}
      {...handlers}
      {...props}
    />
  );
  return { ...utils, ...handlers };
}

const options = () => screen.getAllByRole('option');
const activeOption = () =>
  options().find(option => option.getAttribute('aria-selected') === 'true');
const key = (
  k: string,
  target: Element = document.activeElement ?? document.body
) => fireEvent.keyDown(target, { key: k });

describe('PartPicker', () => {
  test('lists Mine, Shared with me and Library, then Browse the whole library and New part', () => {
    renderPicker();
    const titles = screen
      .getAllByRole('group')
      .map(group => group.firstChild?.textContent);
    expect(titles).toEqual(['Mine', 'Shared with me', 'Library']);
    expect(options().map(option => option.textContent)).toEqual([
      'Output formatYou respond in markdown…',
      'Traits',
      'Options risk rulesby alex · Never size a position above 2%…',
      'Concise markdown answersby maria',
      'Browse the whole library',
      'New part',
    ]);
    expect(
      within(screen.getByTestId('part-picker-group-mine')).getAllByRole(
        'option'
      )
    ).toHaveLength(2);
  });

  test('a group with nothing to say is left out', () => {
    renderPicker({
      groups: { mine: { items: [traits] }, shared: { items: [] } },
    });
    expect(screen.getByTestId('part-picker-group-mine')).toBeInTheDocument();
    expect(
      screen.queryByTestId('part-picker-group-shared')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('part-picker-group-library')
    ).not.toBeInTheDocument();
  });

  test('Browse and New part show only with their callbacks', () => {
    renderPicker({ onBrowse: undefined, onNew: undefined });
    expect(screen.queryByTestId('part-picker-browse')).not.toBeInTheDocument();
    expect(screen.queryByTestId('part-picker-new')).not.toBeInTheDocument();
  });

  test('a pick carries the group it came from', () => {
    const { onPick } = renderPicker();
    fireEvent.click(
      screen.getByTestId('part-picker-option-library-PRT-concise')
    );
    expect(onPick).toHaveBeenLastCalledWith(concise, 'library');
    fireEvent.click(screen.getByTestId('part-picker-option-shared-PRT-risk'));
    expect(onPick).toHaveBeenLastCalledWith(optionsRisk, 'shared');
    fireEvent.click(screen.getByTestId('part-picker-option-mine-PRT-out'));
    expect(onPick).toHaveBeenLastCalledWith(outputFormat, 'mine');
  });

  test('Browse the whole library', () => {
    const { onBrowse } = renderPicker();
    fireEvent.click(screen.getByTestId('part-picker-browse'));
    expect(onBrowse).toHaveBeenCalledTimes(1);
  });

  test('New part is named after the search text', () => {
    const { onNew } = renderPicker();
    fireEvent.click(screen.getByTestId('part-picker-new'));
    expect(onNew).toHaveBeenLastCalledWith('');

    fireEvent.change(screen.getByTestId('part-picker-search'), {
      target: { value: '  cita ' },
    });
    const create = screen.getByTestId('part-picker-new');
    expect(create).toHaveTextContent('New part named “cita”');
    fireEvent.click(create);
    expect(onNew).toHaveBeenLastCalledWith('cita');
  });

  test('a hint replaces the group’s items', () => {
    renderPicker({
      groups: {
        mine: { items: [traits] },
        shared: { items: [optionsRisk], hint: 'Sign in to see shared parts' },
        library: { items: [], hint: 'Sign in to see the Library' },
      },
    });
    expect(screen.getByTestId('part-picker-shared-hint')).toHaveTextContent(
      'Sign in to see shared parts'
    );
    expect(screen.getByTestId('part-picker-library-hint')).toHaveTextContent(
      'Sign in to see the Library'
    );
    expect(
      screen.queryByTestId('part-picker-option-shared-PRT-risk')
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('group')).toHaveLength(3);
  });

  test('loading and empty groups say so; empty while searching says No matches', () => {
    renderPicker({
      groups: {
        mine: { items: [], empty: true },
        shared: { items: [optionsRisk], loading: true },
        library: { items: [], empty: true },
      },
    });
    expect(screen.getByTestId('part-picker-mine-empty')).toHaveTextContent(
      'No parts of yours yet'
    );
    expect(screen.getByTestId('part-picker-shared-loading')).toHaveTextContent(
      'Loading…'
    );
    expect(
      screen.queryByTestId('part-picker-option-shared-PRT-risk')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('part-picker-library-empty')).toHaveTextContent(
      'Nothing in the Library yet'
    );

    fireEvent.change(screen.getByTestId('part-picker-search'), {
      target: { value: 'zebra' },
    });
    expect(screen.getByTestId('part-picker-mine-empty')).toHaveTextContent(
      'No matches'
    );
  });

  describe('search', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    test('reports the text 200 ms after the last change, once', () => {
      const { onSearch } = renderPicker();
      const field = screen.getByTestId('part-picker-search');
      fireEvent.change(field, { target: { value: 'c' } });
      act(() => {
        jest.advanceTimersByTime(150);
      });
      fireEvent.change(field, { target: { value: 'ci' } });
      act(() => {
        jest.advanceTimersByTime(150);
      });
      fireEvent.change(field, { target: { value: 'cit' } });
      act(() => {
        jest.advanceTimersByTime(199);
      });
      expect(onSearch).not.toHaveBeenCalled();
      act(() => {
        jest.advanceTimersByTime(1);
      });
      expect(onSearch).toHaveBeenCalledTimes(1);
      expect(onSearch).toHaveBeenCalledWith('cit');
    });

    test('opening does not search, and clearing searches the blank list', () => {
      const { onSearch } = renderPicker();
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(onSearch).not.toHaveBeenCalled();
      const field = screen.getByTestId('part-picker-search');
      fireEvent.change(field, { target: { value: 'cit' } });
      act(() => {
        jest.advanceTimersByTime(200);
      });
      fireEvent.click(screen.getByTestId('part-picker-search-clear'));
      act(() => {
        jest.advanceTimersByTime(200);
      });
      expect(onSearch.mock.calls).toEqual([['cit'], ['']]);
    });

    test('a `/` in an editor drives the search through query, keeping the caret there', () => {
      const editor = document.createElement('textarea');
      document.body.appendChild(editor);
      editor.focus();
      const handlers = {
        onPick: jest.fn(),
        onClose: jest.fn(),
        onSearch: jest.fn(),
      };
      const { rerender } = render(
        <PartPicker
          anchor={anchorRect}
          groups={allGroups}
          query=""
          {...handlers}
        />
      );
      expect(editor).toHaveFocus();
      rerender(
        <PartPicker
          anchor={anchorRect}
          groups={allGroups}
          query="ci"
          {...handlers}
        />
      );
      expect(screen.getByTestId('part-picker-search')).toHaveValue('ci');
      act(() => {
        jest.advanceTimersByTime(200);
      });
      expect(handlers.onSearch).toHaveBeenCalledWith('ci');
      editor.remove();
    });
  });

  describe('keyboard', () => {
    test('the first option is active; arrows move and wrap; Enter picks', () => {
      const { onPick } = renderPicker();
      const field = screen.getByTestId('part-picker-search');
      expect(field).toHaveFocus();
      expect(activeOption()).toHaveTextContent('Output format');
      expect(field).toHaveAttribute(
        'aria-activedescendant',
        activeOption()?.id
      );

      key('ArrowDown');
      expect(activeOption()).toHaveTextContent('Traits');
      key('ArrowDown');
      key('ArrowDown');
      expect(activeOption()).toHaveTextContent('Concise markdown answers');
      key('Enter');
      expect(onPick).toHaveBeenCalledWith(concise, 'library');

      key('ArrowDown');
      key('ArrowDown');
      expect(activeOption()).toHaveTextContent('New part');
      key('ArrowDown');
      expect(activeOption()).toHaveTextContent('Output format');
      key('ArrowUp');
      expect(activeOption()).toHaveTextContent('New part');
    });

    test('Enter on Browse and on New part', () => {
      const { onBrowse, onNew } = renderPicker({
        groups: { mine: { items: [traits] } },
      });
      key('ArrowDown');
      key('Enter');
      expect(onBrowse).toHaveBeenCalledTimes(1);
      key('ArrowDown');
      key('Enter');
      expect(onNew).toHaveBeenCalledWith('');
    });

    test('typing puts the first option back in front', () => {
      renderPicker();
      key('ArrowDown');
      expect(activeOption()).toHaveTextContent('Traits');
      fireEvent.change(screen.getByTestId('part-picker-search'), {
        target: { value: 't' },
      });
      expect(activeOption()).toHaveTextContent('Output format');
    });

    test('the pointer moves the active option', () => {
      renderPicker();
      fireEvent.mouseMove(
        screen.getByTestId('part-picker-option-shared-PRT-risk')
      );
      expect(activeOption()).toHaveTextContent('Options risk rules');
    });

    test('Escape closes', () => {
      const { onClose } = renderPicker();
      key('Escape');
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('keys typed in the editor that opened it reach the menu, not the editor', () => {
      const onEditorKey = jest.fn();
      const handlers = { onPick: jest.fn(), onClose: jest.fn() };
      render(
        <>
          <textarea data-testid="editor" onKeyDown={onEditorKey} />
          <PartPicker
            anchor={anchorRect}
            groups={allGroups}
            query=""
            {...handlers}
          />
        </>
      );
      const editor = screen.getByTestId('editor');
      act(() => editor.focus());
      key('ArrowDown', editor);
      const enter = fireEvent.keyDown(editor, { key: 'Enter' });
      expect(enter).toBe(false);
      expect(handlers.onPick).toHaveBeenCalledWith(traits, 'mine');
      key('Escape', editor);
      expect(handlers.onClose).toHaveBeenCalledTimes(1);
      expect(onEditorKey).not.toHaveBeenCalled();
      key('a', editor);
      expect(onEditorKey).toHaveBeenCalledTimes(1);
    });

    test('Enter with nothing to pick is left alone', () => {
      renderPicker({ groups: {}, onBrowse: undefined, onNew: undefined });
      const enter = fireEvent.keyDown(
        screen.getByTestId('part-picker-search'),
        {
          key: 'Enter',
        }
      );
      expect(enter).toBe(true);
    });
  });

  test('a press outside closes it; a press on its button does not', () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    const { onClose } = renderPicker({ anchor: button });
    fireEvent.pointerDown(button);
    fireEvent.pointerDown(screen.getByTestId('part-picker-search'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
    button.remove();
  });

  test('focus goes back to the button it opened from', () => {
    const button = document.createElement('button');
    document.body.appendChild(button);
    const { unmount } = renderPicker({ anchor: button });
    expect(screen.getByTestId('part-picker-search')).toHaveFocus();
    unmount();
    expect(button).toHaveFocus();
    button.remove();
  });

  describe('placement', () => {
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const originalHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetHeight'
    );
    const originalWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'offsetWidth'
    );

    const menuSize = (width: number, height: number) => {
      Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
        configurable: true,
        get() {
          return (this as HTMLElement).dataset.testid === 'part-picker'
            ? height
            : 0;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return (this as HTMLElement).dataset.testid === 'part-picker'
            ? width
            : 0;
        },
      });
    };

    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        value: 1000,
      });
      Object.defineProperty(window, 'innerHeight', {
        configurable: true,
        value: 800,
      });
    });

    afterEach(() => {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      if (originalHeight)
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetHeight',
          originalHeight
        );
      if (originalWidth)
        Object.defineProperty(
          HTMLElement.prototype,
          'offsetWidth',
          originalWidth
        );
    });

    test('opens under a caret rectangle, at its left edge', () => {
      menuSize(320, 300);
      renderPicker({
        anchor: { top: 200, bottom: 218, left: 140, right: 141 },
      });
      expect(screen.getByTestId('part-picker')).toHaveStyle({
        top: '222px',
        left: '140px',
      });
    });

    test('goes above the caret when there is no room below', () => {
      menuSize(320, 300);
      renderPicker({
        anchor: { top: 700, bottom: 718, left: 140, right: 141 },
      });
      expect(screen.getByTestId('part-picker')).toHaveStyle({ top: '396px' });
    });

    test('stays inside the window at its right edge', () => {
      menuSize(320, 300);
      renderPicker({
        anchor: { top: 200, bottom: 218, left: 900, right: 901 },
      });
      expect(screen.getByTestId('part-picker')).toHaveStyle({ left: '672px' });
    });

    test('too tall for either side: the roomier side, scrolling', () => {
      menuSize(320, 600);
      renderPicker({ anchor: { top: 300, bottom: 318, left: 40, right: 41 } });
      expect(screen.getByTestId('part-picker')).toHaveStyle({
        top: '322px',
        maxHeight: '470px',
      });
    });

    test('opens under a button', () => {
      menuSize(320, 300);
      const button = document.createElement('button');
      document.body.appendChild(button);
      button.getBoundingClientRect = () =>
        ({
          top: 50,
          bottom: 82,
          left: 24,
          right: 140,
          width: 116,
          height: 32,
        }) as DOMRect;
      renderPicker({ anchor: button });
      expect(screen.getByTestId('part-picker')).toHaveStyle({
        top: '86px',
        left: '24px',
      });
      button.remove();
    });

    test('follows a new caret rectangle', () => {
      menuSize(320, 300);
      const handlers = { onPick: jest.fn(), onClose: jest.fn() };
      const { rerender } = render(
        <PartPicker
          anchor={{ top: 200, bottom: 218, left: 140, right: 141 }}
          groups={allGroups}
          query="c"
          {...handlers}
        />
      );
      rerender(
        <PartPicker
          anchor={{ top: 240, bottom: 258, left: 180, right: 181 }}
          groups={allGroups}
          query="ci"
          {...handlers}
        />
      );
      expect(screen.getByTestId('part-picker')).toHaveStyle({
        top: '262px',
        left: '180px',
      });
    });
  });

  test('labels come from the host', () => {
    renderPicker({
      labels: {
        mine: 'Meine',
        shared: 'Mit mir geteilt',
        library: 'Bibliothek',
        browseLibrary: 'Ganze Bibliothek',
        newPartNamed: name => `Neuer Teil „${name}“`,
        byCreator: name => `von ${name}`,
        searchPlaceholder: 'Teile suchen',
      },
    });
    expect(screen.getByPlaceholderText('Teile suchen')).toBeInTheDocument();
    expect(screen.getByText('Bibliothek')).toBeInTheDocument();
    expect(screen.getByTestId('part-picker-browse')).toHaveTextContent(
      'Ganze Bibliothek'
    );
    expect(
      screen.getByTestId('part-picker-option-library-PRT-concise')
    ).toHaveTextContent('von maria');
    fireEvent.change(screen.getByTestId('part-picker-search'), {
      target: { value: 'cita' },
    });
    expect(screen.getByTestId('part-picker-new')).toHaveTextContent(
      'Neuer Teil „cita“'
    );
  });
});
