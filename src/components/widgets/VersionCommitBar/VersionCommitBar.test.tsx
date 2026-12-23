import React from 'react';
import fs from 'fs';
import path from 'path';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom';
import VersionCommitBar, { VersionCommitBarProps } from './VersionCommitBar';
import VersionCommitPanel from './VersionCommitPanel';
import { useVersionCommit } from './versionCommit';

type HarnessProps = Partial<Omit<VersionCommitBarProps, 'commit'>> & {
  resetKey?: unknown;
};

/** A host: the bar in its own row, the strip under it, as AgentEditor lays them out. */
function Harness({ resetKey, ...props }: HarnessProps) {
  const commit = useVersionCommit({ resetKey, committing: props.committing });
  const shared = {
    commit,
    version: 3,
    changed: false,
    onCommit: jest.fn(),
    'data-testid': 'item',
    ...props,
  };
  return (
    <div>
      <div data-testid="host-bar">
        <span>Instruction</span>
        <VersionCommitBar {...shared} />
      </div>
      <VersionCommitPanel {...shared} />
    </div>
  );
}

function renderBar(props: HarnessProps = {}) {
  const onCommit = jest.fn();
  const onShowHistory = jest.fn();
  const all = { onCommit, onShowHistory, ...props };
  const utils = render(<Harness {...all} />);
  const rerender = (next: HarnessProps) =>
    utils.rerender(<Harness {...all} {...next} />);
  return { ...utils, rerender, onCommit, onShowHistory };
}

const commitButton = () => screen.getByTestId('item-commit');
const panel = () => screen.queryByTestId('item-commit-panel');
const openStrip = () => fireEvent.click(commitButton());

describe('VersionCommitBar', () => {
  describe('the version', () => {
    test('current: says the committed version, and Commit waits for a change', () => {
      renderBar();
      const status = screen.getByTestId('item-version');
      expect(status).toHaveTextContent(/^v3$/);
      expect(status).not.toHaveClass('versionDraft');
      expect(commitButton()).toHaveTextContent('Commit');
      expect(commitButton()).toBeDisabled();
      expect(commitButton()).toHaveAttribute('aria-expanded', 'false');
    });

    test('draft: counts the changes from the version, or from the one the draft started from', () => {
      const { rerender } = renderBar({ changed: true });
      expect(screen.getByTestId('item-version')).toHaveTextContent(
        'Draft · changes since v3'
      );
      expect(screen.getByTestId('item-version')).toHaveClass('versionDraft');
      expect(commitButton()).toBeEnabled();

      rerender({ changed: true, draftFrom: 2 });
      expect(screen.getByTestId('item-version')).toHaveTextContent(
        'Draft · changes since v2'
      );
      openStrip();
      expect(panel()).toHaveTextContent(
        'Commit makes your draft v4, the version chats run.'
      );
    });

    test.each([null, 0])(
      'never committed (version %p): a draft not committed yet, which commits as v1',
      version => {
        renderBar({ version, changed: true });
        expect(screen.getByTestId('item-version')).toHaveTextContent(
          /^Draft · not committed yet$/
        );
        expect(screen.getByTestId('item-version')).toHaveClass('versionDraft');
        openStrip();
        expect(panel()).toHaveTextContent(
          'Commit makes your draft v1, the version chats run.'
        );
      }
    );

    test('an item without versions shows no version', () => {
      renderBar({ version: undefined });
      expect(screen.queryByTestId('item-version')).not.toBeInTheDocument();
      expect(commitButton()).toBeInTheDocument();
    });
  });

  describe('the draft’s autosave', () => {
    test('saving', () => {
      renderBar({ changed: true, draftStatus: 'saving' });
      const status = screen.getByTestId('item-draft-status');
      expect(status).toHaveTextContent('Saving draft…');
      expect(status).not.toHaveAttribute('role');
      expect(screen.getByTestId('item-version')).toHaveTextContent(
        'Draft · changes since v3Saving draft…'
      );
    });

    test('saved, the quiet state the narrow bar hides', () => {
      renderBar({ changed: true, draftStatus: 'saved' });
      const status = screen.getByTestId('item-draft-status');
      expect(status).toHaveTextContent('Draft saved');
      expect(status).toHaveClass('draftSaved');
      expect(status).not.toHaveAttribute('role');
    });

    test('failed, as an alert', () => {
      renderBar({ changed: true, draftStatus: 'failed' });
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Couldn’t save the draft');
      expect(alert).toHaveClass('draftFailed');
      expect(alert).toHaveAttribute('data-testid', 'item-draft-status');
    });

    test('none', () => {
      renderBar({ changed: true, draftStatus: null });
      expect(screen.queryByTestId('item-draft-status')).not.toBeInTheDocument();
    });
  });

  describe('Commit', () => {
    test('is disabled when nothing changed, when the draft is invalid, and while committing', () => {
      const { rerender } = renderBar({ changed: false });
      expect(commitButton()).toBeDisabled();
      rerender({ changed: true, valid: false });
      expect(commitButton()).toBeDisabled();
      rerender({ changed: true, committing: true });
      expect(commitButton()).toBeDisabled();
      rerender({ changed: true });
      expect(commitButton()).toBeEnabled();
    });

    test('opens the strip under the host’s bar, focused, and closes it again', () => {
      renderBar({ changed: true });
      expect(panel()).not.toBeInTheDocument();
      openStrip();
      expect(panel()).toBeInTheDocument();
      expect(commitButton()).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('host-bar')).not.toContainElement(panel());
      expect(screen.getByTestId('item-commit-message')).toHaveFocus();
      expect(screen.getByTestId('item-commit-message')).toHaveAttribute(
        'maxLength',
        '500'
      );
      expect(screen.getByTestId('item-commit-message')).toHaveAttribute(
        'placeholder',
        'What changed? (optional)'
      );
      openStrip();
      expect(panel()).not.toBeInTheDocument();
    });

    test('Enter commits the trimmed message', () => {
      const { onCommit } = renderBar({ changed: true });
      openStrip();
      userEvent.type(
        screen.getByTestId('item-commit-message'),
        '  Shorter name  {enter}'
      );
      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit).toHaveBeenCalledWith('Shorter name');
    });

    test('the strip’s Commit commits the message, an empty one too', () => {
      const { onCommit } = renderBar({ changed: true });
      openStrip();
      fireEvent.click(screen.getByTestId('item-commit-confirm'));
      expect(onCommit).toHaveBeenCalledWith('');
    });

    test('Escape closes the strip without committing; the message is there when it opens again', () => {
      const { onCommit } = renderBar({ changed: true });
      openStrip();
      fireEvent.change(screen.getByTestId('item-commit-message'), {
        target: { value: 'Half typed' },
      });
      fireEvent.keyDown(screen.getByTestId('item-commit-message'), {
        key: 'Escape',
      });
      expect(panel()).not.toBeInTheDocument();
      openStrip();
      expect(screen.getByTestId('item-commit-message')).toHaveValue(
        'Half typed'
      );
      expect(onCommit).not.toHaveBeenCalled();
    });

    test('Cancel closes the strip without committing', () => {
      const { onCommit } = renderBar({ changed: true });
      openStrip();
      fireEvent.click(screen.getByTestId('item-commit-cancel'));
      expect(panel()).not.toBeInTheDocument();
      expect(onCommit).not.toHaveBeenCalled();
    });

    test('while committing, the strip stays open and nothing in it can be pressed', () => {
      const { rerender, onCommit } = renderBar({ changed: true });
      openStrip();
      rerender({ changed: true, committing: true });
      expect(panel()).toBeInTheDocument();
      expect(commitButton()).toHaveTextContent('Committing…');
      expect(screen.getByTestId('item-commit-message')).toBeDisabled();
      expect(screen.getByTestId('item-commit-cancel')).toBeDisabled();
      expect(screen.getByTestId('item-commit-confirm')).toBeDisabled();
      expect(screen.getByTestId('item-commit-confirm')).toHaveTextContent(
        'Committing…'
      );
      fireEvent.submit(panel()!);
      expect(onCommit).not.toHaveBeenCalled();
    });

    test('an invalid draft can’t be committed from an open strip', () => {
      const { rerender, onCommit } = renderBar({ changed: true });
      openStrip();
      rerender({ changed: true, valid: false });
      expect(screen.getByTestId('item-commit-confirm')).toBeDisabled();
      fireEvent.submit(panel()!);
      expect(onCommit).not.toHaveBeenCalled();
    });

    test('the strip hides while nothing is changed', () => {
      const { rerender } = renderBar({ changed: true });
      openStrip();
      rerender({ changed: false });
      expect(panel()).not.toBeInTheDocument();
    });

    test('the end of a commit closes the strip and clears its message', () => {
      const { rerender } = renderBar({ changed: true });
      openStrip();
      fireEvent.change(screen.getByTestId('item-commit-message'), {
        target: { value: 'Shorter name' },
      });
      rerender({ changed: true, committing: true });
      rerender({ changed: true, committing: false });
      expect(panel()).not.toBeInTheDocument();
      openStrip();
      expect(screen.getByTestId('item-commit-message')).toHaveValue('');
    });

    test('a new reset key from the host closes the strip and clears its message', () => {
      const { rerender } = renderBar({ changed: true, resetKey: 'v3' });
      openStrip();
      fireEvent.change(screen.getByTestId('item-commit-message'), {
        target: { value: 'Shorter name' },
      });
      rerender({ changed: true, resetKey: 'v3' });
      expect(panel()).toBeInTheDocument();
      rerender({ changed: true, resetKey: 'v4' });
      expect(panel()).not.toBeInTheDocument();
      openStrip();
      expect(screen.getByTestId('item-commit-message')).toHaveValue('');
    });

    test('without onCommit there is no Commit, no strip and no divider', () => {
      const { container } = renderBar({ onCommit: undefined, changed: true });
      expect(screen.queryByTestId('item-commit')).not.toBeInTheDocument();
      expect(panel()).not.toBeInTheDocument();
      expect(container.querySelector('.divider')).toBeNull();
    });

    test('a primary action takes Commit’s place for an item saved without versions', () => {
      const onSave = jest.fn();
      renderBar({
        onCommit: undefined,
        version: undefined,
        primaryAction: { label: 'Save', onClick: onSave, testId: 'item-save' },
      });
      fireEvent.click(screen.getByTestId('item-save'));
      expect(onSave).toHaveBeenCalledTimes(1);
      expect(
        screen.getByTestId('item-save').previousElementSibling
      ).toHaveClass('divider');
      expect(screen.queryByTestId('item-commit')).not.toBeInTheDocument();
    });
  });

  describe('History and the menu', () => {
    const actions = (onImport = jest.fn(), onExport = jest.fn()) => [
      {
        label: 'Import',
        onClick: onImport,
        testId: 'item-import',
        menuTestId: 'item-more-import',
      },
      {
        label: 'Export',
        onClick: onExport,
        disabled: true,
        testId: 'item-export',
        menuTestId: 'item-more-export',
      },
    ];

    test('wide: History and the secondary actions are buttons, which the narrow bar hides', () => {
      const onImport = jest.fn();
      const { onShowHistory } = renderBar({
        secondaryActions: actions(onImport),
      });
      const history = screen.getByTestId('item-history');
      expect(history).toHaveClass('wideOnly');
      fireEvent.click(history);
      expect(onShowHistory).toHaveBeenCalledTimes(1);

      expect(screen.getByTestId('item-import')).toHaveClass('wideOnly');
      fireEvent.click(screen.getByTestId('item-import'));
      expect(onImport).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('item-export')).toBeDisabled();
      expect(screen.getByTestId('item-export')).toHaveClass('wideOnly');
      expect(screen.getByTestId('item-more').closest('.more')).not.toBeNull();
    });

    test('narrow: the menu holds History and the enabled actions', () => {
      const onImport = jest.fn();
      const { onShowHistory } = renderBar({
        secondaryActions: actions(onImport),
      });
      const open = () =>
        fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
      open();
      expect(
        within(screen.getByTestId('item-more-menu'))
          .getAllByRole('menuitem')
          .map(item => item.textContent)
      ).toEqual(['History', 'Import']);
      fireEvent.click(screen.getByTestId('item-more-history'));
      expect(onShowHistory).toHaveBeenCalledTimes(1);
      open();
      fireEvent.click(screen.getByTestId('item-more-import'));
      expect(onImport).toHaveBeenCalledTimes(1);
    });

    test('with nothing to hold there is no menu, and no History without onShowHistory', () => {
      renderBar({ onShowHistory: undefined });
      expect(screen.queryByTestId('item-history')).not.toBeInTheDocument();
      expect(screen.queryByTestId('item-more')).not.toBeInTheDocument();
    });

    test('the stylesheet moves them at 640 px and quiets the bar at 400 px', () => {
      const scss = fs.readFileSync(
        path.join(__dirname, 'VersionCommitBar.module.scss'),
        'utf8'
      );
      const query = (width: string) => {
        const from = scss.indexOf(`@container (max-width: ${width}) {`);
        expect(from).toBeGreaterThanOrEqual(0);
        return scss.slice(from, scss.indexOf('\n}\n', from));
      };
      expect(scss).toMatch(/\n\.more \{\n {2}display: none;\n\}/);
      const narrow = query('639.98px');
      expect(narrow).toMatch(/\.actions \.wideOnly \{\n {4}display: none;/);
      expect(narrow).toMatch(/\.actions \.more \{\n {4}display: flex;/);
      const narrowest = query('399.98px');
      expect(narrowest).toMatch(
        /\.versionStatus \.draftSaved \{\n {4}display: none;/
      );
      expect(narrowest).toMatch(/\.actions \.divider \{\n {4}display: none;/);
    });
  });

  describe('menu actions', () => {
    const secondary = () => [
      {
        label: 'Import',
        onClick: jest.fn(),
        testId: 'item-import',
        menuTestId: 'item-more-import',
      },
      {
        label: 'Export',
        onClick: jest.fn(),
        disabled: true,
        testId: 'item-export',
      },
    ];
    const menuOnly = (discard = jest.fn(), remove = jest.fn()) => [
      { label: 'Discard draft', onClick: discard, testId: 'item-discard' },
      {
        label: 'Delete',
        onClick: remove,
        testId: 'item-delete',
        menuTestId: 'item-more-delete',
      },
      { label: 'Report', onClick: jest.fn(), disabled: true },
    ];
    const openMenu = () =>
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const shown = () =>
      within(screen.getByTestId('item-more-menu'))
        .getAllByRole('menuitem')
        .map(item => item.textContent);
    /** What the bar's container query does under 640 px. */
    const narrowBar = () => {
      const style = document.createElement('style');
      style.textContent = '.wideOnly { display: none; }';
      document.head.appendChild(style);
      return () => style.remove();
    };

    test('wide: the menu shows, History stays a button, and the menu holds only the menu actions', () => {
      const discard = jest.fn();
      const remove = jest.fn();
      renderBar({
        secondaryActions: secondary(),
        menuActions: menuOnly(discard, remove),
      });
      expect(screen.getByTestId('item-more').closest('.more')).toHaveClass(
        'always'
      );
      expect(screen.getByTestId('item-history')).toBeInTheDocument();
      expect(screen.getByTestId('item-import')).toBeInTheDocument();
      openMenu();
      expect(shown()).toEqual(['Discard draft', 'Delete']);
      fireEvent.click(screen.getByTestId('item-discard'));
      expect(discard).toHaveBeenCalledTimes(1);
      openMenu();
      fireEvent.click(screen.getByTestId('item-more-delete'));
      expect(remove).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('item-delete')).not.toBeInTheDocument();
    });

    test('narrow: History and the enabled secondary actions come first, then the menu actions', () => {
      const restore = narrowBar();
      try {
        const { onShowHistory } = renderBar({
          secondaryActions: secondary(),
          menuActions: menuOnly(),
        });
        openMenu();
        expect(shown()).toEqual([
          'History',
          'Import',
          'Discard draft',
          'Delete',
        ]);
        fireEvent.click(screen.getByTestId('item-more-history'));
        expect(onShowHistory).toHaveBeenCalledTimes(1);
      } finally {
        restore();
      }
    });

    test('the menu follows the bar’s width each time it opens', () => {
      renderBar({ secondaryActions: secondary(), menuActions: menuOnly() });
      openMenu();
      expect(shown()).toEqual(['Discard draft', 'Delete']);
      openMenu();
      const restore = narrowBar();
      try {
        openMenu();
        expect(shown()).toEqual([
          'History',
          'Import',
          'Discard draft',
          'Delete',
        ]);
      } finally {
        restore();
      }
    });

    test('without menu actions the menu stays hidden while wide', () => {
      renderBar({ secondaryActions: secondary() });
      expect(screen.getByTestId('item-more').closest('.more')).not.toHaveClass(
        'always'
      );
      renderBar({
        secondaryActions: secondary(),
        menuActions: [{ label: 'Report', onClick: jest.fn(), disabled: true }],
      });
      expect(
        screen.getAllByTestId('item-more').map(el => el.closest('.more'))[1]
      ).not.toHaveClass('always');
    });

    test('menu actions alone still make a menu', () => {
      renderBar({ onShowHistory: undefined, menuActions: menuOnly() });
      expect(screen.queryByTestId('item-history')).not.toBeInTheDocument();
      openMenu();
      expect(shown()).toEqual(['Discard draft', 'Delete']);
    });

    test('a danger action is red in the menu, and a danger button as a button', () => {
      const restore = narrowBar();
      try {
        renderBar({
          secondaryActions: [
            {
              label: 'Discard draft',
              onClick: jest.fn(),
              danger: true,
              testId: 'item-discard-button',
              menuTestId: 'item-more-discard',
            },
          ],
          menuActions: [
            { label: 'Report', onClick: jest.fn(), testId: 'item-report' },
            {
              label: 'Delete',
              onClick: jest.fn(),
              danger: true,
              testId: 'item-delete',
            },
          ],
        });
        expect(screen.getByTestId('item-discard-button')).toHaveClass('danger');
        expect(screen.getByTestId('item-discard-button')).not.toHaveClass(
          'secondary'
        );
        openMenu();
        expect(screen.getByTestId('item-delete')).toHaveClass('itemDanger');
        expect(screen.getByTestId('item-more-discard')).toHaveClass(
          'itemDanger'
        );
        expect(screen.getByTestId('item-report')).not.toHaveClass('itemDanger');
        expect(screen.getByTestId('item-more-history')).not.toHaveClass(
          'itemDanger'
        );
      } finally {
        restore();
      }
    });

    test('a danger primary action is PillButton’s danger variant', () => {
      renderBar({
        onCommit: undefined,
        primaryAction: {
          label: 'Delete',
          onClick: jest.fn(),
          danger: true,
          testId: 'item-primary',
        },
      });
      expect(screen.getByTestId('item-primary')).toHaveClass('danger');
    });

    test('the stylesheet shows a menu with menu actions at every width', () => {
      const scss = fs.readFileSync(
        path.join(__dirname, 'VersionCommitBar.module.scss'),
        'utf8'
      );
      const topLevel = scss.slice(0, scss.indexOf('@container'));
      expect(topLevel).toMatch(/\n\.more\.always \{\n {2}display: flex;\n\}/);
    });
  });

  test('the host’s extra actions sit after the menu and before the divider and Commit', () => {
    renderBar({
      changed: true,
      secondaryActions: [
        { label: 'Import', onClick: jest.fn(), testId: 'item-import' },
      ],
      extraActions: (
        <button type="button" data-testid="use-in-chat">
          Use in a new chat
        </button>
      ),
    });
    const row = screen.getByTestId('item-commit').parentElement!;
    const order = Array.from(row.children).map(
      child =>
        child.getAttribute('data-testid') ??
        child.querySelector('[data-testid]')?.getAttribute('data-testid') ??
        child.className
    );
    expect(order).toEqual([
      'item-history',
      'item-import',
      'item-more',
      'use-in-chat',
      'divider',
      'item-commit',
    ]);
  });

  test('labels override the English defaults', () => {
    renderBar({
      changed: true,
      draftStatus: 'saved',
      labels: {
        commit: 'Publish',
        draftChanges: 'Edited since version {version}',
        draftSaved: 'Kept',
        history: 'Versions',
        commitMessage: 'Note',
        commitHint: 'Publishing makes version {version}.',
        cancel: 'Back',
      },
    });
    expect(screen.getByTestId('item-version')).toHaveTextContent(
      'Edited since version 3Kept'
    );
    expect(screen.getByTestId('item-history')).toHaveTextContent('Versions');
    expect(commitButton()).toHaveTextContent('Publish');
    openStrip();
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    expect(panel()).toHaveTextContent('Publishing makes version 4.');
    expect(screen.getByTestId('item-commit-cancel')).toHaveTextContent('Back');
    expect(screen.getByTestId('item-commit-confirm')).toHaveTextContent(
      'Publish'
    );
  });

  test('size sets the buttons’ size, small by default', () => {
    const { rerender } = renderBar({ changed: true });
    expect(commitButton()).toHaveClass('small');
    rerender({ changed: true, size: 'md' });
    expect(commitButton()).not.toHaveClass('small');
  });

  test('without a test id it renders no test ids', () => {
    function Bare() {
      const commit = useVersionCommit();
      return (
        <VersionCommitBar
          commit={commit}
          version={1}
          changed
          onCommit={jest.fn()}
        />
      );
    }
    const { container } = render(<Bare />);
    expect(container.querySelector('[data-testid]')).toBeNull();
  });
});
