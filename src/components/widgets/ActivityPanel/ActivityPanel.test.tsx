import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ActivityPanel from './ActivityPanel';
import { SourceOpenerProvider } from '../ConversationWidget/SourceLink';
import { ActivityEvent } from './activity.models';
import completed from './fixtures/completed_six_searches.json';
import live from './fixtures/live_mid_turn.json';
import denied from './fixtures/denied_searches.json';
import stopped from './fixtures/stopped_turn.json';
import roundCap from './fixtures/round_cap_loop.json';
import forEach from './fixtures/for_each_branches.json';

const completedEvents = completed.events as ActivityEvent[];
const liveEvents = live.events as ActivityEvent[];

/** The completed log as a non-author receives it: the proxy strips these keys. */
function redacted(events: ActivityEvent[]): ActivityEvent[] {
  return JSON.parse(JSON.stringify(events)).map(
    (e: Record<string, unknown>) => {
      delete e.developer;
      if (e.type === 'step.end' && e.kind === 'memory') delete e.memories;
      if (e.type === 'step.prompt') {
        delete e.prompt;
        delete e.chars;
      }
      if (e.type === 'step.text') delete e.text;
      return e as unknown as ActivityEvent;
    }
  );
}

function header() {
  return screen.getByTestId('activity-header');
}

describe('ActivityPanel', () => {
  it('renders nothing for a finished turn without a log', () => {
    const { container } = render(<ActivityPanel events={[]} isLive={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the header while live before the first event arrives', () => {
    render(<ActivityPanel events={[]} isLive />);
    expect(header()).toHaveTextContent('Thinking');
    expect(header()).toHaveAttribute('aria-expanded', 'true');
  });

  it('stays open while the agent thinks and folds once the answer streams', () => {
    const upTo = (type: string, id: string) =>
      completedEvents.slice(
        0,
        completedEvents.findIndex(
          e => e.type === type && 'id' in e && e.id === id
        ) + 1
      );
    const { rerender } = render(
      <ActivityPanel events={liveEvents.slice(0, 6)} isLive />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('activity-panel')).toHaveAttribute(
      'data-thinking',
      'true'
    );
    // A round's preamble streams like an answer until its tool call starts
    rerender(
      <ActivityPanel events={upTo('step.progress', 'NODAGENT001:1')} isLive />
    );
    rerender(<ActivityPanel events={liveEvents} isLive />);
    expect(header()).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId('activity-story')).toBeInTheDocument();

    // The answer: open through its first sentence, folded once it is more
    rerender(
      <ActivityPanel events={upTo('step.progress', 'NODAGENT001:3')} isLive />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'true');
    rerender(
      <ActivityPanel events={upTo('step.writing', 'NODAGENT001:3')} isLive />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('activity-panel')).not.toHaveAttribute(
      'data-thinking'
    );
    expect(header()).toHaveTextContent('Thinking');

    // The log ends a moment before the stream closes: still folded
    rerender(<ActivityPanel events={completedEvents} isLive />);
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('activity-panel')).not.toHaveAttribute(
      'data-thinking'
    );
  });

  it('opens again when the agent goes back to tools after writing', () => {
    const writing = completedEvents.slice(
      0,
      completedEvents.findIndex(e => e.type === 'step.writing') + 1
    );
    const { rerender } = render(<ActivityPanel events={writing} isLive />);
    expect(header()).toHaveAttribute('aria-expanded', 'false');

    rerender(
      <ActivityPanel
        events={[
          ...writing,
          { v: 2, at: 21500, type: 'step.calling', id: 'NODAGENT001:3' },
        ]}
        isLive
      />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'true');
  });

  it('folds once when the turn ends', () => {
    const { rerender } = render(<ActivityPanel events={liveEvents} isLive />);
    expect(header()).toHaveAttribute('aria-expanded', 'true');

    rerender(
      <ActivityPanel
        events={completedEvents}
        isLive={false}
        citedSources={completed.web_sources}
      />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    expect(header()).toHaveTextContent('Thought for 22s');
    expect(header()).toHaveTextContent('6 searches');
    expect(header()).toHaveTextContent('31 sources, 6 cited');
    expect(screen.queryByTestId('activity-story')).not.toBeInTheDocument();
  });
  it('says what the agent is doing right now and ticks the running query', () => {
    render(<ActivityPanel events={liveEvents} isLive />);
    expect(header()).toHaveTextContent(
      'searching: unused CCM billing eligible practices percent'
    );
    const rows = screen.getAllByTestId('thinking-step');
    const running = rows[rows.length - 1];
    expect(running).toHaveAttribute('data-status', 'running');
    // The running step is open by itself, its calls ticking off
    const rounds = within(running).getAllByTestId('activity-round');
    expect(rounds.length).toBeGreaterThan(1);
    const cards = within(running).getAllByTestId('tool-card');
    const last = cards.slice(-3);
    expect(last.map(c => c.getAttribute('data-status'))).toEqual([
      'done',
      'running',
      'running',
    ]);
    expect(last[0]).toHaveTextContent('4 results');
    expect(last[1]).toHaveTextContent(
      'Measure how much eligible CCM billing goes unused.'
    );
    expect(screen.getByTestId('activity-tile-cited')).toHaveTextContent(
      'Cited–when answered'
    );
    const segments = screen.getAllByTestId('activity-timeline-segment');
    expect(segments[segments.length - 1]).toHaveAttribute(
      'data-lane',
      'search'
    );
    expect(segments[segments.length - 1].className).toMatch(/segmentRunning/);
  });
  it('never shows memory texts until asked, even while live', () => {
    render(<ActivityPanel events={liveEvents} isLive />);
    const memory = screen.getAllByTestId('thinking-step')[0];
    expect(memory).toHaveAttribute('data-kind', 'memory');
    expect(
      within(memory).queryByTestId('activity-memory-texts')
    ).not.toBeInTheDocument();
    fireEvent.click(within(memory).getByTestId('thinking-step-toggle'));
    expect(
      within(memory).getByTestId('activity-memory-texts')
    ).toBeInTheDocument();
  });

  it('names the ask-the-person tool in its sentence and waits on the person', () => {
    const asking = [
      { v: 2, at: 0, type: 'turn.start' },
      {
        v: 2,
        at: 0,
        type: 'step.start',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
      },
      {
        v: 2,
        at: 2300,
        type: 'step.end',
        id: 'A:1',
        kind: 'llm',
        node: 'A',
        name: 'Agent',
        duration_ms: 2300,
        outcome: 'tool_calls',
        tool_calls: [
          { id: 'q1', name: 'ask_user', args: { question: 'Which city?' } },
        ],
      },
      {
        v: 2,
        at: 2300,
        type: 'step.start',
        id: 'T:1',
        kind: 'tools',
        node: 'T',
        name: 'Tools',
      },
      {
        v: 2,
        at: 2500,
        type: 'step.end',
        id: 'T:1',
        kind: 'tools',
        node: 'T',
        name: 'Tools',
        duration_ms: 200,
        interrupted: true,
        calls: [],
      },
    ] as ActivityEvent[];
    render(<ActivityPanel events={asking} isLive />);
    if (header().getAttribute('aria-expanded') === 'false')
      fireEvent.click(header());
    const rows = screen.getAllByTestId('thinking-step');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Agent');
    if (!within(rows[0]).queryByTestId('thinking-step-detail'))
      fireEvent.click(within(rows[0]).getByTestId('thinking-step-toggle'));
    expect(rows[0]).toHaveTextContent('asked for ask_user');
    expect(rows[0]).toHaveTextContent('Which city?');
    expect(rows[0]).toHaveTextContent('waiting for your reply');
  });
  it('opens a finished turn on demand with the receipt and a one-line story', () => {
    render(
      <ActivityPanel
        events={completedEvents}
        isLive={false}
        citedSources={completed.web_sources}
      />
    );
    expect(header()).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(header());
    expect(
      screen
        .getAllByTestId(/^activity-tile-/)
        .map(tile => tile.getAttribute('data-testid'))
    ).toEqual([
      'activity-tile-time',
      'activity-tile-memories',
      'activity-tile-sources',
      'activity-tile-cited',
    ]);
    expect(screen.getByTestId('activity-tile-time')).toHaveTextContent(
      'Time22s'
    );
    expect(screen.getByTestId('activity-tile-memories')).toHaveTextContent(
      'Memory recalled162 recalled · 14 core'
    );
    expect(screen.getByTestId('activity-tile-sources')).toHaveTextContent(
      /^All sources31$/
    );
    expect(screen.getByTestId('activity-tile-cited')).toHaveTextContent(
      /^Cited6$/
    );
    const rows = screen.getAllByTestId('thinking-step');
    expect(rows.map(r => r.getAttribute('data-kind'))).toEqual([
      'memory',
      'llm',
    ]);
    // The agent's step is one row: its rounds and searches are inside it
    expect(rows[1]).toHaveTextContent('3 rounds');
    expect(rows[1]).toHaveTextContent('web_search');
    expect(within(rows[1]).queryByTestId('tool-card')).not.toBeInTheDocument();
    fireEvent.click(within(rows[1]).getByTestId('thinking-step-toggle'));
    expect(within(rows[1]).getAllByTestId('tool-card').length).toBe(6);
    expect(rows[1]).toHaveTextContent('Those three wedges were inferences');
    const answered = screen.getByTestId('thinking-answered');
    expect(answered).toHaveTextContent('cites 6 of 31 sources');
    fireEvent.click(within(answered).getByRole('button'));
    expect(screen.getByTestId('thinking-answered-sources')).toHaveTextContent(
      '[26] thoroughcare.net'
    );
  });

  it('names the reference on a training-knowledge chip, not just its number', () => {
    render(
      <ActivityPanel
        events={completedEvents}
        isLive={false}
        citedSources={[
          ...completed.web_sources,
          {
            index: 31,
            title: 'Madrian & Shea, QJE, 2001',
            url: '',
            origin: 'training' as const,
          },
          { index: 32, title: ' ', url: '', origin: 'training' as const },
        ]}
      />
    );
    fireEvent.click(header());
    fireEvent.click(
      within(screen.getByTestId('thinking-answered')).getByRole('button')
    );
    const chips = screen.getByTestId('thinking-answered-sources');
    expect(chips).toHaveTextContent('[31] Madrian & Shea, QJE, 2001');
    // A reference that came back empty still says where the citation is from.
    expect(chips).toHaveTextContent('[32] From training knowledge');
    expect(chips).toHaveTextContent('[26] thoroughcare.net');
  });

  describe("the customer's own sources", () => {
    const knowledgeSources = [
      {
        index: 32,
        title: 'Trip planning',
        url: '',
        origin: 'knowledge' as const,
        ref: {
          type: 'conversation' as const,
          key: 'conv-7',
          messageId: 'msg-3',
        },
      },
      {
        index: 33,
        title: 'Salary notes',
        url: '',
        origin: 'knowledge' as const,
        ref: { type: 'note' as const, key: 'note-9' },
      },
      // As a viewer other than the reply's author receives one.
      { index: 34, title: '', url: '', origin: 'knowledge' as const },
    ];
    /** The completed log with its last search a knowledge-base search that found them. */
    const events = (): ActivityEvent[] =>
      JSON.parse(JSON.stringify(completedEvents)).map(
        (e: Record<string, any>) => {
          if (e.type === 'step.end' && e.id === 'NODTOOLS001:2') {
            e.calls[2] = {
              ...e.calls[2],
              name: 'search_knowledge_base',
              args: { query: 'trip planning' },
              result_count: 3,
              sources: knowledgeSources,
            };
          }
          if (e.type === 'turn.end') e.cited = [...e.cited, 32, 33, 34];
          return e;
        }
      );
    const renderPanel = (openSource?: jest.Mock) =>
      render(
        <SourceOpenerProvider openSource={openSource}>
          <ActivityPanel
            events={events()}
            isLive={false}
            citedSources={[...completed.web_sources, ...knowledgeSources]}
          />
        </SourceOpenerProvider>
      );
    const noEmptyHref = () =>
      expect(
        screen.getByTestId('activity-panel').querySelectorAll('a[href=""]')
      ).toHaveLength(0);

    it('the answer chips name them, and a past conversation opens', () => {
      const openSource = jest.fn();
      renderPanel(openSource);
      fireEvent.click(header());
      fireEvent.click(
        within(screen.getByTestId('thinking-answered')).getByRole('button')
      );
      const chips = screen.getByTestId('thinking-answered-sources');
      expect(chips).toHaveTextContent('[32] Trip planning');
      expect(chips).toHaveTextContent('[33] Salary notes');
      expect(chips).toHaveTextContent('[34] Knowledge base');
      expect(chips).toHaveTextContent('[26] thoroughcare.net');
      const kinds = within(chips)
        .getAllByTestId('activity-kind-icon')
        .map(icon => icon.getAttribute('data-kind'));
      expect(kinds).toEqual(['conversation', 'note', 'knowledge']);
      const trip = within(chips).getByRole('link', {
        name: /Trip planning/,
      });
      expect(trip).not.toHaveAttribute('href');
      fireEvent.click(trip);
      expect(openSource).toHaveBeenCalledWith(
        expect.objectContaining({ index: 32, ref: knowledgeSources[0].ref })
      );
      expect(
        within(chips).queryByRole('link', { name: /Salary notes/ })
      ).not.toBeInTheDocument();
      noEmptyHref();
    });

    it("the search's card and the evidence list them by title and kind", () => {
      renderPanel();
      fireEvent.click(header());
      const agent = screen.getAllByTestId('thinking-step')[1];
      fireEvent.click(within(agent).getByTestId('thinking-step-toggle'));
      const rows = within(agent)
        .getAllByTestId('activity-source')
        .filter(row =>
          /Trip planning|Salary notes|Knowledge base/.test(
            row.textContent ?? ''
          )
        );
      expect(rows.map(row => row.textContent)).toEqual([
        expect.stringMatching(/^Trip planningPast conversation/),
        expect.stringMatching(/^Salary notesNote/),
        expect.stringMatching(/^Knowledge base(?!Knowledge base)/),
      ]);
      // No opener: a past conversation has nowhere to open either.
      rows.forEach(row => expect(row.querySelector('a')).toBeNull());
      noEmptyHref();

      fireEvent.click(screen.getByTestId('activity-tab-evidence'));
      const ledger = screen
        .getAllByTestId('activity-evidence-source')
        .filter(row => /\[3[234]\]/.test(row.textContent ?? ''));
      expect(ledger).toHaveLength(3);
      expect(ledger[0]).toHaveTextContent('Trip planning');
      expect(ledger[0]).toHaveTextContent('Past conversation · query 3');
      expect(ledger[1]).toHaveTextContent('Note · query 3');
      expect(ledger[2]).toHaveTextContent('Knowledge base');
      expect(ledger[2]).not.toHaveTextContent('Knowledge base · ');
      noEmptyHref();
    });
  });

  it('switches to the evidence ledger on the cited sources', () => {
    render(
      <ActivityPanel
        events={completedEvents}
        isLive={false}
        citedSources={completed.web_sources}
      />
    );
    fireEvent.click(header());
    fireEvent.click(screen.getByTestId('activity-tab-evidence'));
    expect(screen.getByTestId('activity-tab-evidence')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getAllByTestId('activity-evidence-source')).toHaveLength(6);
    expect(
      screen.getAllByTestId('activity-evidence-source')[0]
    ).toHaveTextContent('cms.gov · Jun 1, 2023 · query 1');

    expect(screen.getByRole('radio', { name: 'Cited · 6' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    fireEvent.click(screen.getByRole('radio', { name: /Not cited · 25/ }));
    expect(screen.getAllByTestId('activity-evidence-source')).toHaveLength(25);
    fireEvent.click(screen.getByRole('radio', { name: 'Cited · 6' }));
    fireEvent.click(screen.getAllByTestId('activity-show-not-cited')[0]);
    expect(screen.getAllByTestId('activity-evidence-source')).toHaveLength(
      6 + 21
    );
  });
  it('cross-links a story step to its evidence and back', () => {
    render(<ActivityPanel events={liveEvents} isLive />);
    fireEvent.click(screen.getAllByTestId('activity-show-evidence')[0]);
    expect(screen.getByTestId('activity-evidence')).toBeInTheDocument();
    const group = screen.getAllByTestId('activity-evidence-group')[0];
    expect(group.className).toMatch(/beatFocused/);
    fireEvent.click(within(group).getByTestId('activity-evidence-group-head'));
    expect(screen.getByTestId('activity-story')).toBeInTheDocument();
    const focused = screen
      .getAllByTestId('thinking-step')
      .filter(r => r.hasAttribute('data-focused'));
    expect(focused).toHaveLength(1);
    expect(focused[0]).toHaveAttribute('data-kind', 'llm');
  });
  it('shows a non-author counts only', () => {
    render(
      <ActivityPanel
        events={redacted(completedEvents)}
        isLive={false}
        citedSources={completed.web_sources}
      />
    );
    fireEvent.click(header());
    const memory = screen.getAllByTestId('thinking-step')[0];
    expect(memory).toHaveTextContent('14 things it knows about you');
    fireEvent.click(within(memory).getByTestId('thinking-step-toggle'));
    expect(
      within(memory).getByTestId('activity-memory-redacted')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('activity-memory-texts')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('activity-tab-evidence'));
    expect(
      screen.queryByTestId('activity-developer-section')
    ).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getByTestId('activity-memory-section')).getByRole('button')
    );
    expect(screen.getByTestId('activity-memory-redacted')).toBeInTheDocument();
  });

  it('gives the author memory texts and developer details', () => {
    render(
      <ActivityPanel
        events={completedEvents}
        isLive={false}
        citedSources={completed.web_sources}
      />
    );
    fireEvent.click(header());
    fireEvent.click(screen.getByTestId('activity-tab-evidence'));
    fireEvent.click(
      within(screen.getByTestId('activity-memory-section')).getByRole('button')
    );
    expect(screen.getByTestId('activity-memory-texts')).toHaveTextContent(
      'Prefers free and open-source tools.'
    );
    expect(
      screen.getByTestId('activity-developer-section')
    ).toBeInTheDocument();
  });

  it('lists skipped and denied searches as failed evidence', () => {
    render(
      <ActivityPanel
        events={denied.events as ActivityEvent[]}
        isLive={false}
        citedSources={denied.web_sources}
      />
    );
    fireEvent.click(header());
    fireEvent.click(screen.getByTestId('activity-tab-evidence'));
    fireEvent.click(screen.getByRole('radio', { name: /Failed · 4/ }));
    const failed = screen.getAllByTestId('activity-evidence-failed');
    expect(failed).toHaveLength(4);
    expect(failed[3]).toHaveTextContent('Denied: search limit reached');
    expect(header()).toHaveTextContent('5 searches');
  });
  it('marks a stopped turn and its unfinished calls', () => {
    render(
      <ActivityPanel
        events={stopped.events as ActivityEvent[]}
        isLive={false}
        stopReason="cancelled"
      />
    );
    expect(screen.getByTestId('activity-panel')).toHaveAttribute(
      'data-status',
      'stopped'
    );
    expect(header()).toHaveTextContent('Stopped after 7.9s');
    fireEvent.click(header());
    const rows = screen.getAllByTestId('thinking-step');
    const last = rows[rows.length - 1];
    fireEvent.click(within(last).getByTestId('thinking-step-toggle'));
    const cards = within(last).getAllByTestId('tool-card');
    expect(cards.map(c => c.getAttribute('data-status'))).toEqual([
      'stopped',
      'done',
      'done',
    ]);
  });

  it('falls back to a monogram when a site icon fails or is not https', () => {
    render(<ActivityPanel events={liveEvents} isLive />);
    const icons = screen.getAllByTestId('activity-site-icon');
    expect(icons[0]).toHaveAttribute('referrerpolicy', 'no-referrer');
    const before = screen.queryAllByTestId('activity-site-monogram').length;
    fireEvent.error(icons[0]);
    expect(screen.queryAllByTestId('activity-site-monogram')).toHaveLength(
      before + 1
    );
  });

  it('never loads an http icon', () => {
    const events = JSON.parse(JSON.stringify(liveEvents));
    const toolsEnd = events.find(
      (e: { type: string; kind?: string }) =>
        e.type === 'step.end' && e.kind === 'tools'
    );
    toolsEnd.calls[0].sources[0].favicon = 'http://www.cms.gov/favicon.ico';
    render(<ActivityPanel events={events} isLive />);
    const first = screen.getAllByTestId('activity-source')[0];
    expect(
      within(first).queryByTestId('activity-site-icon')
    ).not.toBeInTheDocument();
    expect(
      within(first).getByTestId('activity-site-monogram')
    ).toHaveTextContent('C');
  });

  it('keeps the live clock running between events', () => {
    jest.useFakeTimers();
    const now = jest.spyOn(performance, 'now');
    try {
      now.mockReturnValue(1000);
      render(<ActivityPanel events={liveEvents} isLive />);
      expect(screen.getByTestId('activity-tile-time')).toHaveTextContent('14s');
      now.mockReturnValue(4000);
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(screen.getByTestId('activity-tile-time')).toHaveTextContent('17s');
    } finally {
      now.mockRestore();
      jest.useRealTimers();
    }
  });

  describe('a reply stopped while it writes', () => {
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
    let now: jest.SpyInstance<number, []>;
    beforeEach(() => {
      jest.useFakeTimers();
      now = jest.spyOn(performance, 'now');
    });
    afterEach(() => {
      now.mockRestore();
      jest.useRealTimers();
    });

    /** Streams [log] live for 1.4s past its last event, then stops it. */
    const stopAfterStreaming = (log: ActivityEvent[]) => {
      now.mockReturnValue(1000);
      const view = render(<ActivityPanel events={log} isLive />);
      now.mockReturnValue(2400);
      act(() => {
        jest.advanceTimersByTime(300);
      });
      expect(header()).toHaveTextContent('Thinking · 4.1s');
      view.rerender(
        <ActivityPanel events={log} isLive={false} stopReason="cancelled" />
      );
      return view;
    };

    it('says it stopped when it was stopped, not at its last event', () => {
      const { rerender } = stopAfterStreaming(writing);
      expect(header()).toHaveTextContent('Stopped after 4.1s');
      now.mockReturnValue(9000);
      act(() => {
        jest.advanceTimersByTime(1000);
      });
      rerender(
        <ActivityPanel events={writing} isLive={false} stopReason="cancelled" />
      );
      expect(header()).toHaveTextContent('Stopped after 4.1s');
    });

    it('keeps that time when the panel mounts again for the same log', () => {
      const log = [...writing];
      stopAfterStreaming(log).unmount();
      now.mockReturnValue(20000);
      render(
        <ActivityPanel events={log} isLive={false} stopReason="cancelled" />
      );
      expect(header()).toHaveTextContent('Stopped after 4.1s');
    });

    it('takes the saved copy’s own end once it replaces the log', () => {
      const { rerender } = stopAfterStreaming(writing);
      const saved = [
        ...writing,
        {
          v: 2,
          at: 4221,
          type: 'step.end',
          id: 'A:1',
          kind: 'llm',
          node: 'A',
          name: 'Agent',
          duration_ms: 3821,
          interrupted: true,
          outcome: 'empty',
        },
      ] as ActivityEvent[];
      rerender(
        <ActivityPanel events={saved} isLive={false} stopReason="cancelled" />
      );
      expect(header()).toHaveTextContent('Stopped after 4.2s');
    });

    it('stopped while it waits on the person, it keeps the time the wait began', () => {
      const waiting = [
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
        {
          v: 2,
          at: 3000,
          type: 'step.end',
          id: 'A:1',
          kind: 'llm',
          node: 'A',
          name: 'Agent',
          duration_ms: 2600,
          interrupted: true,
        },
      ] as ActivityEvent[];
      now.mockReturnValue(1000);
      const { rerender } = render(<ActivityPanel events={waiting} isLive />);
      now.mockReturnValue(9000);
      act(() => {
        jest.advanceTimersByTime(8000);
      });
      rerender(
        <ActivityPanel events={waiting} isLive={false} stopReason="cancelled" />
      );
      expect(header()).toHaveTextContent('Stopped after 3.0s');
    });

    it('a log it never saw live ends at its last event', () => {
      now.mockReturnValue(1000);
      render(
        <ActivityPanel
          events={[...writing]}
          isLive={false}
          stopReason="cancelled"
        />
      );
      expect(header()).toHaveTextContent('Stopped after 2.7s');
    });
  });

  describe('a test run in the agent editor', () => {
    it('renders a divider for each of the 4 rounds, with the cap tags', () => {
      render(
        <ActivityPanel
          events={roundCap.events as ActivityEvent[]}
          isLive={false}
          variant="run"
          defaultOpen
        />
      );
      expect(header()).toHaveTextContent(
        'Thought for 7.0s · hit the round cap'
      );
      const rows = screen.getAllByTestId('thinking-step');
      const agent = rows[rows.length - 1];
      fireEvent.click(within(agent).getByTestId('thinking-step-toggle'));
      const rounds = within(agent).getAllByTestId('activity-round');
      expect(rounds.map(r => r.getAttribute('data-round'))).toEqual([
        '1',
        '2',
        '3',
        '4',
      ]);
      expect(rounds[0]).toHaveTextContent('Round 1 of 4');
      expect(rounds[1]).toHaveTextContent('searched again with a better query');
      expect(rounds[1]).toHaveTextContent('told to wrap up');
      expect(rounds[3]).toHaveTextContent('last round · no tools');
      expect(screen.getByTestId('activity-tile-rounds')).toHaveTextContent(
        '4 of 4'
      );
    });
    it('says how many rounds of the cap a loop used', () => {
      const events = roundCap.events.map(e =>
        'maxRounds' in e ? { ...e, maxRounds: 40 } : e
      );
      render(
        <ActivityPanel
          events={events as ActivityEvent[]}
          isLive={false}
          variant="run"
          defaultOpen
        />
      );
      expect(header()).toHaveTextContent('4 rounds of 40');
      const rows = screen.getAllByTestId('thinking-step');
      expect(rows[rows.length - 1]).toHaveTextContent('4 of 40 rounds');
    });
    it('renders one row per branch with its label and time', () => {
      render(
        <ActivityPanel
          events={forEach.events as ActivityEvent[]}
          isLive={false}
          variant="run"
          defaultOpen
        />
      );
      expect(header()).toHaveTextContent('2 parallel branches');
      const titles = screen
        .getAllByTestId('thinking-step')
        .map(r => r.querySelector('button')?.textContent ?? '');
      expect(titles[0]).toMatch(/OpenAI · gpt-5.4-nano/);
      expect(titles[0]).toMatch(/2.6s/);
      expect(titles[1]).toMatch(/xAI · grok-4.3/);
      expect(titles[1]).toMatch(/6.7s/);
      expect(titles.some(t => /^Reviewer/.test(t))).toBe(true);
      expect(screen.queryByText(/Each vendor answers/)).toBeNull();
      expect(screen.getByTestId('activity-tile-branches')).toHaveTextContent(
        '2'
      );
    });

    it('stays open once the answer streams', () => {
      const events = roundCap.events as ActivityEvent[];
      const { rerender } = render(
        <ActivityPanel
          events={events.filter(e => (e.at ?? 0) <= 4900)}
          isLive
          variant="run"
        />
      );
      expect(header()).toHaveAttribute('aria-expanded', 'true');
      rerender(<ActivityPanel events={events} isLive={false} variant="run" />);
      expect(header()).toHaveAttribute('aria-expanded', 'true');
    });

    it('keeps the chat panel as it was', () => {
      render(
        <ActivityPanel
          events={roundCap.events as ActivityEvent[]}
          isLive={false}
          defaultOpen
        />
      );
      expect(screen.queryByTestId('activity-round')).toBeNull();
      expect(screen.queryByTestId('activity-tile-rounds')).toBeNull();
      expect(screen.getByTestId('activity-tile-cited')).toBeVisible();
    });
  });
});
