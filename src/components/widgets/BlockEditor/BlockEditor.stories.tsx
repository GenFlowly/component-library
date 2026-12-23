import React from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import BlockEditor, {
  type Block,
  type BlockEditorHandle,
  type BlockEditorProps,
  type BoxBlock,
  type PartBlock,
} from './BlockEditor';
import SelectionPill, {
  type SelectionPillSelection,
} from '../../common/SelectionPill/SelectionPill';
import type { TextEditorSelectionRange } from '../TextEditorWidget/TextEditorCore';
// The reading typeface's @font-face lives with the reading styles
import '../../common/TextContainer/TextContainer.module.scss';

const meta: Meta<typeof BlockEditor> = {
  title: 'Components/BlockEditor',
  component: BlockEditor,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof BlockEditor>;

// ---- fixtures ----

interface StoryPart {
  id: string;
  name: string;
  owner: string;
  text: string;
}

const PARTS: StoryPart[] = [
  {
    id: 'PRT-traits',
    name: 'Traits',
    owner: 'you',
    text: 'Be direct and specific. Prefer short sentences. Say when you are unsure.',
  },
  {
    id: 'PRT-citations',
    name: 'Citations',
    owner: 'you',
    text: 'Cite every claim inline with the source title and a link. Never invent a source.',
  },
  {
    id: 'PRT-output',
    name: 'Output format',
    owner: 'maria',
    text: 'Answer in three parts: the short answer, the reasoning, and what to do next.',
  },
  {
    id: 'PRT-review',
    name: 'Review checklist',
    owner: 'Library',
    text: 'Before answering, check the numbers, the dates and the names twice.',
  },
];

const partById = (id: string) => PARTS.find(part => part.id === id);

const partText = (block: BoxBlock) =>
  block.type === 'part' ? (partById(block.partId)?.text ?? '') : block.text;

const part = (id: string, version: number | null = null): PartBlock => ({
  type: 'part',
  partId: id,
  version,
});

const LONG_PROMPT: Block[] = [
  {
    type: 'text',
    text: `# Early-stage AI and tech VC

You are an analyst at an early-stage venture fund. You read decks, founder updates and market notes, and you help the partners decide fast.

Your thought process -
Start from the founder and the problem. Ask what has to be true for this to be a large company, then look for the evidence that it is or is not.

Output format:
A one-line verdict, then the three strongest reasons, then the open questions.`,
  },
  part('PRT-traits'),
  {
    type: 'text',
    text: `What to look for -
Teams that ship weekly, customers who pay before the product is finished, and markets where the incumbents cannot follow.`,
  },
  part('PRT-citations', 3),
];

// ---- story chrome: a simple box and a simple picker ----

function StoryBox({ block }: { block: BoxBlock }) {
  const found = block.type === 'part' ? partById(block.partId) : null;
  return (
    <div
      style={{
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        background: 'var(--color-surface-inset)',
        padding: '0.75rem 1rem',
        fontFamily: 'Roboto, sans-serif',
        fontSize: '0.875rem',
        lineHeight: 1.5,
        color: 'var(--color-text-primary)',
      }}
    >
      <div style={{ fontWeight: 600 }}>
        {found
          ? found.name
          : block.type === 'newpart'
            ? block.name || 'New part'
            : ''}
        <span style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>
          {found ? ` · ${found.owner}` : ''}
          {block.type === 'part'
            ? block.version === null
              ? ' · Follow latest version'
              : ` · Pinned to v${block.version}`
            : ' · draft'}
        </span>
      </div>
      <div style={{ color: 'var(--color-text-muted)', marginTop: '0.25rem' }}>
        {partText(block)}
      </div>
    </div>
  );
}

const renderStoryBox: BlockEditorProps['renderPart'] = block => (
  <StoryBox block={block} />
);

function StoryPicker({
  rect,
  query,
  active,
  onPick,
}: {
  rect: DOMRect | null;
  query: string;
  active: number;
  onPick: (part: StoryPart) => void;
}) {
  const matches = PARTS.filter(p =>
    p.name.toLowerCase().includes(query.toLowerCase())
  );
  return (
    <ul
      role="listbox"
      style={{
        position: 'fixed',
        top: (rect?.bottom ?? 0) + 4,
        left: rect?.left ?? 0,
        margin: 0,
        padding: '0.25rem',
        listStyle: 'none',
        minWidth: '14rem',
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        boxShadow: 'var(--shadow-lg)',
        fontFamily: 'Roboto, sans-serif',
        fontSize: '0.875rem',
        color: 'var(--color-text-primary)',
        zIndex: 40,
      }}
    >
      {matches.map((p, i) => (
        <li
          key={p.id}
          role="option"
          aria-selected={i === active}
          onMouseDown={e => e.preventDefault()}
          onClick={() => onPick(p)}
          style={{
            padding: '0.375rem 0.5rem',
            borderRadius: 'var(--radius-sm)',
            cursor: 'pointer',
            background: i === active ? 'var(--color-overlay-hover)' : undefined,
          }}
        >
          {p.name}
          <span style={{ color: 'var(--color-text-muted)' }}> · {p.owner}</span>
        </li>
      ))}
      {!matches.length && (
        <li
          style={{
            padding: '0.375rem 0.5rem',
            color: 'var(--color-text-muted)',
          }}
        >
          No parts match
        </li>
      )}
    </ul>
  );
}

// ---- the sheet harness ----

type Opening = (handle: BlockEditorHandle) => void;

function Sheet({
  initial,
  placeholder = 'Write the instruction, or type / to add a part',
  withPicker = false,
  withPill = false,
  opening,
}: {
  initial: Block[];
  placeholder?: string;
  withPicker?: boolean;
  withPill?: boolean;
  opening?: Opening;
}) {
  const [blocks, setBlocks] = React.useState(initial);
  const [words, setWords] = React.useState(0);
  const [slash, setSlash] = React.useState<{
    query: string;
    rect: DOMRect | null;
  } | null>(null);
  const [active, setActive] = React.useState(0);
  const [selection, setSelection] =
    React.useState<SelectionPillSelection<TextEditorSelectionRange> | null>(
      null
    );
  const handle = React.useRef<BlockEditorHandle>(null);
  const scopeRef = React.useRef<HTMLDivElement>(null);
  const newParts = React.useRef(0);

  React.useEffect(() => {
    setWords(handle.current?.wordCount() ?? 0);
  }, [blocks]);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      if (handle.current) opening?.(handle.current);
    }, 50);
    return () => clearTimeout(timer);
  }, [opening]);

  const matches = slash
    ? PARTS.filter(p =>
        p.name.toLowerCase().includes(slash.query.toLowerCase())
      )
    : [];

  const pick = (p: StoryPart) => {
    handle.current?.completeSlash(part(p.id));
    setSlash(null);
  };

  return (
    <div
      ref={scopeRef}
      style={{
        position: 'relative',
        maxWidth: '46rem',
        margin: '1rem auto',
        padding: '2rem 2.5rem',
        background: 'var(--color-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg)',
      }}
    >
      <BlockEditor
        ref={handle}
        value={blocks}
        onChange={setBlocks}
        renderPart={renderStoryBox}
        partText={partText}
        placeholder={placeholder}
        onRemoveRequest={index => {
          const block = blocks[index];
          if (block && block.type !== 'text') {
            handle.current?.partApi(index)?.replaceWithText(partText(block));
          }
        }}
        onSlash={
          withPicker
            ? (query, rect) => {
                setSlash({ query, rect });
                setActive(0);
              }
            : undefined
        }
        onSlashCancel={withPicker ? () => setSlash(null) : undefined}
        onSlashKey={
          withPicker
            ? key => {
                if (!matches.length) return false;
                if (key === 'ArrowDown')
                  setActive(i => (i + 1) % matches.length);
                else if (key === 'ArrowUp')
                  setActive(i => (i - 1 + matches.length) % matches.length);
                else pick(matches[Math.min(active, matches.length - 1)]);
                return true;
              }
            : undefined
        }
        onSelectionChange={
          withPill
            ? (range, text, rect) => setSelection({ range, text, rect })
            : undefined
        }
      />
      {withPill && (
        <SelectionPill<TextEditorSelectionRange>
          scopeRef={scopeRef}
          label="Make this a part"
          selection={selection}
          onPick={text =>
            handle.current?.replaceSelectionWithPart({
              type: 'newpart',
              name:
                text.trim().split('\n')[0].slice(0, 60) ||
                `Part ${++newParts.current}`,
              text: text.trim(),
            })
          }
        />
      )}
      {withPicker && slash && (
        <StoryPicker
          rect={slash.rect}
          query={slash.query}
          active={active}
          onPick={pick}
        />
      )}
      <div
        style={{
          marginTop: '1.5rem',
          fontFamily: 'Roboto, sans-serif',
          fontSize: '0.8125rem',
          color: 'var(--color-text-muted)',
        }}
      >
        {words} words · {blocks.length} blocks
      </div>
    </div>
  );
}

// ---- stories ----

export const Empty: Story = {
  render: () => <Sheet initial={[]} />,
};

const typeInto =
  (text: string): Opening =>
  handle => {
    const view = handle.view();
    if (!view) return;
    view.focus();
    const end = view.state.doc.length;
    view.dispatch({
      changes: { from: end, insert: text },
      selection: { anchor: end + text.length },
      userEvent: 'input.type',
    });
  };

const TYPING_OPENING = typeInto(
  'You are a careful research assistant.\n\nYour thought process -\nRead the question twice'
);

export const Typing: Story = {
  render: () => <Sheet initial={[]} opening={TYPING_OPENING} />,
};

export const LongPromptWithHeadings: Story = {
  render: () => <Sheet initial={LONG_PROMPT} />,
};

const SLASH_OPENING: Opening = handle => {
  typeInto('\n')(handle);
  typeInto('/')(handle);
  typeInto('ci')(handle);
};

export const SlashQueryOpen: Story = {
  render: () => (
    <Sheet
      initial={LONG_PROMPT.slice(0, 1)}
      withPicker
      opening={SLASH_OPENING}
    />
  ),
};

const INSERT_OPENING: Opening = handle => {
  handle.insertPartAt('end', part('PRT-output'));
};

export const PartBoxInserted: Story = {
  render: () => (
    <Sheet
      initial={LONG_PROMPT.slice(0, 1)}
      withPicker
      opening={INSERT_OPENING}
    />
  ),
};

const SELECT_OPENING: Opening = handle => {
  const view = handle.view();
  if (!view) return;
  const doc = view.state.doc.toString();
  const from = doc.indexOf('Start from the founder');
  const to = doc.indexOf('Output format:') - 1;
  view.focus();
  view.dispatch({ selection: { anchor: from, head: to } });
};

export const SelectionWithPill: Story = {
  render: () => (
    <Sheet initial={LONG_PROMPT} withPill opening={SELECT_OPENING} />
  ),
};

const PARAGRAPH =
  'The fund backs founders who understand a problem better than anyone else and can show that customers already feel it. ' +
  'Every memo should say what the company does, why now, what has to be true, and what would change our mind. ';

/** About 20,000 words with four boxes, for the typing-lag check. */
function largeDocument(): Block[] {
  const blocks: Block[] = [];
  for (let section = 0; section < 4; section++) {
    const paragraphs: string[] = [];
    for (let i = 0; i < 25; i++) {
      paragraphs.push(`Section ${section + 1}.${i + 1}:`);
      paragraphs.push(PARAGRAPH.repeat(5).trim());
    }
    blocks.push({ type: 'text', text: paragraphs.join('\n') });
    blocks.push(part(PARTS[section].id));
  }
  blocks.push({ type: 'text', text: 'The end.' });
  return blocks;
}

const LARGE = largeDocument();

export const TwentyThousandWords: Story = {
  render: () => <Sheet initial={LARGE} withPicker withPill />,
};
