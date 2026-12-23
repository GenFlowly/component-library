import React, { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import VersionCommitBar, { VersionCommitBarProps } from './VersionCommitBar';
import VersionCommitPanel from './VersionCommitPanel';
import { useVersionCommit } from './versionCommit';
import ConversationSubBar from '../../common/ConversationSubBar/ConversationSubBar';
import PillButton from '../../common/PillButton/PillButton';

type DemoProps = Omit<VersionCommitBarProps, 'commit' | 'onCommit'> & {
  /** The frame's width, the bar's size container. */
  width?: number;
  /** Opens the strip on first render. */
  startOpen?: boolean;
};

/** A host bar (a size container, as AgentEditor's is) with the strip under it. */
function Demo({ width = 900, startOpen = false, ...props }: DemoProps) {
  const [committing, setCommitting] = useState(false);
  // Commits made in the story, on top of the version the controls set.
  const [commits, setCommits] = useState(0);
  const version =
    props.version === undefined || commits === 0
      ? props.version
      : (props.version ?? 0) + commits;
  const commit = useVersionCommit({ resetKey: version, committing });
  useEffect(() => {
    if (startOpen) commit.setOpen(true);
    // Opens once, as a click on Commit would.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const shared = {
    ...props,
    commit,
    version,
    committing: props.committing || committing,
    onCommit: () => {
      setCommitting(true);
      setTimeout(() => {
        setCommitting(false);
        setCommits(n => n + 1);
      }, 1200);
    },
    'data-testid': 'story',
  };
  return (
    <div
      style={{
        width,
        border: '1px solid var(--color-border)',
        borderRadius: 10,
        overflow: 'hidden',
        background: 'var(--color-background)',
      }}
    >
      <div
        style={{
          containerType: 'inline-size',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '4px 12px',
          minHeight: 36,
          padding: '3.5px 8px 3.5px 14px',
          borderBottom: '1px solid var(--color-border)',
          fontSize: '0.75rem',
          color: 'var(--color-text-muted)',
        }}
      >
        <span>Instructions › General Purpose Assistant</span>
        <VersionCommitBar {...shared} />
      </div>
      <VersionCommitPanel {...shared} />
      <div style={{ height: 120 }} />
    </div>
  );
}

const meta: Meta<typeof Demo> = {
  title: 'Widgets/VersionCommitBar',
  component: Demo,
  args: {
    version: 3,
    changed: false,
    onShowHistory: () => {},
  },
};

export default meta;
type Story = StoryObj<typeof Demo>;

export const Current: Story = {};

export const Draft: Story = { args: { changed: true } };

export const DraftFromAnOlderVersion: Story = {
  args: { changed: true, draftFrom: 2 },
};

export const NeverCommitted: Story = {
  args: { version: null, changed: true, draftStatus: 'saved' },
};

export const Saving: Story = { args: { changed: true, draftStatus: 'saving' } };

export const Saved: Story = { args: { changed: true, draftStatus: 'saved' } };

export const Failed: Story = { args: { changed: true, draftStatus: 'failed' } };

export const Invalid: Story = { args: { changed: true, valid: false } };

export const StripOpen: Story = {
  args: { changed: true, draftStatus: 'saved', startOpen: true },
};

export const Committing: Story = {
  args: { changed: true, committing: true, startOpen: true },
};

export const WithActions: Story = {
  args: {
    changed: true,
    secondaryActions: [
      { label: 'Import', onClick: () => {} },
      { label: 'Export', onClick: () => {}, disabled: true },
    ],
    extraActions: (
      <PillButton label="Use in a new chat" variant="secondary" size="sm" />
    ),
  },
};

/** Under 640 px History and Import move into the menu. */
export const Narrow: Story = {
  args: {
    ...WithActions.args,
    width: 560,
    draftStatus: 'saved',
  },
};

/** Under 400 px "Draft saved" and the divider hide too. */
export const Narrowest: Story = {
  args: {
    changed: true,
    width: 380,
    draftStatus: 'saved',
  },
};

const menuActions = [
  { label: 'Discard draft', onClick: () => {} },
  { label: 'Delete', onClick: () => {}, danger: true },
  { label: 'Report', onClick: () => {} },
  { label: 'Block', onClick: () => {} },
];

/** The host's own menu items: the menu shows at every width; wide, it holds only these. */
export const WithMenuActions: Story = {
  args: {
    changed: true,
    draftStatus: 'saved',
    secondaryActions: [{ label: 'Import', onClick: () => {} }],
    menuActions,
  },
};

/** Narrow, History and Import join the menu actions in the one menu. */
export const NarrowWithMenuActions: Story = {
  args: { ...WithMenuActions.args, width: 560 },
};

/** Without versions: a primary action in place of Commit. */
export const SaveInstead: Story = {
  args: {
    version: undefined,
    changed: true,
    primaryAction: { label: 'Save', onClick: () => {} },
  },
};

/** In the conversation's sub bar, with the strip under it. */
export const InSubBar: Story = {
  render: () => {
    function SubBarDemo() {
      const commit = useVersionCommit();
      const shared = {
        commit,
        version: null,
        changed: true,
        onCommit: () => commit.setOpen(false),
        'data-testid': 'sub-bar-story',
      };
      return (
        <div style={{ width: 1000, containerType: 'inline-size' }}>
          <ConversationSubBar
            title="New instruction"
            items={[]}
            onSelectItem={() => {}}
            actions={
              <VersionCommitBar
                {...shared}
                draftStatus="saved"
                onShowHistory={() => {}}
                menuActions={menuActions}
              />
            }
          />
          <VersionCommitPanel {...shared} />
        </div>
      );
    }
    return <SubBarDemo />;
  },
};

/**
 * A phone's sub bar (390 px) with a long title: the commit bar keeps its one
 * line, History in the menu, and the title gives way.
 */
function PhoneSubBar() {
  const commit = useVersionCommit();
  const shared = {
    commit,
    version: 4,
    changed: true,
    onCommit: () => commit.setOpen(false),
    'data-testid': 'phone-sub-bar-story',
  };
  return (
    <div style={{ width: 390, containerType: 'inline-size' }}>
      <ConversationSubBar
        title="Early-Stage AI/Tech VC instruction for seed pitch decks"
        items={[]}
        onSelectItem={() => {}}
        actions={
          <VersionCommitBar
            {...shared}
            draftStatus="saving"
            onShowHistory={() => {}}
            menuActions={menuActions}
          />
        }
        data-testid="phone-sub-bar"
      />
      <VersionCommitPanel {...shared} />
    </div>
  );
}

export const InSubBarPhone: Story = {
  name: 'In the sub bar, phone (390 px)',
  render: () => <PhoneSubBar />,
};

export const InSubBarPhoneDark: Story = {
  name: 'In the sub bar, phone (390 px), dark',
  globals: { theme: 'dark' },
  render: () => <PhoneSubBar />,
};
