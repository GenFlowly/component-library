import React from 'react';
import { render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentRunCompare, { CompareRun } from './AgentRunCompare';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { ActivityEvent } from '../ActivityPanel/activity.models';

const graph: AgentGraph = {
  graphId: 'g1',
  name: 'Answer + claims',
  entryPoint: 'NODA',
  maxIterations: 4,
  edges: JSON.stringify({
    edges: [
      { from: 'NODA', to: 'NODW' },
      { from: 'NODW', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'NODA',
      nodeType: 'QUERY_ANALYZER',
      name: 'Answer + claims',
      config: '{}',
    },
    {
      nodeId: 'NODW',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Writer',
      config: '{}',
    },
  ],
};

const step = (
  node: string,
  name: string,
  at: number,
  ms: number,
  text?: string
): ActivityEvent[] => [
  {
    v: 2,
    type: 'step.start',
    at,
    id: `${node}-1`,
    kind: 'llm',
    node,
    name,
  } as ActivityEvent,
  {
    v: 2,
    type: 'step.end',
    at: at + ms,
    id: `${node}-1`,
    kind: 'llm',
    node,
    name,
    duration_ms: ms,
    ...(text
      ? { developer: { response_excerpt: text, response_chars: text.length } }
      : {}),
  } as ActivityEvent,
];

const compareRun = (
  over: Partial<CompareRun>,
  events: ActivityEvent[]
): CompareRun => ({
  id: 'r',
  name: 'Run 1',
  status: 'done',
  statusText: 'Answered',
  when: '2 min ago',
  facts: ['v12 of the agent', 'gpt-5.4-nano', '4.9s', '474 tokens', '$0.0002'],
  question: 'When was the UN founded?',
  run: { events, isLive: false, answer: 'In 1945.' },
  ...over,
});

describe('AgentRunCompare', () => {
  test('two runs side by side: what ran them, the question once, each step, then the response', () => {
    render(
      <AgentRunCompare
        graph={graph}
        runs={[
          compareRun({ id: 'r8', name: 'Run 8' }, [
            ...step('NODA', 'Answer + claims', 0, 3500, '2 claims'),
            ...step('NODW', 'Writer', 3500, 1400, 'Founded 1945.'),
          ]),
          compareRun(
            {
              id: 'r7',
              name: 'Run 7',
              facts: ['v11 of the agent', 'grok-4.3'],
              run: {
                events: [
                  ...step('NODA', 'Answer + claims', 0, 4100, '3 claims'),
                  ...step('NODOLD', 'Old checker', 4100, 900, 'ok'),
                ],
                isLive: false,
                answer: 'In 1945, in San Francisco.',
              },
            },
            []
          ),
        ]}
      />
    );

    expect(screen.getByTestId('agent-run-compare-head-A')).toHaveTextContent(
      'ARun 8Answered2 min agov12 of the agentgpt-5.4-nano4.9s474 tokens$0.0002'
    );
    expect(screen.getByTestId('agent-run-compare-head-B')).toHaveTextContent(
      'Run 7'
    );
    expect(screen.getByText('Same question')).toBeInTheDocument();
    const answer = screen.getByTestId('agent-run-compare-step-NODA');
    expect(answer).toHaveTextContent('Answer + claims3.5s · 4.1s');
    expect(within(answer).getByText('2 claims')).toBeInTheDocument();
    expect(within(answer).getByText('3 claims')).toBeInTheDocument();
    expect(screen.getByTestId('agent-run-compare-step-NODW')).toHaveTextContent(
      "Founded 1945.Didn't run"
    );
    expect(
      screen.getByTestId('agent-run-compare-step-NODOLD')
    ).toHaveTextContent("Old checker– · 0.9sDidn't runok");
    expect(screen.getByTestId('agent-run-compare-response')).toHaveTextContent(
      'In 1945.In 1945, in San Francisco.'
    );
  });

  test("a step's fields show under their names, and the step that wrote the response says so", () => {
    const withFields: AgentGraph = {
      ...graph,
      nodes: [
        {
          ...graph.nodes[0],
          config: JSON.stringify({
            output: [
              { key: 'answer', label: 'Answer' },
              {
                key: 'claims',
                type: 'list',
                fields: [{ key: 'text', label: 'Claim' }],
              },
            ],
          }),
        },
        graph.nodes[1],
      ],
    };
    const fields = JSON.stringify({
      answer: 'Founded in 1945.',
      claims: [{ text: 'It was 1945.' }],
    });
    const answered = (at: number): ActivityEvent[] =>
      step('NODW', 'Writer', at, 1300).map(e =>
        e.type === 'step.end'
          ? ({ ...e, outcome: 'answer' } as ActivityEvent)
          : e
      );
    const events = [
      ...step('NODA', 'Answer + claims', 0, 1500, fields),
      ...answered(1500),
    ];
    render(
      <AgentRunCompare
        graph={withFields}
        runs={[
          compareRun({ id: 'a' }, events),
          compareRun({ id: 'b' }, events),
        ]}
      />
    );

    const answer = screen.getByTestId('agent-run-compare-step-NODA');
    expect(within(answer).getAllByText('Answer')).toHaveLength(2);
    expect(within(answer).getAllByText('Founded in 1945.')).toHaveLength(2);
    expect(within(answer).getAllByText('Claim')).toHaveLength(2);
    expect(answer).not.toHaveTextContent('{');
    expect(screen.getByTestId('agent-run-compare-step-NODW')).toHaveTextContent(
      'Wrote the responseWrote the response'
    );
  });

  test('two different questions show side by side', () => {
    render(
      <AgentRunCompare
        graph={graph}
        runs={[
          compareRun({ id: 'a', question: 'First?' }, []),
          compareRun({ id: 'b', question: 'Second?' }, []),
        ]}
      />
    );

    expect(screen.queryByText('Same question')).not.toBeInTheDocument();
    expect(screen.getByText('First?')).toBeInTheDocument();
    expect(screen.getByText('Second?')).toBeInTheDocument();
  });
});
