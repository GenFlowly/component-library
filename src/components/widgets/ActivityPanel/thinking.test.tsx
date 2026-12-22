import fs from 'fs';
import path from 'path';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ActivityEvent } from './activity.models';
import { reduceActivity } from './activity.reduce';
import {
  closePartialJson,
  laneOfTool,
  promptParts,
  responseFields,
  thinkingRun,
} from './thinking';
import ActivityPanel from './ActivityPanel';
import { laneLabel } from './ActivityTimeline';
import { toolLabel } from './activity.format';
import i18n from 'i18next';
import StepFields from './StepFields';
import claim from './fixtures/thinking/claim_comparison.json';
import delegate from './fixtures/thinking/ask_delegate.json';
import cited from './fixtures/thinking/ask_cited.json';
import research from './fixtures/thinking/ask_research.json';
import loop from './fixtures/thinking/loop_agent.json';

const events = (f: { events: unknown[] }) => f.events as ActivityEvent[];
const run = (f: { events: unknown[] }, live = false) =>
  thinkingRun(events(f), reduceActivity(events(f), { isLive: live }), {
    isLive: live,
  });

const openPanel = (f: { events: unknown[] }) => {
  render(<ActivityPanel events={events(f)} isLive={false} defaultOpen />);
  return screen.getAllByTestId('thinking-step');
};
const toggle = (row: HTMLElement) =>
  fireEvent.click(within(row).getByTestId('thinking-step-toggle'));

describe('thinkingRun', () => {
  test('one row per step the agent ran: per item, never a flow step', () => {
    const { rows } = run(claim);
    expect(rows.map(r => [r.name, r.itemLabel ?? null])).toEqual([
      ['Response + claims', 'OpenAI · gpt-5.4-nano'],
      ['Response + claims', 'xAI · grok-4.3'],
      ['Extract claims', null],
      ['Align', null],
      ['Report', null],
      ['Reviewer', null],
      ['Revise', null],
    ]);
  });

  test('a tool loop is one row, its calls in the round that asked for them', () => {
    const align = run(claim).rows.find(r => r.name === 'Align')!;
    expect(align.rounds.map(r => r.outcome)).toEqual(['tool_calls', 'output']);
    expect(align.rounds[0].calls.map(c => [c.view.name, c.lane])).toEqual([
      ['similarity', 'similarity'],
    ]);
    expect(align.rounds[1].calls).toEqual([]);
  });

  test('a Route step folds into the step before it', () => {
    const reviewer = run(claim).rows.find(r => r.name === 'Reviewer')!;
    expect(reviewer.route).toEqual({ value: 'unsafe', to: 'Revise' });
  });

  test("each step knows who read what it wrote, from their prompts' sources", () => {
    const rows = run(claim).rows;
    const by = (name: string) => rows.find(r => r.name === name)!;
    expect(by('Extract claims').readers.map(r => r.name)).toEqual(['Align']);
    expect(by('Report').readers.map(r => r.name)).toEqual([
      'Reviewer',
      'Revise',
    ]);
    expect(by('Revise').readers).toEqual([]);
    expect(by('Extract claims').rounds[0].prompt?.inputs).toEqual([
      { key: 'original_query', from: 'question' },
      {
        key: 'responses_blind',
        from: 'step',
        node: 'NODE23237AB5904',
        name: 'Response + claims',
      },
    ]);
  });

  test('the status bar: steps that ran at once are one segment, the legend in order', () => {
    const { timeline } = run(claim);
    expect(timeline!.segments.map(s => s.lane)).toEqual([
      'reasoning',
      'reasoning',
      'reasoning',
      'similarity',
      'reasoning',
      'reasoning',
      'reasoning',
      'reasoning',
    ]);
    const [vendors] = timeline!.segments;
    expect([vendors.startMs, vendors.endMs]).toEqual([2304, 15640]);
    expect(timeline!.legend.map(l => l.lane)).toEqual([
      'reasoning',
      'similarity',
    ]);
    const total = timeline!.legend.reduce((sum, l) => sum + l.ms, 0);
    expect(total).toBeLessThanOrEqual(timeline!.totalMs);
  });

  test('the delegate run reads memory, then reasoning between each tool', () => {
    const { timeline } = run(delegate);
    expect(timeline!.segments.map(s => s.lane)).toEqual([
      'memory',
      'reasoning',
      'todos',
      'reasoning',
      'subagent',
      'reasoning',
      'files',
      'reasoning',
      'documents',
      'reasoning',
      'todos',
      'reasoning',
    ]);
    expect(timeline!.legend.map(l => l.lane)).toEqual([
      'memory',
      'reasoning',
      'todos',
      'subagent',
      'files',
      'documents',
    ]);
  });

  test('a tool without a lane is "other"; every known tool has one', () => {
    expect(laneOfTool('my_crm_lookup')).toBe('other');
    expect(laneOfTool('web_search')).toBe('search');
    expect(laneOfTool('spawn_agent')).toBe('subagent');
    expect(laneOfTool('generate_pdf')).toBe('documents');
    expect(laneOfTool('read_conversation_turn')).toBe('turns');
  });

  test('reading an earlier turn has its own lane, colour and name', () => {
    const themes = fs.readFileSync(
      path.join(__dirname, '../../../styles/themes.scss'),
      'utf8'
    );
    expect(themes.match(/--color-accent-gold: #[0-9a-f]{6};/g)).toHaveLength(2);
    expect(
      fs.readFileSync(path.join(__dirname, 'Thinking.module.scss'), 'utf8')
    ).toMatch(/\.lane-turns \{\s+--lane: #\{\$color-accent-gold\};/);
    expect(toolLabel(i18n.t, 'read_conversation_turn')).toBe(
      'the earlier-turn reader'
    );
    expect(laneLabel(i18n.t, 'turns')).toBe('Earlier turns');
  });

  test('a live run lists the planned steps still to come', () => {
    const planned = [
      {
        v: 2,
        at: 0,
        type: 'turn.start',
        steps: [
          { node: 'A', name: 'Research', kind: 'llm' },
          { node: 'B', name: 'Outline', kind: 'llm' },
        ],
      },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Research',
      },
    ] as ActivityEvent[];
    const view = reduceActivity(planned, { isLive: true });
    expect(
      thinkingRun(planned, view, { isLive: true }).pending.map(p => p.name)
    ).toEqual(['Outline']);
    expect(thinkingRun(planned, view, { isLive: false }).pending).toEqual([]);
  });
});

describe('the thinking panel on real runs', () => {
  test('collapsed: each step with its summary, the route in the summary', () => {
    const rows = openPanel(claim);
    expect(rows.map(r => r.querySelector('button')!.textContent)).toEqual([
      expect.stringMatching(/^Response \+ claims · OpenAI · gpt-5\.4-nano/),
      expect.stringMatching(/^Response \+ claims · xAI · grok-4\.3/),
      expect.stringMatching(/^Extract claims · 7 atomic claims/),
      expect.stringMatching(/^Align · 2 of 12 rounds · similarity/),
      expect.stringMatching(/^Report · wrote the response/),
      expect.stringMatching(/^Reviewer · verdict = unsafe → Revise/),
      expect.stringMatching(/^Revise · wrote the response/),
    ]);
    expect(screen.getByTestId('activity-tab-story')).toHaveTextContent('7');
  });

  test('open: the prompt with its sources, the response under its fields', () => {
    const rows = openPanel(claim);
    toggle(rows[2]);
    const prompt = within(rows[2]).getByTestId('step-prompt');
    expect(prompt).toHaveTextContent('your question');
    expect(prompt).toHaveTextContent('from Response + claims');
    const response = within(rows[2]).getByTestId('step-response');
    expect(response).toHaveTextContent('→ to Align');
    expect(response).toHaveTextContent('Atomic claims');
    expect(response).not.toHaveTextContent('{"');
    expect(response).not.toHaveTextContent('cb106830910');
    expect(response).toHaveTextContent('Show 4 more');
  });

  test('a choice field shows its choices with the picked one marked', () => {
    const rows = openPanel(claim);
    toggle(rows[5]);
    const picked = within(rows[5])
      .getAllByText(/^(approved|fixable|unsafe)$/)
      .filter(el => el.getAttribute('aria-current') === 'true');
    expect(picked.map(el => el.textContent)).toEqual(['unsafe']);
  });

  test('a loop step shows its rounds, the call inside, then the response', () => {
    const rows = openPanel(claim);
    toggle(rows[3]);
    const rounds = within(rows[3]).getAllByTestId('activity-round');
    expect(rounds[0]).toHaveTextContent('Round 1 of 12');
    expect(rounds[0]).toHaveTextContent('asked for similarity');
    expect(rounds[1]).toHaveTextContent('Round 2 of 12');
    const card = within(rows[3]).getByTestId('tool-card');
    expect(card).toHaveAttribute('data-tool', 'similarity');
    expect(card).toHaveTextContent('7 texts');
    expect(card).not.toHaveTextContent('cb106830910');
    expect(within(rows[3]).getByTestId('step-response')).toHaveTextContent(
      'Agreement matrix'
    );
  });

  test('to-dos, a subagent with its own prompt and response, files and a document', () => {
    const rows = openPanel(delegate);
    toggle(rows[1]);
    const cards = within(rows[1]).getAllByTestId('tool-card');
    expect(cards.map(c => c.getAttribute('data-tool'))).toEqual([
      'write_todos',
      'spawn_agent',
      'fs_write',
      'generate_pdf',
      'write_todos',
    ]);
    expect(cards[0]).toHaveTextContent('0 of 4 done');
    const subagent = within(cards[1]).getByTestId('tool-card-subagent');
    expect(subagent).toHaveTextContent('Its prompt');
    expect(subagent).toHaveTextContent('Write EXACTLY two sentences');
    expect(subagent).toHaveTextContent('Its response');
    expect(subagent).toHaveTextContent(
      'Because more blue light gets scattered in all directions toward your eyes, the sky mostly appears blue.'
    );
    expect(subagent).not.toHaveTextContent(
      "Report from the 'general' subagent"
    );
    expect(cards[2]).toHaveTextContent('summary.md');
    expect(cards[3]).toHaveTextContent('why-the-sky-is-blue.pdf');
    expect(cards[3]).toHaveTextContent('Attached to this reply');
    expect(cards[4]).toHaveTextContent('3 of 4 done');
    expect(screen.getByTestId('thinking-answered')).toHaveTextContent(
      'Answered · 1 attachment'
    );
  });

  test('searches: the query, its sources, a skipped one says why', () => {
    const rows = openPanel(research);
    toggle(rows[1]);
    const searches = within(rows[1])
      .getAllByTestId('tool-card')
      .filter(c => c.getAttribute('data-tool') === 'web_search');
    expect(searches).toHaveLength(4);
    expect(searches[0]).toHaveTextContent('JWST TRAPPIST-1e detection');
    expect(searches[3]).toHaveAttribute('data-status', 'skipped');
    expect(searches[3]).toHaveTextContent('Skipped');
    const files = within(rows[1])
      .getAllByTestId('tool-card')
      .filter(c => c.getAttribute('data-tool') === 'fs_write');
    expect(files[0]).toHaveTextContent('notes.md');
  });

  test('a cited answer: the chip, the cited source in its search, the evidence counts', () => {
    render(<ActivityPanel events={events(cited)} isLive={false} defaultOpen />);
    const answered = screen.getByTestId('thinking-answered');
    expect(answered).toHaveTextContent('cites 1 of 5 sources');
    const rows = screen.getAllByTestId('thinking-step');
    toggle(rows[1]);
    const sources = within(rows[1]).getAllByTestId('activity-source');
    expect(
      sources.filter(s => s.getAttribute('data-cited') === 'true')
    ).toHaveLength(1);
    expect(within(rows[1]).getByText('cited [3]')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('activity-tab-evidence'));
    expect(screen.getByRole('radio', { name: /All · 5/ })).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Cited · 1/ })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: /Not cited · 4/ })
    ).toBeInTheDocument();
    const heads = screen.getAllByTestId('activity-evidence-group-head');
    expect(heads.map(h => h.textContent)).toEqual([
      'Step 1Agent5 found · 1 cited · 2.6s',
    ]);
  });

  test('a loop agent: five steps, its verdict choice marked', () => {
    const rows = openPanel(loop);
    expect(rows.map(r => r.querySelector('button')!.textContent)).toEqual([
      expect.stringMatching(/^Research · saved as facts/),
      expect.stringMatching(/^Outline · saved as outline/),
      expect.stringMatching(/^Writer/),
      expect.stringMatching(/^Critique · pass 1 of 3 · verdict = approved/),
      expect.stringMatching(/^Final check · Ready/),
    ]);
  });

  test('Show all opens the reader with the whole text, find counts every match', async () => {
    const whole = `${'The full prompt. '.repeat(600)}needle needle`;
    const loadStepTexts = jest.fn(async () => ({
      'NODAE48C22970A6:1': {
        prompt: whole,
        system: 'You split answers into claims.',
      },
    }));
    render(
      <ActivityPanel
        events={events(claim)}
        isLive={false}
        defaultOpen
        loadStepTexts={loadStepTexts}
      />
    );
    const row = screen.getAllByTestId('thinking-step')[2];
    toggle(row);
    expect(loadStepTexts).toHaveBeenCalledTimes(1);
    await screen.findByText("The step's instructions");
    fireEvent.click(within(row).getAllByText('Show all')[0]);
    const reader = screen.getByTestId('step-reader');
    expect(reader).toHaveTextContent('Extract claims · Prompt');
    expect(reader.textContent).toContain(whole.slice(-40));
    fireEvent.change(within(reader).getByRole('searchbox'), {
      target: { value: 'needle' },
    });
    expect(within(reader).getByTestId('step-reader-hits')).toHaveTextContent(
      '1 of 2'
    );
    fireEvent.click(within(reader).getByText(/Extract claims ›/));
    expect(screen.getByTestId('step-reader')).toHaveTextContent(
      'Extract claims · Response'
    );
    toggle(screen.getAllByTestId('thinking-step')[3]);
    expect(loadStepTexts).toHaveBeenCalledTimes(1);
  });
});

describe('a response that is still streaming', () => {
  test('JSON cut anywhere closes into what was written so far', () => {
    expect(closePartialJson('{"verdict":"fixable","issues":"1) The q')).toEqual(
      {
        verdict: 'fixable',
        issues: '1) The q',
      }
    );
    expect(closePartialJson('{"verdict":"fix')).toEqual({ verdict: 'fix' });
    expect(closePartialJson('{"verdict":"fixable","iss')).toEqual({
      verdict: 'fixable',
    });
    expect(closePartialJson('{"verdict":"fixable","issues":')).toEqual({
      verdict: 'fixable',
    });
    expect(closePartialJson('{"claims":[{"text":"Booth shot')).toEqual({
      claims: [{ text: 'Booth shot' }],
    });
    expect(closePartialJson('{"n": 1.')).toEqual({});
    expect(closePartialJson('{"a":"x\\')).toEqual({ a: 'x' });
    expect(closePartialJson('{')).toEqual({});
  });

  test('only a finished or stopped response, or one asked for as partial, parses a cut', () => {
    const fields = [{ key: 'verdict', type: 'choice' as const }];
    expect(responseFields('{"verdict":"unsa', fields)).toBeNull();
    expect(responseFields('{"verdict":"unsa', fields, true)).toEqual({
      verdict: 'unsa',
    });
    expect(responseFields('{"other":1', fields, true)).toBeNull();
    expect(responseFields('Plain prose', fields, true)).toBeNull();
  });

  test('a running step with fields streams them under their names, never as JSON', () => {
    const live = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'R:1',
        kind: 'llm',
        node: 'R',
        name: 'Reviewer',
        fields: [
          {
            key: 'verdict',
            label: 'Verdict',
            type: 'choice',
            choices: ['approved', 'fixable', 'unsafe'],
          },
          { key: 'issues', label: 'Issues', type: 'text' },
        ],
      },
      {
        v: 2,
        at: 900,
        type: 'step.text',
        id: 'R:1',
        text: '{"verdict":"fixable","issues":"1) The question asks',
        chars: 52,
      },
    ] as ActivityEvent[];
    render(<ActivityPanel events={live} isLive defaultOpen />);
    const response = screen.getByTestId('step-response');
    expect(response).toHaveTextContent('Issues');
    expect(response).toHaveTextContent('1) The question asks');
    expect(response).not.toHaveTextContent('{"');
    expect(
      within(response)
        .getAllByText(/^(approved|fixable|unsafe)$/)
        .filter(el => el.getAttribute('aria-current') === 'true')
        .map(el => el.textContent)
    ).toEqual(['fixable']);
  });

  test("an item's JSON label from an older run reads as the item's first text", () => {
    const events = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'C:1',
        kind: 'llm',
        node: 'C',
        name: 'Check evidence',
        forEach: 'F',
        branch: 1,
        label:
          '{"reference": "Booth acted as part of a Confederate conspiracy.", "instead": "A…',
      },
    ] as ActivityEvent[];
    const { rows } = thinkingRun(
      events,
      reduceActivity(events, { isLive: true }),
      { isLive: true }
    );
    expect(rows[0].itemLabel).toBe(
      'Booth acted as part of a Confederate conspiracy.'
    );
  });
});

describe('a response the log keeps only the start of', () => {
  const reviewer = (excerpt: string) =>
    [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'R:1',
        kind: 'llm',
        node: 'R',
        name: 'Reviewer',
        fields: [
          {
            key: 'verdict',
            label: 'Verdict',
            type: 'choice',
            choices: ['approved', 'fixable', 'unsafe'],
          },
          { key: 'issues', label: 'Issues', type: 'text' },
        ],
      },
      {
        v: 2,
        at: 900,
        type: 'step.end',
        id: 'R:1',
        kind: 'llm',
        node: 'R',
        name: 'Reviewer',
        outcome: 'output',
        duration_ms: 890,
        developer: { response_excerpt: excerpt },
      },
      { v: 2, at: 950, type: 'turn.end' },
    ] as ActivityEvent[];

  test('still shows its verdict and fields, with Show all for the rest', () => {
    render(
      <ActivityPanel
        events={reviewer(
          '{"verdict": "fixable", "issues": "1) The question asks'
        )}
        isLive={false}
        defaultOpen
      />
    );
    const row = screen.getByTestId('thinking-step');
    expect(row.querySelector('button')).toHaveTextContent(
      'Reviewer · verdict = fixable'
    );
    fireEvent.click(within(row).getByTestId('thinking-step-toggle'));
    const response = within(row).getByTestId('step-response');
    expect(response).toHaveTextContent('1) The question asks');
    expect(response).not.toHaveTextContent('{"');
    expect(within(response).getByText('Show all')).toBeInTheDocument();
  });

  test('a verdict cut mid-word is not a verdict', () => {
    render(
      <ActivityPanel
        events={reviewer('{"verdict": "fixa')}
        isLive={false}
        defaultOpen
      />
    );
    expect(
      screen.getByTestId('thinking-step').querySelector('button')
    ).not.toHaveTextContent('verdict =');
  });
});

describe("a prompt that carries earlier steps' data", () => {
  const inputs = [
    { key: 'original_query', from: 'question' as const },
    {
      key: 'answers',
      from: 'step' as const,
      node: 'A',
      name: 'Response + claims',
    },
    { key: 'claims', from: 'step' as const, node: 'B', name: 'Extract claims' },
  ];

  test('folds each JSON block into the step it came from, in order', () => {
    const text = [
      'Question: Who killed Lincoln?',
      '',
      'Answers, shuffled:',
      '[{"label": "Answer A", "result": {"answer": "Booth did."}}]',
      '',
      'Claims:',
      '[{"id": "c1", "text": "Booth shot Lincoln."}, {"id": "c2", "text": "In 1865."}]',
      '',
      'Align every claim with each answer.',
    ].join('\n');
    expect(promptParts(text, inputs)).toEqual([
      { kind: 'text', text: 'Question: Who killed Lincoln?' },
      { kind: 'data', name: 'Response + claims' },
      { kind: 'data', name: 'Extract claims' },
      { kind: 'text', text: 'Align every claim with each answer.' },
    ]);
  });

  test('a block cut at the end of an excerpt still folds; unmatched blocks name no step', () => {
    expect(
      promptParts(
        'Answers:\n[{"label": "Answer A", "result": {"answer": "Boo',
        inputs
      )
    ).toEqual([{ kind: 'data', name: undefined }]);
    expect(promptParts('Plain question only.', inputs)).toEqual([
      { kind: 'text', text: 'Plain question only.' },
    ]);
  });

  test('the open step shows the prose and a line naming the step, never the JSON', () => {
    const events = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'X:1',
        kind: 'llm',
        node: 'X',
        name: 'Extract claims',
      },
      {
        v: 2,
        at: 20,
        type: 'step.prompt',
        id: 'X:1',
        prompt:
          'Question: Who killed Lincoln?\n\nAnswers:\n[{"label": "Answer A", "result": {"answer": "Booth did it for the South."}}]',
        chars: 120,
        inputs: [inputs[0], inputs[1]],
        history: 0,
      },
      {
        v: 2,
        at: 900,
        type: 'step.end',
        id: 'X:1',
        kind: 'llm',
        node: 'X',
        name: 'Extract claims',
        outcome: 'output',
        duration_ms: 890,
      },
      { v: 2, at: 950, type: 'turn.end' },
    ] as ActivityEvent[];
    render(<ActivityPanel events={events} isLive={false} defaultOpen />);
    const row = screen.getByTestId('thinking-step');
    fireEvent.click(within(row).getByTestId('thinking-step-toggle'));
    const prompt = within(row).getByTestId('step-prompt');
    expect(prompt).toHaveTextContent('Question: Who killed Lincoln?');
    expect(prompt).toHaveTextContent('what Response + claims wrote');
    expect(prompt).not.toHaveTextContent('{"label"');
    expect(within(prompt).getByText('Show all')).toBeInTheDocument();
  });
});

describe('a list item', () => {
  test('reads as its first real text, a short label and the rest as facts', () => {
    const value = {
      claims: [
        {
          claim: 'Booth killed Lincoln.',
          confidence: 'high',
          source: 'general knowledge (widely documented record)',
        },
        { answer: 'Answer A', claim: 'Booth acted for the Confederacy.' },
      ],
    };
    render(
      <StepFields
        value={value}
        fields={[
          {
            key: 'claims',
            type: 'list',
            fields: [
              { key: 'answer', type: 'text' },
              { key: 'claim', type: 'text' },
              { key: 'confidence', type: 'choice', choices: ['high', 'low'] },
              { key: 'source', label: 'Source', type: 'text' },
            ],
          },
        ]}
      />
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0].firstChild?.textContent).toBe('Booth killed Lincoln.');
    expect(items[0]).toHaveTextContent('Source: general knowledge');
    expect(items[1].firstChild?.textContent).toBe(
      'Booth acted for the Confederacy.'
    );
    expect(items[1]).toHaveTextContent('Answer: Answer A');
  });
});

describe('ids a run stamps on items', () => {
  test('never show: id lists drop, asides go, a repeat of the item text goes', () => {
    render(
      <StepFields
        value={{
          matrix: [
            {
              fact: 'Lincoln was assassinated by John Wilkes Booth.',
              reference: 'Lincoln was assassinated by John Wilkes Booth.',
              labels:
                'Answer A: agree (c7934a77b6f); Answer B: agree (c6f39e43e77)',
              agree: ['c7934a77b6f', 'c91d49f12bd'],
            },
          ],
        }}
        fields={[
          {
            key: 'matrix',
            type: 'list',
            fields: [
              { key: 'fact', type: 'text' },
              { key: 'reference', type: 'text' },
              { key: 'labels', type: 'text' },
              { key: 'agree', label: 'Agreeing claims', type: 'list' },
            ],
          },
        ]}
      />
    );
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent(
      'Lincoln was assassinated by John Wilkes Booth.Labels: Answer A: agree; Answer B: agree'
    );
    expect(item.textContent).not.toMatch(/c[0-9a-f]{10}/);
    expect(item).not.toHaveTextContent('Agreeing claims');
    expect(item).not.toHaveTextContent('Reference');
  });
});

describe('a step stopped while it wrote the reply', () => {
  test('keeps its Response, pointing at what it wrote below', () => {
    const events = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 10,
        type: 'step.start',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
      },
      { v: 2, at: 900, type: 'step.writing', id: 'A:1' },
    ] as ActivityEvent[];
    render(
      <ActivityPanel
        events={events}
        isLive={false}
        stopReason="cancelled"
        defaultOpen
      />
    );
    const row = screen.getByTestId('thinking-step');
    expect(row).toHaveAttribute('data-status', 'stopped');
    expect(row.querySelector('button')).toHaveTextContent(
      'Agent · stopped while writing'
    );
    if (!within(row).queryByTestId('step-response'))
      fireEvent.click(within(row).getByTestId('thinking-step-toggle'));
    const response = within(row).getByTestId('step-response');
    expect(response).toHaveTextContent('you stopped it');
    expect(response).toHaveTextContent('The response below');
  });

  const writing = [
    { v: 2, at: 0, type: 'turn.start' },
    {
      v: 2,
      at: 400,
      type: 'step.start',
      id: 'A:1',
      kind: 'llm',
      node: 'A',
      name: 'Agent',
    },
    { v: 2, at: 2700, type: 'step.writing', id: 'A:1' },
  ] as ActivityEvent[];

  test('runs to where the clock stood when the reply was stopped', () => {
    const options = { isLive: false, nowMs: 4100, stopReason: 'cancelled' };
    const view = reduceActivity(writing, options);
    const run = thinkingRun(writing, view, options);
    expect(view.status).toBe('stopped');
    expect(view.totalMs).toBe(4100);
    expect(run.rows[0]).toMatchObject({ status: 'stopped', durationMs: 3700 });
    expect(run.timeline?.totalMs).toBe(4100);
  });

  test('runs to its last event when no clock saw it stop', () => {
    const options = { isLive: false, stopReason: 'cancelled' };
    const view = reduceActivity(writing, options);
    const run = thinkingRun(writing, view, options);
    expect(view.totalMs).toBe(2700);
    expect(run.rows[0].durationMs).toBe(2300);
    expect(run.timeline?.totalMs).toBe(2700);
  });

  test('a turn that logged its end keeps its own time', () => {
    const ended = [
      ...writing,
      {
        v: 2,
        at: 3000,
        type: 'step.end',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
        duration_ms: 2600,
        outcome: 'answer',
      },
      {
        v: 2,
        at: 3010,
        type: 'turn.end',
        duration_ms: 3010,
        outcome: 'completed',
      },
    ] as ActivityEvent[];
    const options = { isLive: false, nowMs: 4100 };
    const view = reduceActivity(ended, options);
    const run = thinkingRun(ended, view, options);
    expect(view.totalMs).toBe(3010);
    expect(run.rows[0].durationMs).toBe(2600);
    expect(run.timeline?.totalMs).toBe(3010);
  });
});

describe('a step that waited for the person', () => {
  test('is one row once the run resumes after the reply', () => {
    const events = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 258,
        type: 'step.start',
        id: 'H:1',
        kind: 'input',
        node: 'H',
        name: 'Confirm with a person',
      },
      {
        v: 2,
        at: 1568,
        type: 'step.end',
        id: 'H:1',
        kind: 'input',
        node: 'H',
        name: 'Confirm with a person',
        duration_ms: 1310,
        interrupted: true,
      },
      {
        v: 2,
        at: 1602,
        type: 'step.start',
        id: 'H:2',
        kind: 'input',
        node: 'H',
        name: 'Confirm with a person',
      },
      {
        v: 2,
        at: 1624,
        type: 'step.end',
        id: 'H:2',
        kind: 'input',
        node: 'H',
        name: 'Confirm with a person',
        duration_ms: 21,
      },
      {
        v: 2,
        at: 1700,
        type: 'step.start',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
      },
      {
        v: 2,
        at: 5400,
        type: 'step.end',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
        outcome: 'answer',
        duration_ms: 3700,
      },
      {
        v: 2,
        at: 5557,
        type: 'turn.end',
        outcome: 'completed',
        duration_ms: 5557,
      },
    ] as ActivityEvent[];
    const { rows } = thinkingRun(
      events,
      reduceActivity(events, { isLive: false }),
      {
        isLive: false,
      }
    );
    expect(rows.map(r => [r.name, r.status, r.rounds.length])).toEqual([
      ['Confirm with a person', 'done', 2],
      ['Agent', 'done', 1],
    ]);
  });
});

describe('the panel inside the response article', () => {
  // UA-266: the article's turn typography sizes every paragraph at 1em of the
  // panel's 14px; the panel's paragraphs keep their own sizes
  test('keeps every paragraph style at its own size', () => {
    const read = (file: string) =>
      fs.readFileSync(path.join(__dirname, file), 'utf8');
    const turn = read('../../common/TextContainer/TextContainer.module.scss');
    // Two classes and an element: three classes outrank it
    expect(turn).toMatch(/\.article\.turn \{[^}]*\bp \{\s+font-size: 1em;/);
    const guarded: [string, string, number][] = [
      ['Thinking.module.scss', 'prose', 17],
      ['Thinking.module.scss', 'quote', 17],
      ['Thinking.module.scss', 'fieldValue', 17],
      ['Thinking.module.scss', 'muted', 13],
      ['ToolCard.module.scss', 'query', 16],
      ['ToolCard.module.scss', 'pairText', 16],
    ];
    for (const [file, name, size] of guarded) {
      const scss = read(file);
      const tripled = `\\.${name}\\.${name}\\.${name}`;
      const other = '\\.\\w+\\.\\w+\\.\\w+';
      expect(scss).toMatch(
        new RegExp(`\\n\\.${name} \\{[^}]*font-size: ${size}px;`)
      );
      expect(scss).toMatch(
        new RegExp(
          `\\n(?:${other},\\n)*${tripled}(?:,\\n${other})* \\{\\s+font-size: ${size}px;\\s+\\}`
        )
      );
    }
  });
});

describe('the reader find bar', () => {
  const themes = fs.readFileSync(
    path.join(__dirname, '../../../styles/themes.scss'),
    'utf8'
  );
  const [light, dark] = themes.split("\n[data-theme='dark'] {");
  const token = (block: string, name: string) => {
    const value = block.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
    if (!value) throw new Error(`--${name} is missing`);
    return value;
  };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };

  test('draws the current match in its own colours', () => {
    const scss = fs.readFileSync(
      path.join(__dirname, 'StepReader.module.scss'),
      'utf8'
    );
    expect(scss).toMatch(
      /\.markCurrent \{[^}]*background-color: \$color-find-match;[^}]*color: \$color-text-inverse;/
    );
  });

  test.each([
    ['light', light],
    ['dark', dark],
  ])('the current match reads at 4.5:1 or more in %s', (_theme, block) => {
    expect(
      contrast(
        token(block, 'color-find-match'),
        token(block, 'color-text-inverse')
      )
    ).toBeGreaterThanOrEqual(4.5);
  });
});
