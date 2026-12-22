import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentTryIt, { TryItRun } from './AgentTryIt';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { ActivityEvent } from '../ActivityPanel/activity.models';
import roundCap from '../ActivityPanel/fixtures/round_cap_loop.json';
import forEach from '../ActivityPanel/fixtures/for_each_branches.json';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        readOnly
      />
    );
  },
}));

const loopEvents = roundCap.events as ActivityEvent[];
const forEachEvents = forEach.events as ActivityEvent[];

/** The agent of the round_cap_loop log: Memory, then an Agent that loops through its Tools. */
const loopAgent = (): AgentGraph => ({
  graphId: 'g-loop',
  name: 'Mission finder',
  entryPoint: 'NODMEMORY01',
  maxIterations: 4,
  edges: JSON.stringify({
    edges: [
      { from: 'NODMEMORY01', to: 'NODAGENT001' },
      { from: 'NODTOOLS001', to: 'NODAGENT001' },
    ],
    conditional_edges: [
      {
        from: 'NODAGENT001',
        condition_key: 'tool_route',
        condition_type: 'tool_route',
        routes: {
          builtin: 'NODTOOLS001',
          caller: END_NODE_ID,
          none: END_NODE_ID,
        },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'NODMEMORY01',
      nodeType: 'MEMORY',
      name: 'Memory',
      config: '{"max_memories":20,"recall_top_k":10}',
    },
    {
      nodeId: 'NODAGENT001',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        tools: ['web_search', 'search_knowledge_base'],
      }),
    },
    {
      nodeId: 'NODTOOLS001',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: '{}',
    },
  ],
});

/** The agent of the for_each_branches log: For each vendor → Report → Reviewer, routed by its verdict. */
const comparison = (): AgentGraph => ({
  graphId: 'g-compare',
  name: 'Claim comparison',
  entryPoint: 'NODFOREACH1',
  maxIterations: 12,
  edges: JSON.stringify({
    edges: [
      { from: 'NODFOREACH1', to: 'NODREPORT01' },
      { from: 'NODREPORT01', to: 'NODREVIEW01' },
      { from: 'NODREVISE01', to: END_NODE_ID },
    ],
    conditional_edges: [
      {
        from: 'NODREVIEW01',
        condition_key: 'verdict',
        condition_type: 'value',
        routes: { approved: END_NODE_ID, fixable: 'NODREVISE01' },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'NODFOREACH1',
      nodeType: 'FOR_EACH',
      name: 'Each vendor answers',
      config: JSON.stringify({
        items: [
          { vendor: 'openai', model: 'gpt-5.4-nano' },
          { vendor: 'xai', model: 'grok-4.3' },
        ],
        steps: ['NODANSWER01'],
        saves: 'answers',
      }),
    },
    {
      nodeId: 'NODANSWER01',
      nodeType: 'QUERY_ANALYZER',
      name: 'Answer + claims',
      config: '{"output_key":"answer"}',
    },
    {
      nodeId: 'NODREPORT01',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Report',
      config: '{"output_key":"generated_response"}',
    },
    {
      nodeId: 'NODREVIEW01',
      nodeType: 'QUERY_ANALYZER',
      name: 'Reviewer',
      config: '{"output_key":"verdict"}',
    },
    {
      nodeId: 'NODREVISE01',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Revise',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

const run = (over: Partial<TryItRun> = {}): TryItRun => ({
  id: 'r1',
  number: 1,
  status: 'done',
  startedAt: 1_000_000,
  durationMs: 7000,
  events: loopEvents,
  ...over,
});

describe('AgentTryIt', () => {
  test('runs the prompt on Enter and lists the runs newest first, with what each asked and ran', () => {
    const onRun = jest.fn();
    const onShowRun = jest.fn();
    render(
      <AgentTryIt
        prompt="Compare the 2026 Mars rover missions"
        onPromptChange={jest.fn()}
        onRun={onRun}
        onStop={jest.fn()}
        runs={[
          run({
            id: 'r1',
            number: 1,
            durationMs: 6200,
            startedAt: 1_000_000 - 3 * 60_000,
            question: 'First?',
            detail: 'v3 · gpt-5.4-nano · $0.0002',
            editedSince: true,
          }),
          run({
            id: 'r2',
            number: 2,
            durationMs: 9600,
            startedAt: 1_000_000,
            question: 'Second?',
          }),
          run({
            id: 'r3',
            number: 3,
            status: 'stopped',
            durationMs: 1200,
            startedAt: 1_000_000 - 60_000,
          }),
        ]}
        shownRunId="r2"
        onShowRun={onShowRun}
        now={1_000_000}
      />
    );
    fireEvent.mouseEnter(screen.getByTestId('agent-try-it-info'));
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      /runs your draft .* kept with the agent until you delete it/
    );
    expect(screen.getByTestId('agent-try-it-runs')).toHaveTextContent(
      'Runs3, kept until deleted'
    );
    const rows = within(screen.getByTestId('agent-try-it-runs')).getAllByRole(
      'listitem'
    );
    expect(rows.map(r => r.getAttribute('data-testid'))).toEqual([
      'agent-try-it-run-2',
      'agent-try-it-run-3',
      'agent-try-it-run-1',
    ]);
    expect(screen.getByTestId('agent-try-it-run-3')).toHaveTextContent(
      'Run 3stopped · 1.2s1 min ago'
    );
    expect(screen.getByTestId('agent-try-it-run-1')).toHaveTextContent(
      'First?v3 · gpt-5.4-nano · $0.0002edited since'
    );
    expect(
      within(screen.getByTestId('agent-try-it-run-2')).getByRole('button')
    ).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(
      within(screen.getByTestId('agent-try-it-run-1')).getByRole('button')
    );
    expect(onShowRun).toHaveBeenCalledWith('r1');

    fireEvent.keyDown(screen.getByTestId('agent-try-it-prompt'), {
      key: 'Enter',
    });
    expect(onRun).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Run 2 · just now')).toBeVisible();
  });

  test('Compare ticks two finished runs and hands them over newest first', () => {
    const onCompare = jest.fn();
    render(
      <AgentTryIt
        prompt=""
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={jest.fn()}
        runs={[
          run({ id: 'r1', number: 1, startedAt: 1 }),
          run({ id: 'r2', number: 2, startedAt: 2 }),
          run({
            id: 'r3',
            number: 3,
            startedAt: 3,
            status: 'running',
            durationMs: null,
          }),
        ]}
        shownRunId={null}
        onShowRun={jest.fn()}
        onCompare={onCompare}
      />
    );
    fireEvent.click(screen.getByTestId('agent-try-it-compare'));
    expect(
      within(screen.getByTestId('agent-try-it-run-3')).getByRole('button')
    ).toBeDisabled();
    expect(screen.getByTestId('agent-try-it-compare-go')).toBeDisabled();
    fireEvent.click(
      within(screen.getByTestId('agent-try-it-run-1')).getByRole('button')
    );
    fireEvent.click(
      within(screen.getByTestId('agent-try-it-run-2')).getByRole('button')
    );
    expect(screen.getByText('Run 1 and Run 2 ticked')).toBeVisible();
    fireEvent.click(screen.getByTestId('agent-try-it-compare-go'));

    expect(onCompare).toHaveBeenCalledWith(['r2', 'r1']);
    expect(
      screen.queryByTestId('agent-try-it-compare-go')
    ).not.toBeInTheDocument();
  });

  test('a finished run deletes from its row, and all of them after asking', () => {
    const onDeleteRun = jest.fn();
    const onDeleteAll = jest.fn();
    render(
      <AgentTryIt
        prompt=""
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={jest.fn()}
        runs={[
          run({ id: 'r1', number: 1 }),
          run({ id: 'r2', number: 2, status: 'running', durationMs: null }),
        ]}
        shownRunId={null}
        onShowRun={jest.fn()}
        onDeleteRun={onDeleteRun}
        onDeleteAll={onDeleteAll}
      />
    );
    expect(
      screen.queryByTestId('agent-try-it-delete-2')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-try-it-delete-1'));
    expect(onDeleteRun).toHaveBeenCalledWith('r1');

    fireEvent.click(screen.getByTestId('agent-try-it-more'));
    expect(
      screen.getByTestId('agent-try-it-delete-all-confirm')
    ).toHaveTextContent('Delete 1 run?');
    fireEvent.click(screen.getByTestId('agent-try-it-delete-all'));
    expect(onDeleteAll).toHaveBeenCalledTimes(1);
  });

  test('shows the run in the thinking panel, round by round', () => {
    render(
      <AgentTryIt
        prompt=""
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={jest.fn()}
        runs={[run()]}
        shownRunId="r1"
        onShowRun={jest.fn()}
      />
    );
    expect(screen.getByTestId('activity-header')).toHaveTextContent(
      'Thought for 7.0s · hit the round cap'
    );
    const steps = screen.getAllByTestId('thinking-step');
    fireEvent.click(
      within(steps[steps.length - 1]).getByTestId('thinking-step-toggle')
    );
    expect(screen.getAllByTestId('activity-round')).toHaveLength(4);
    expect(screen.getByTestId('agent-try-it-run')).toBeDisabled();
  });

  test('offers Stop while a run is going', () => {
    const onStop = jest.fn();
    render(
      <AgentTryIt
        prompt="Hi"
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={onStop}
        runs={[run({ status: 'running', durationMs: null })]}
        shownRunId="r1"
        onShowRun={jest.fn()}
      />
    );
    expect(screen.getByTestId('agent-try-it-run-1')).toHaveTextContent(
      'Run 1running'
    );
    expect(screen.queryByTestId('agent-try-it-run')).toBeNull();
    fireEvent.click(screen.getByTestId('agent-try-it-stop'));
    expect(onStop).toHaveBeenCalled();
  });

  test('a run waiting on the person shows what it asks in the question box’s place', () => {
    render(
      <AgentTryIt
        prompt="Hi"
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={jest.fn()}
        runs={[run({ status: 'running', durationMs: null })]}
        shownRunId="r1"
        onShowRun={jest.fn()}
        replyBox={<div data-testid="reply-box">Send this email?</div>}
      />
    );
    expect(screen.getByTestId('reply-box')).toBeVisible();
    expect(screen.queryByTestId('agent-try-it-prompt')).toBeNull();
    expect(screen.queryByTestId('agent-try-it-stop')).toBeNull();
  });

  test('puts the cursor in the question when asked to', () => {
    const props = {
      prompt: '',
      onPromptChange: jest.fn(),
      onRun: jest.fn(),
      onStop: jest.fn(),
      runs: [],
      shownRunId: null,
      onShowRun: jest.fn(),
    };
    const { unmount } = render(<AgentTryIt {...props} />);
    expect(screen.getByTestId('agent-try-it-prompt')).not.toHaveFocus();
    unmount();
    render(<AgentTryIt {...props} autoFocus />);
    expect(screen.getByTestId('agent-try-it-prompt')).toHaveFocus();
  });

  test('says why it cannot run', () => {
    render(
      <AgentTryIt
        prompt="Hi"
        onPromptChange={jest.fn()}
        onRun={jest.fn()}
        onStop={jest.fn()}
        runs={[]}
        shownRunId={null}
        onShowRun={jest.fn()}
        disabledReason="Save the agent to try it."
      />
    );
    expect(screen.getByText('Save the agent to try it.')).toBeVisible();
    expect(screen.getByTestId('agent-try-it-run')).toBeDisabled();
  });
});

describe('a run on the Steps view', () => {
  test('lights up the steps that ran with their time and rounds', () => {
    render(
      <AgentSteps
        graph={loopAgent()}
        onChange={jest.fn()}
        run={{ events: loopEvents, isLive: false, answer: 'Two rovers…' }}
      />
    );
    expect(screen.getByTestId('agent-steps-run-NODMEMORY01')).toHaveTextContent(
      '0.1s'
    );
    expect(screen.getByTestId('agent-steps-run-NODAGENT001')).toHaveTextContent(
      '4 of 4 rounds · 6.8s'
    );
    expect(
      screen.getByTestId('agent-steps-summary-NODAGENT001')
    ).toHaveTextContent('Wrote the response');
    expect(
      screen.getByTestId('agent-steps-run-answer-NODAGENT001')
    ).toHaveTextContent('Two rovers…');
    expect(screen.getByTestId('agent-steps-run-end')).toHaveTextContent(
      'Answered · 6 sources, 2 cited'
    );
  });

  test('lists a For each step’s branches and marks the route taken', () => {
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{ events: forEachEvents, isLive: false }}
      />
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-NODFOREACH1'));
    const rows = screen
      .getAllByTestId(/^agent-steps-branch-NODFOREACH1-/)
      .map(r => r.textContent);
    expect(rows).toEqual(['OpenAI · gpt-5.4-nano2.6s', 'xAI · grok-4.36.7s']);
    expect(screen.getByTestId('agent-steps-run-NODFOREACH1')).toHaveTextContent(
      '2 of 2 · 6.7s'
    );
    expect(
      screen.getByTestId('agent-steps-summary-NODFOREACH1')
    ).toHaveTextContent('2 branches in parallel');
    expect(screen.queryByTestId('agent-steps-step-NODANSWER01')).toBeNull();
    expect(
      screen.getByTestId('agent-steps-summary-NODREVIEW01')
    ).toHaveTextContent('verdict = approved');
    expect(
      screen.getByTestId('agent-steps-lane-NODREVIEW01-approved')
    ).toHaveAttribute('data-taken', 'true');
    expect(
      screen.getByTestId('agent-steps-lane-NODREVIEW01-approved')
    ).toHaveTextContent('Taken');
    expect(
      screen.getByTestId('agent-steps-lane-NODREVIEW01-fixable')
    ).toHaveTextContent('Not taken');
    expect(
      screen.getByTestId('agent-steps-step-NODREVISE01')
    ).not.toHaveAttribute('data-run');
  });

  test('while live, waiting steps dim and the For each counts its branches', () => {
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{
          events: forEachEvents.filter(e => (e.at ?? 0) <= 2700),
          isLive: true,
        }}
      />
    );
    expect(screen.getByTestId('agent-steps-step-NODFOREACH1')).toHaveAttribute(
      'data-run',
      'running'
    );
    expect(screen.getByTestId('agent-steps-run-NODFOREACH1')).toHaveTextContent(
      '1 of 2'
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-NODFOREACH1'));
    expect(
      screen.getByTestId('agent-steps-branch-NODFOREACH1-2')
    ).toHaveAttribute('data-status', 'running');
    expect(screen.getByTestId('agent-steps-step-NODREPORT01')).toHaveAttribute(
      'data-run',
      'waiting'
    );
    expect(screen.getByTestId('agent-steps-end')).toHaveTextContent(
      'Waiting for the response'
    );
  });

  test('the answer of a step inside a route shows above End', () => {
    const events = [
      ...forEachEvents
        .filter(e => e.type !== 'turn.end')
        .map(e =>
          e.type === 'step.end' && e.name === 'Reviewer'
            ? {
                ...e,
                route: { key: 'verdict', value: 'fixable', to: 'Revise' },
              }
            : e
        ),
      {
        v: 2,
        at: 11600,
        type: 'step.start',
        id: 'NODREVISE01:1',
        kind: 'llm',
        node: 'NODREVISE01',
        name: 'Revise',
      },
      {
        v: 2,
        at: 13000,
        type: 'step.end',
        id: 'NODREVISE01:1',
        kind: 'llm',
        node: 'NODREVISE01',
        name: 'Revise',
        outcome: 'answer',
        duration_ms: 1400,
      },
      {
        v: 2,
        at: 13100,
        type: 'turn.end',
        outcome: 'completed',
        duration_ms: 13100,
      },
    ] as ActivityEvent[];
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{ events, isLive: false, answer: <p>Revised.</p> }}
      />
    );
    const lane = screen.getByTestId('agent-steps-lane-NODREVIEW01-fixable');
    expect(lane).toHaveAttribute('data-taken', 'true');
    expect(
      within(lane).getByTestId('agent-steps-run-NODREVISE01')
    ).toHaveTextContent('1.4s');
    expect(
      within(lane).queryByTestId('agent-steps-run-answer-NODREVISE01')
    ).toBeNull();
    expect(
      screen.getByTestId('agent-steps-run-answer-NODREVISE01')
    ).toHaveTextContent('Revised.');
    expect(
      screen.queryByTestId('agent-steps-run-answer-NODREPORT01')
    ).toBeNull();
  });

  test('each step shows its response; the step that wrote the response shows the response', () => {
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{ events: forEachEvents, isLive: false, answer: <p>Report.</p> }}
      />
    );
    const review = screen.getByTestId('agent-steps-run-output-NODREVIEW01');
    expect(review).toHaveTextContent('Response');
    expect(review).toHaveTextContent('verdictapproved');
    expect(
      screen.getByTestId('agent-steps-run-answer-NODREPORT01')
    ).toHaveTextContent('Report.');
    expect(
      screen.queryByTestId('agent-steps-run-output-NODREPORT01')
    ).toBeNull();
  });

  test('a text step before the last shows its text', () => {
    const events = [
      ...forEachEvents.filter(e => e.type !== 'turn.end'),
      {
        v: 2,
        at: 11600,
        type: 'step.start',
        id: 'NODREVISE01:1',
        kind: 'llm',
        node: 'NODREVISE01',
        name: 'Revise',
      },
      {
        v: 2,
        at: 13000,
        type: 'step.end',
        id: 'NODREVISE01:1',
        kind: 'llm',
        node: 'NODREVISE01',
        name: 'Revise',
        outcome: 'answer',
        duration_ms: 1400,
      },
    ] as ActivityEvent[];
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{ events, isLive: false, answer: <p>Revised.</p> }}
      />
    );
    expect(
      screen.getByTestId('agent-steps-run-output-NODREPORT01')
    ).toHaveTextContent('**Short answer:** about 330 m, built 1887–1889.');
  });

  test('counts of one read in the singular: 1 result, 1 source, 1 branch', () => {
    const agentRound = (
      round: number,
      at: number,
      end: Record<string, unknown>
    ) => [
      {
        v: 2,
        at,
        type: 'step.start',
        id: `NODAGENT001:${round}`,
        kind: 'llm',
        node: 'NODAGENT001',
        name: 'Agent',
      },
      {
        v: 2,
        at: at + 100,
        type: 'step.end',
        id: `NODAGENT001:${round}`,
        kind: 'llm',
        node: 'NODAGENT001',
        name: 'Agent',
        duration_ms: 100,
        round,
        maxRounds: 10,
        ...end,
      },
    ];
    const search = (
      round: number,
      at: number,
      call: Record<string, unknown>
    ) => [
      ...agentRound(round, at, {
        outcome: 'tool_calls',
        tool_calls: [
          { id: call.id, name: 'search_knowledge_base', args: { query: 'q' } },
        ],
      }),
      {
        v: 2,
        at: at + 100,
        type: 'step.start',
        id: `NODTOOLS001:${round}`,
        kind: 'tools',
        node: 'NODTOOLS001',
        name: 'Tools',
      },
      {
        v: 2,
        at: at + 200,
        type: 'step.end',
        id: `NODTOOLS001:${round}`,
        kind: 'tools',
        node: 'NODTOOLS001',
        name: 'Tools',
        duration_ms: 100,
        calls: [
          {
            seq: 1,
            name: 'search_knowledge_base',
            args: { query: 'q' },
            mode: 'run',
            duration_ms: 100,
            artifacts: [],
            error: null,
            ...call,
          },
        ],
      },
    ];
    const events = [
      {
        v: 2,
        at: 0,
        type: 'turn.start',
        steps: [{ node: 'NODAGENT001', name: 'Agent', kind: 'llm' }],
      },
      ...search(1, 0, {
        id: 'c1',
        result_count: 1,
        sources: [{ index: 1, title: 'Note', url: 'https://example.com/a' }],
      }),
      ...search(2, 300, { id: 'c2', result_count: 0, sources: [] }),
      ...agentRound(3, 600, { outcome: 'answer' }),
      {
        v: 2,
        at: 800,
        type: 'turn.end',
        outcome: 'completed',
        duration_ms: 800,
        cited: [1],
      },
    ] as ActivityEvent[];
    const { unmount: closeOneSource } = render(
      <AgentSteps
        graph={loopAgent()}
        onChange={jest.fn()}
        run={{ events, isLive: false, answer: 'One note.' }}
      />
    );
    expect(
      screen.getByTestId('agent-steps-round-NODAGENT001-1')
    ).toHaveTextContent(/^1–2 of 10Knowledge2 calls · 1 result$/);
    expect(
      screen.getByTestId('agent-steps-round-NODAGENT001-3')
    ).toHaveTextContent(/1 source, 1 cited$/);
    expect(screen.getByTestId('agent-steps-run-end')).toHaveTextContent(
      'Answered · 1 source, 1 cited'
    );
    closeOneSource();

    const { unmount: closeCapped } = render(
      <AgentSteps
        graph={loopAgent()}
        onChange={jest.fn()}
        run={{ events: loopEvents, isLive: false }}
      />
    );
    expect(
      screen.getByTestId('agent-steps-round-NODAGENT001-1')
    ).toHaveTextContent('Knowledge2 results');
    expect(
      screen.getByTestId('agent-steps-round-NODAGENT001-2')
    ).toHaveTextContent(/Knowledge · 1 result$/);
    closeCapped();

    const oneBranch = forEachEvents.filter(
      e =>
        !('id' in e && e.id === 'NODANSWER01:2') &&
        !(e.type === 'step.branch' && e.branch === 2)
    );
    render(
      <AgentSteps
        graph={comparison()}
        onChange={jest.fn()}
        run={{ events: oneBranch, isLive: false }}
      />
    );
    expect(
      screen.getByTestId('agent-steps-summary-NODFOREACH1')
    ).toHaveTextContent(/^1 branch$/);
    expect(screen.getByTestId('agent-steps-run-NODFOREACH1')).toHaveTextContent(
      '1 of 1'
    );
  });

  test('without a run the steps stay as they were', () => {
    render(<AgentSteps graph={comparison()} onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-NODFOREACH1'));
    expect(screen.getByTestId('agent-steps-step-NODANSWER01')).toBeVisible();
    expect(screen.queryByTestId('agent-steps-run-end')).toBeNull();
  });
});

describe('Try it in the editor', () => {
  test('docks the pane beside the steps and says which run they show', () => {
    const onHideRun = jest.fn();
    render(
      <AgentEditor
        graph={loopAgent()}
        onSave={jest.fn()}
        tryIt={<div data-testid="try-it">pane</div>}
        run={{ events: loopEvents, isLive: false }}
        runName="Run 2"
        onHideRun={onHideRun}
      />
    );
    expect(
      within(screen.getByTestId('agent-editor-dock')).getByTestId('try-it')
    ).toBeVisible();
    expect(screen.getByTestId('agent-editor-showing-run')).toHaveTextContent(
      'Showing Run 2'
    );
    fireEvent.click(screen.getByTestId('agent-editor-hide-run'));
    expect(onHideRun).toHaveBeenCalled();
    expect(
      screen.getByTestId('agent-editor-steps-run-NODAGENT001')
    ).toBeInTheDocument();
  });
});
