import React, { useEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import PartBox, { PartBoxMode, PartBoxPart } from './PartBox';

const CITATIONS: PartBoxPart = {
  id: 'PRT-citations',
  name: 'Citations',
  creatorName: 'nkrt',
  visibility: 'yours',
  latestVersion: 4,
};

const CONCISE: PartBoxPart = {
  id: 'PRT-concise',
  name: 'Concise markdown answers',
  creatorName: 'maria',
  visibility: 'public',
  latestVersion: 6,
};

const RISK: PartBoxPart = {
  id: 'PRT-risk',
  name: 'Options risk rules',
  creatorName: 'alex',
  visibility: 'shared',
  latestVersion: 3,
};

const CITATIONS_TEXT = `Citations -
1. You tie up/cite evidence to whatever you say either from knowledge base, web or other tool calls or from your own training.
2. Citation should be at the end of sentence in "[]".
3. When you cannot tie concrete evidence to your claim, you explicitly call out.
4. Conversations in knowledge base can contain incorrect data, do not use them as citation.`;

const CONCISE_TEXT = `Respond in markdown, under 500 words, in short sentences.
Lead with the answer; put the reasoning after it.`;

const RISK_TEXT = `Never size a position above 2% of the account.
Every trade names its stop before it is placed.`;

function Hosted({
  part,
  text,
  initial = { version: null },
  pinnedNote,
  highlight,
  editable,
  readOnly,
}: {
  part: PartBoxPart;
  text: string;
  initial?: PartBoxMode;
  pinnedNote?: boolean;
  highlight?: boolean;
  editable?: boolean;
  readOnly?: boolean;
}) {
  const [mode, setMode] = useState<PartBoxMode>(initial);
  const [removed, setRemoved] = useState(false);
  if (removed) return <p style={{ whiteSpace: 'pre-wrap' }}>{text}</p>;
  return (
    <PartBox
      part={part}
      mode={mode}
      savedText={text}
      onModeChange={setMode}
      onOpenPart={() => {}}
      onRemove={() => setRemoved(true)}
      onUpdateToLatest={() => setMode({ version: null })}
      pinnedNote={pinnedNote}
      highlight={highlight}
      editable={editable}
      readOnly={readOnly}
    />
  );
}

function Naming() {
  const [name, setName] = useState('Thought process');
  const [done, setDone] = useState(false);
  return (
    <PartBox
      part={{ ...CITATIONS, id: 'PRT-thought', name, latestVersion: 1 }}
      savedText={`Your thought process -
1. You look at customer anecdotes and past successful startups to make arguments.
2. Your arguments are backed up by real data.`}
      onModeChange={() => {}}
      onOpenPart={() => {}}
      onRemove={() => {}}
      highlight
      naming={
        done
          ? undefined
          : { value: name, onChange: setName, onDone: () => setDone(true) }
      }
    />
  );
}

function NewPart({ highlight = true }: { highlight?: boolean }) {
  const [draft, setDraft] = useState({ name: 'cita', text: '' });
  const [created, setCreated] = useState(false);
  if (created)
    return (
      <PartBox
        part={{ ...CITATIONS, name: draft.name, latestVersion: 1 }}
        savedText={draft.text}
        onModeChange={() => {}}
        onOpenPart={() => {}}
        onRemove={() => {}}
      />
    );
  return (
    <PartBox
      newPart={{
        ...draft,
        onChange: setDraft,
        onCreate: () => setCreated(true),
      }}
      onRemove={() => setDraft({ name: '', text: '' })}
      highlight={highlight}
    />
  );
}

function Sheet({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        maxWidth: 820,
        padding: 28,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 18,
      }}
    >
      {children}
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

const meta: Meta<typeof PartBox> = {
  title: 'Components/Parts/PartBox',
  component: PartBox,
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
        component: `A part placed in an instruction. The header is the agent editor's instruction picker (the "Part" label, the name, whose it is), then the step settings' **Follow latest version / Pin to version** radios with the pinned number field, then ⋯ with Update to latest, Open the part and Remove the part. The part's saved text shows read-only in the reading face: a real part's text changes on its own page, which the name links to.

- \`naming\`: a part just made from a selection; its name is a focused field.
- \`newPart\`: a part not created yet; name and text are fields, and leaving the box with both creates it (\`onCreate\`).
- \`pinnedNote\`: "Pinned to v4 · Update to latest", for a Library part placed pinned; the only note a box carries.
- \`unavailable\`: \`true\` when the part is no longer shared with the reader ("by maria · not shared with you"), \`'deleted'\` when it no longer exists ("no longer available"); either way the frozen text stays, the radios are off and ⋯ offers only Remove the part.
- \`highlight\`: the brief ring after insertion.

Use the toolbar's Theme switch, or the Dark stories, for the dark theme.`,
      },
    },
  },
};

export default meta;

type Story = StoryObj<typeof PartBox>;

export const Following: Story = {
  render: () => (
    <Sheet>
      <Hosted part={CITATIONS} text={CITATIONS_TEXT} />
    </Sheet>
  ),
};

export const Pinned: Story = {
  render: () => (
    <Sheet>
      <Hosted part={CITATIONS} text={CITATIONS_TEXT} initial={{ version: 3 }} />
    </Sheet>
  ),
};

export const LibraryPartPlacedPinned: Story = {
  render: () => (
    <Sheet>
      <Hosted
        part={CONCISE}
        text={CONCISE_TEXT}
        initial={{ version: 6 }}
        pinnedNote
      />
    </Sheet>
  ),
};

export const JustPlaced: Story = {
  render: () => (
    <Sheet>
      <Hosted part={CITATIONS} text={CITATIONS_TEXT} highlight />
    </Sheet>
  ),
};

export const PartJustMade: Story = {
  render: () => (
    <Sheet>
      <Naming />
    </Sheet>
  ),
};

export const NewPartNotCreatedYet: Story = {
  render: () => (
    <Sheet>
      <NewPart />
    </Sheet>
  ),
};

export const NotSharedWithYou: Story = {
  render: () => (
    <Sheet>
      <Hosted
        part={{ ...RISK, unavailable: true, latestVersion: null }}
        text={RISK_TEXT}
        initial={{ version: 2 }}
      />
    </Sheet>
  ),
};

export const Deleted: Story = {
  render: () => (
    <Sheet>
      <Hosted
        part={{ ...CONCISE, unavailable: 'deleted', latestVersion: null }}
        text={CONCISE_TEXT}
        initial={{ version: 4 }}
      />
    </Sheet>
  ),
};

export const DeletedDark: Story = {
  ...Deleted,
  globals: { theme: 'dark' },
};

export const ReadOnly: Story = {
  render: () => (
    <Sheet>
      <Hosted part={RISK} text={RISK_TEXT} readOnly />
    </Sheet>
  ),
};

export const Narrow: Story = {
  render: () => (
    <div style={{ maxWidth: 360 }}>
      <Hosted
        part={CONCISE}
        text={CONCISE_TEXT}
        initial={{ version: 6 }}
        pinnedNote
      />
    </div>
  ),
};

/** A box as wide as it is on the sheet: 820px less the sheet's padding. */
const SheetWidth = () => (
  <div
    style={{ width: 750, display: 'flex', flexDirection: 'column', gap: 16 }}
  >
    <Hosted
      part={CONCISE}
      text={CONCISE_TEXT}
      initial={{ version: 6 }}
      pinnedNote
    />
    <Hosted part={CITATIONS} text={CITATIONS_TEXT} />
    <Hosted part={RISK} text={RISK_TEXT} initial={{ version: 2 }} />
  </div>
);

export const AtSheetWidth: Story = { render: () => <SheetWidth /> };

export const AtSheetWidthDark: Story = {
  globals: { theme: 'dark' },
  render: () => <SheetWidth />,
};

/** A phone's sheet (390 px): a name and owner too long for one line wrap. */
const PhoneWidth = () => (
  <div
    style={{ width: 390, display: 'flex', flexDirection: 'column', gap: 16 }}
  >
    <Hosted
      part={{
        ...RISK,
        name: 'Old rules for sizing options positions',
        unavailable: 'deleted',
        latestVersion: null,
      }}
      text={RISK_TEXT}
      initial={{ version: 2 }}
    />
    <Hosted
      part={CONCISE}
      text={CONCISE_TEXT}
      initial={{ version: 6 }}
      pinnedNote
    />
    <Hosted part={CITATIONS} text={CITATIONS_TEXT} />
  </div>
);

export const AtPhoneWidth: Story = { render: () => <PhoneWidth /> };

export const AtPhoneWidthDark: Story = {
  globals: { theme: 'dark' },
  render: () => <PhoneWidth />,
};

const Gallery = () => (
  <Sheet>
    <Hosted part={CITATIONS} text={CITATIONS_TEXT} />
    <Hosted
      part={CONCISE}
      text={CONCISE_TEXT}
      initial={{ version: 6 }}
      pinnedNote
    />
    <Naming />
    <NewPart highlight={false} />
    <Hosted
      part={{ ...RISK, unavailable: true, latestVersion: null }}
      text={RISK_TEXT}
      initial={{ version: 2 }}
    />
    <Hosted
      part={{ ...CONCISE, unavailable: 'deleted', latestVersion: null }}
      text={CONCISE_TEXT}
      initial={{ version: 4 }}
    />
  </Sheet>
);

export const AllStates: Story = { render: () => <Gallery /> };

export const AllStatesDark: Story = {
  globals: { theme: 'dark' },
  render: () => <Gallery />,
};

export const NarrowDark: Story = {
  ...Narrow,
  globals: { theme: 'dark' },
};
