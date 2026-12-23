import React, { useEffect, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import PartPicker, {
  PartPickerGroup,
  PartPickerGroupKey,
  PartPickerItem,
} from './PartPicker';
import PillButton from '../../common/PillButton/PillButton';
import { ICONS } from '../../../constants/icons';
import { MenuAnchorRect } from '../../common/ActionMenu/menuPlacement';

const PARTS: Record<PartPickerGroupKey, PartPickerItem[]> = {
  mine: [
    {
      id: 'PRT-out',
      name: 'Output format',
      creatorName: 'nkrt',
      visibility: 'yours',
      latestVersion: 2,
      preview:
        'You respond in markdown. Keep the entire response at or under 500 words…',
    },
    {
      id: 'PRT-traits',
      name: 'Traits',
      creatorName: 'nkrt',
      visibility: 'yours',
      latestVersion: 3,
      preview: 'You disambiguate before jumping to answer…',
    },
    {
      id: 'PRT-cit',
      name: 'Citations',
      creatorName: 'nkrt',
      visibility: 'yours',
      latestVersion: 4,
      preview: 'You tie up/cite evidence to whatever you say…',
    },
  ],
  shared: [
    {
      id: 'PRT-risk',
      name: 'Options risk rules',
      creatorName: 'alex',
      visibility: 'shared',
      latestVersion: 3,
      preview: 'Never size a position above 2% of the account…',
    },
  ],
  library: [
    {
      id: 'PRT-concise',
      name: 'Concise markdown answers',
      creatorName: 'maria',
      visibility: 'public',
      latestVersion: 6,
      preview: 'Respond in markdown, under 500 words, short sentences…',
    },
    {
      id: 'PRT-cite',
      name: 'Cite or say you can’t',
      creatorName: 'jlee',
      visibility: 'public',
      latestVersion: 2,
      preview:
        'Every claim ends with a source in brackets, or says it has none…',
    },
    {
      id: 'PRT-ask',
      name: 'Ask before assuming',
      creatorName: 'maria',
      visibility: 'public',
      latestVersion: 1,
      preview: 'Ask one clarifying question when the request has two readings…',
    },
  ],
};

/** The host's search, as the page does it against the server. */
function useFakeSearch(signedIn = true, initialQuery = '') {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => setLoading(false), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const match = (part: PartPickerItem) =>
    `${part.name} ${part.preview ?? ''}`
      .toLowerCase()
      .includes(query.toLowerCase());
  const group = (key: PartPickerGroupKey): PartPickerGroup => {
    const items = PARTS[key].filter(match);
    return { items, loading, empty: !loading && items.length === 0 };
  };
  const groups: Partial<Record<PartPickerGroupKey, PartPickerGroup>> = {
    mine: group('mine'),
    shared: signedIn
      ? group('shared')
      : { items: [], hint: 'Sign in to see shared parts' },
    library: signedIn
      ? group('library')
      : { items: [], hint: 'Sign in to see the Library' },
  };
  return { groups, onSearch: setQuery };
}

function AddPartButton({ signedIn = true }: { signedIn?: boolean }) {
  const [anchor, setAnchor] = useState<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(true);
  const [last, setLast] = useState('');
  const { groups, onSearch } = useFakeSearch(signedIn);
  return (
    <div style={{ padding: 24, minHeight: 520 }}>
      <span ref={setAnchor} style={{ display: 'inline-block' }}>
        <PillButton
          label="Add a part"
          icon={ICONS.PLUS}
          iconSize={12}
          variant="secondary"
          size="sm"
          onClick={() => setOpen(value => !value)}
        />
      </span>
      {open && anchor && (
        <PartPicker
          anchor={anchor}
          groups={groups}
          onSearch={onSearch}
          onPick={(part, group) => {
            setLast(
              `${part.name} from ${group}: ${group === 'library' ? `pinned to v${part.latestVersion}` : 'following latest'}`
            );
            setOpen(false);
          }}
          onBrowse={() => {
            setLast('Browse the whole library');
            setOpen(false);
          }}
          onNew={name => {
            setLast(`New part named “${name}”`);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      )}
      {last && (
        <p style={{ marginTop: 16, color: 'var(--color-text-muted)' }}>
          {last}
        </p>
      )}
    </div>
  );
}

function SlashInEditor() {
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState(
    'Never praise the design of the deck.\n\n/cita'
  );
  const [rect, setRect] = useState<MenuAnchorRect | null>(null);
  const [last, setLast] = useState('');
  const { groups, onSearch } = useFakeSearch(true, 'cita');
  const slash = /(^|\s)\/(\S*)$/.exec(text);
  useEffect(() => {
    const box = editorRef.current?.getBoundingClientRect();
    if (!box) return;
    // Stands in for the caret's rectangle: just under the editor.
    setRect({
      top: box.bottom - 24,
      bottom: box.bottom,
      left: box.left + 14,
      right: box.left + 15,
    });
    editorRef.current?.focus();
  }, []);
  const removeQuery = () =>
    setText(text.slice(0, slash ? slash.index + slash[1].length : text.length));
  return (
    <div style={{ padding: 24, minHeight: 560 }}>
      <textarea
        ref={editorRef}
        value={text}
        onChange={e => setText(e.target.value)}
        rows={5}
        style={{
          width: 520,
          padding: 12,
          border: '1px solid var(--color-border)',
          borderRadius: 10,
          background: 'var(--color-surface)',
          color: 'var(--color-text-primary)',
          font: 'inherit',
          fontSize: 17,
        }}
      />
      {slash && rect && (
        <PartPicker
          anchor={rect}
          groups={groups}
          query={slash[2]}
          onSearch={onSearch}
          onPick={part => {
            removeQuery();
            setLast(`Placed ${part.name}`);
          }}
          onBrowse={() => setLast('Browse the whole library')}
          onNew={name => {
            removeQuery();
            setLast(`New part named “${name}”`);
          }}
          onClose={removeQuery}
        />
      )}
      {last && (
        <p style={{ marginTop: 16, color: 'var(--color-text-muted)' }}>
          {last}
        </p>
      )}
    </div>
  );
}

/** The app's UI face on the page, so menus portaled to the body get it too. */
function UiFont({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const previous = document.body.style.fontFamily;
    document.body.style.fontFamily =
      "Roboto, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    return () => {
      document.body.style.fontFamily = previous;
    };
  }, []);
  return <>{children}</>;
}

const meta: Meta<typeof PartPicker> = {
  title: 'Components/Parts/PartPicker',
  component: PartPicker,
  tags: ['autodocs'],
  decorators: [
    Story => (
      <UiFont>
        <Story />
      </UiFont>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component: `The menu Add a part, or \`/\` in the sheet, opens: the ActionMenu's dropdown chrome at 20rem, a search field, the groups **Mine**, **Shared with me** and **Library**, **Browse the whole library**, and **New part** named after the search text.

- The host searches: \`onSearch\` gets the text 200 ms after the last change; the host passes \`groups\` back, each with \`items\`, \`loading\`, \`empty\` or a \`hint\` that stands in for the items ("Sign in to see shared parts").
- \`onPick(part, group)\`: the group tells the host how to place it; a Library part goes in pinned to its current version, an own or shared one following the latest.
- \`anchor\`: an element (opens under it) or a caret rectangle; it flips above when there is no room below and stays in the window.
- \`query\`: the text after a \`/\` typed in an editor; the editor keeps the caret, and arrows, Enter and Escape typed there drive the menu.

Use the toolbar's Theme switch, or the Dark stories, for the dark theme.`,
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof PartPicker>;

export const AddAPart: Story = {
  render: () => <AddPartButton />,
};

export const SlashSearch: Story = {
  render: () => <SlashInEditor />,
};

export const SignedOut: Story = {
  render: () => <AddPartButton signedIn={false} />,
};

export const Loading: Story = {
  render: () => (
    <div style={{ minHeight: 360 }}>
      <PartPicker
        anchor={{ top: 24, bottom: 40, left: 24, right: 25 }}
        groups={{
          mine: { items: [], loading: true },
          shared: { items: [], loading: true },
          library: { items: [], loading: true },
        }}
        onPick={() => {}}
        onBrowse={() => {}}
        onNew={() => {}}
        onClose={() => {}}
      />
    </div>
  ),
};

export const AddAPartDark: Story = {
  ...AddAPart,
  globals: { theme: 'dark' },
};

export const SlashSearchDark: Story = {
  ...SlashSearch,
  globals: { theme: 'dark' },
};

export const SignedOutDark: Story = {
  ...SignedOut,
  globals: { theme: 'dark' },
};
