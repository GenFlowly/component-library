import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { HARNESS_OPENING, WORKING_RULES } from './workingRules';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          props.onChange(e.target.value)
        }
      />
    );
  },
}));

const sentence = (id: string) => WORKING_RULES.find(r => r.id === id)!.sentence;

/** Every rule on but Delegation, as the agent template reads with Helpers off. */
const RULES = [
  HARNESS_OPENING,
  sentence('todos'),
  [
    sentence('knowledge'),
    sentence('refine'),
    sentence('web'),
    sentence('cite'),
  ].join(' '),
  sentence('files'),
  [sentence('skip'), sentence('stop'), sentence('fail')].join(' '),
].join('\n\n');

/** Memory → Agent (answers; tool loop through Tools) → End, plus Classify before it. */
const agent = (
  tools: string[] = [
    'search_knowledge_base',
    'web_search',
    'write_todos',
    'fs_write',
    'fs_read',
    'fs_list',
  ]
): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent-1-forked',
  entryPoint: 'classify',
  maxIterations: 40,
  edges: JSON.stringify({
    edges: [
      { from: 'classify', to: 'agent' },
      { from: 'tools', to: 'agent' },
    ],
    conditional_edges: [
      {
        from: 'agent',
        condition_key: 'tool_calls',
        condition_type: 'tool_route',
        routes: { builtin: 'tools', caller: END_NODE_ID, none: END_NODE_ID },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'classify',
      nodeType: 'GENERATION',
      name: 'Classify',
      config: '{"output_key":"intent"}',
    },
    {
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        output_key: 'generated_response',
        harness_prompt: RULES,
      }),
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: JSON.stringify({ tools }),
    },
  ],
});

function Harness({
  initial,
  latest,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);
const promptOf = (graph: AgentGraph | undefined) =>
  configOf(graph, 'agent').harness_prompt as string;

function openAgent(latest: { graph?: AgentGraph }, initial = agent()) {
  render(<Harness initial={initial} latest={latest} />);
  fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
}

/** The saved text "View as text" shows: everything but the struck rules and the runtime line. */
function shownText(): string {
  const body = screen
    .getByTestId('agent-steps-llm-agent-rules-text-body')
    .cloneNode(true) as HTMLElement;
  body.querySelectorAll('[data-ghost]').forEach(el => el.remove());
  return body.textContent ?? '';
}

describe('LLM step settings', () => {
  test('the answering step opens on its model summary, tool chips, How it works and the loop box', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    expect(
      screen.getByTestId('agent-steps-llm-agent-model-summary')
    ).toHaveTextContent(
      'No instruction · Platform default · Vendor default reasoning · up to 40 rounds'
    );
    expect(screen.getByText('Tools it may call')).toBeInTheDocument();
    expect(screen.getByText('4 of 7 on')).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-tool-chip-knowledge')
    ).toHaveTextContent('✓ Knowledge');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tool-chip-helpers')
    ).toHaveTextContent('Helpers');
    expect(
      screen.getByTestId('agent-steps-llm-agent-rules-count')
    ).toHaveTextContent('9 of 10 rules on');
    expect(screen.getByTestId('agent-steps-llm-agent-loop')).toHaveTextContent(
      'Calls tools while the model asks for them, then answers · up to 40 rounds'
    );
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'Platform default · 4 tools · 9 rules · up to 40 rounds'
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-model-edit'));
    expect(screen.getByTestId('agent-steps-settings-name')).toHaveValue(
      'Agent'
    );
    expect(
      screen.getByText(
        'The instruction is the agent’s persona. The working rules below are sent before it.'
      )
    ).toBeInTheDocument();
  });

  test('turning a switch on or off changes harness_prompt by exactly one sentence', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-cite'));
    const off = promptOf(latest.graph);
    expect(off).toBe(RULES.replace(` ${sentence('cite')}`, ''));

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-cite'));
    expect(promptOf(latest.graph)).toBe(RULES);

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-stop'));
    expect(promptOf(latest.graph)).toBe(
      RULES.replace(`${sentence('stop')} `, '')
    );
  });

  test('a rule that needs web search is disabled while web search is off', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tools-toggle'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tool-web'));

    expect(configOf(latest.graph, 'tools').tools).not.toContain('web_search');
    const rule = screen.getByTestId('agent-steps-llm-agent-rule-web');
    expect(rule).toBeDisabled();
    expect(rule).toHaveAttribute('aria-checked', 'false');
    expect(
      within(
        screen.getByTestId('agent-steps-llm-agent-rule-row-web')
      ).getByText('Turn on Web search in Tools to use this')
    ).toBeInTheDocument();
    // Its sentence went with the tool.
    expect(promptOf(latest.graph)).not.toContain(sentence('web'));

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tool-web'));
    expect(rule).toBeEnabled();
    expect(
      within(
        screen.getByTestId('agent-steps-llm-agent-rule-row-web')
      ).getByText('Uses Web search')
    ).toBeInTheDocument();
    fireEvent.click(rule);
    expect(promptOf(latest.graph)).toBe(RULES);
  });

  test('"View as text" shows the saved harness_prompt, strikes the off rules and marks the hovered one', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-view-text'));
    expect(shownText()).toBe(RULES);
    const body = screen.getByTestId('agent-steps-llm-agent-rules-text-body');
    expect(body.querySelector('del')).toHaveTextContent(sentence('helpers'));
    expect(body.querySelector('[data-ghost="runtime"]')).toHaveTextContent(
      '[Added by the runtime each round] This is round n of 40.'
    );

    fireEvent.mouseEnter(
      screen.getByTestId('agent-steps-llm-agent-rule-row-web')
    );
    expect(body.querySelector('[data-rule="web"]')!.className).toMatch(
      /hoveredRule/
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-todos'));
    expect(shownText()).toBe(promptOf(latest.graph));
    expect(
      Array.from(body.querySelectorAll('del')).map(d => d.textContent)
    ).toEqual([sentence('todos'), sentence('helpers')]);
    expect(
      screen.getByTestId('agent-steps-llm-agent-view-text')
    ).toHaveTextContent('Hide text');
  });

  test('a custom rule is kept as typed, and Reset to recommended leaves it', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-view-text'));
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom')
    );
    fireEvent.change(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom-input'),
      { target: { value: 'Answer in British English.' } }
    );
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom-add')
    );
    expect(promptOf(latest.graph)).toBe(
      `${RULES}\n\nAnswer in British English.`
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-stop'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-reset-rules'));
    // Helpers is off, so its rule stays off.
    expect(promptOf(latest.graph)).toBe(
      `${RULES}\n\nAnswer in British English.`
    );
  });

  test("tool switches on a non-answering step save that step's tools list", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    expect(screen.getByText('Tools this step may call')).toBeInTheDocument();
    expect(screen.queryByText('How it works')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-tool-chip-similarity')
    );
    expect(configOf(latest.graph, 'classify').tools).toEqual(['similarity']);
    expect(configOf(latest.graph, 'tools')).toEqual(configOf(agent(), 'tools'));

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-tools-toggle')
    );
    fireEvent.click(screen.getByTestId('agent-steps-llm-classify-tool-web'));
    expect(configOf(latest.graph, 'classify').tools).toEqual([
      'similarity',
      'web_search',
    ]);
    fireEvent.change(screen.getByTestId('agent-steps-llm-classify-searches'), {
      target: { value: '2' },
    });
    expect(configOf(latest.graph, 'classify').maxWebSearches).toBe(2);
    expect(
      screen.getByTestId('agent-steps-llm-classify-loop')
    ).toBeInTheDocument();
  });

  test('a routing step says why it has no tools', () => {
    const graph = agent();
    graph.edges = JSON.stringify({
      edges: [{ from: 'tools', to: 'agent' }],
      conditional_edges: [
        {
          from: 'classify',
          condition_key: 'intent',
          condition_type: 'value',
          routes: { billing: 'agent', __default__: 'agent' },
        },
        JSON.parse(agent().edges).conditional_edges[0],
      ],
    });
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    expect(
      screen.getByTestId('agent-steps-llm-classify-tools-blocked')
    ).toHaveTextContent('A step that routes by a value can’t call tools.');
  });
});

describe('the editor', () => {
  test('the loop box shows the agent’s Max rounds and follows it, and the text docks on the right', () => {
    render(<AgentEditor graph={agent()} onSave={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-agent'));
    const loop = screen.getByTestId('agent-editor-steps-llm-agent-loop');
    expect(loop).toHaveTextContent('up to 40 rounds');
    expect(loop).toHaveTextContent('round n of 40');

    fireEvent.change(screen.getByTestId('agent-editor-max-rounds'), {
      target: { value: '12' },
    });
    expect(loop).toHaveTextContent('up to 12 rounds');
    expect(loop).toHaveTextContent('round n of 12');

    const dock = screen.getByTestId('agent-editor-dock');
    expect(dock).toBeEmptyDOMElement();
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-view-text')
    );
    expect(
      within(dock).getByTestId('agent-editor-steps-llm-agent-rules-text')
    ).toHaveTextContent('Working rules · text');
    expect(
      within(dock).getByText(/This is round n of 12\./)
    ).toBeInTheDocument();
  });

  test('a switch makes the draft dirty and Save sends the changed rules', () => {
    const onSave = jest.fn();
    render(<AgentEditor graph={agent()} onSave={onSave} />);
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-agent'));
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-rule-helpers')
    );
    // Helpers is off: the rule can't go on.
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-rule-fail')
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const saved = onSave.mock.calls[0][0] as AgentGraph;
    expect(promptOf(saved)).toBe(RULES.replace(` ${sentence('fail')}`, ''));
  });
});
