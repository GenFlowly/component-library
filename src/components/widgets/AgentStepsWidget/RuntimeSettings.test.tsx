import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import { HelperLibrary } from './helperLibrary';
import { setToolLimit, toolLimit } from './stepTools';
import { makeAnsweringStep } from './answeringStep';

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

/** Classify (its own web search) → Agent (answers; tool loop through Tools) → End. */
const agent = (
  agentConfig: Record<string, unknown> = {},
  toolsConfig: Record<string, unknown> = { tools: ['web_search'] }
): AgentGraph => ({
  name: 'Support',
  entryPoint: 'classify',
  maxIterations: 20,
  edges: JSON.stringify({
    edges: [{ from: 'tools', to: 'agent' }],
    conditional_edges: [
      {
        from: 'classify',
        condition_key: 'tool_calls',
        condition_type: 'tool_route',
        routes: { builtin: 'ctools', caller: 'agent', none: 'agent' },
      },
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
      config: JSON.stringify({ output_key: 'intent', tools: ['web_search'] }),
    },
    {
      nodeId: 'ctools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools 2',
      config: '{"tools":[]}',
    },
    {
      nodeId: 'agent',
      nodeType: 'GENERATION',
      name: 'Agent',
      config: JSON.stringify({
        output_key: 'generated_response',
        ...agentConfig,
      }),
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: JSON.stringify(toolsConfig),
    },
  ],
});

const library: HelperLibrary = {
  helpers: [
    {
      id: 'h-research',
      name: 'Researcher',
      description: 'Looks things up.',
      tools: ['web_search'],
      builtIn: false,
      usedBy: [],
    },
  ],
  vendors: [],
  onSave: jest.fn(),
  onDelete: jest.fn(),
};

function Harness({
  initial,
  latest,
  ...props
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
} & Partial<React.ComponentProps<typeof AgentSteps>>) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
      {...props}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);

type Tab = 'instruction' | 'prompt' | 'tools' | 'response' | 'rules';
const field = (step: string, name: string) =>
  screen.getByTestId(`agent-steps-llm-${step}-${name}`);

function open(
  step: string,
  tab?: Tab,
  initial = agent(),
  props: Partial<React.ComponentProps<typeof AgentSteps>> = {}
) {
  const latest: { graph?: AgentGraph } = {};
  render(<Harness initial={initial} latest={latest} {...props} />);
  fireEvent.click(screen.getByTestId(`agent-steps-toggle-${step}`));
  if (tab)
    fireEvent.click(screen.getByTestId(`agent-steps-llm-${step}-tab-${tab}`));
  return latest;
}

/** Types into a number field as a person would: focus, the text, then leaving it. */
function type(input: HTMLElement, value: string, leave = true) {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  if (leave) fireEvent.blur(input);
}

describe('the round cap', () => {
  test('the loop line’s field writes max_rounds, from 1 to 100; clearing it takes the agent’s', () => {
    const latest = open('agent');
    const cap = field('agent', 'max-rounds');
    type(cap, '12');
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(12);
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'up to 12 rounds'
    );
    expect(field('agent', 'loop')).toHaveTextContent('round n of 12');

    type(cap, '150', false);
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(12);
    fireEvent.blur(cap);
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(100);
    expect(cap).toHaveValue(100);

    type(cap, '0');
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(1);
    type(cap, '2.5', false);
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(1);
    fireEvent.blur(cap);
    expect(configOf(latest.graph, 'agent').max_rounds).toBe(3);

    type(cap, '');
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty('max_rounds');
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'up to 20 rounds'
    );
    expect(
      screen.getByTestId('agent-steps-llm-agent-max-rounds-info-icon')
    ).toHaveAccessibleName(expect.stringContaining('Max rounds (20)'));
  });

  test('a cap of one round reads in the singular on the loop line and the summary', () => {
    open('agent', undefined, agent({ max_rounds: 1 }));
    const loop = field('agent', 'loop');
    expect(within(loop).getByText('round')).toBeInTheDocument();
    expect(within(loop).queryByText('rounds')).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      /up to 1 round$/
    );
    type(field('agent', 'max-rounds'), '2');
    expect(within(loop).getByText('rounds')).toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      /up to 2 rounds$/
    );
  });

  test('a stored cap shows, and leaving its field untouched changes nothing', () => {
    const latest = open('agent', undefined, agent({ max_rounds: 150 }));
    const cap = field('agent', 'max-rounds');
    expect(cap).toHaveValue(150);
    fireEvent.focus(cap);
    fireEvent.blur(cap);
    expect(latest.graph).toBeUndefined();
  });
});

describe('the answering step’s budgets', () => {
  test('Token budget per turn writes max_turn_tokens, 0 to 2,000,000', () => {
    const latest = open('agent');
    const budget = field('agent', 'turn-tokens');
    type(budget, '120000');
    expect(configOf(latest.graph, 'agent').max_turn_tokens).toBe(120000);
    type(budget, '0');
    expect(configOf(latest.graph, 'agent').max_turn_tokens).toBe(0);
    type(budget, '3000000');
    expect(configOf(latest.graph, 'agent').max_turn_tokens).toBe(2000000);
    type(budget, '');
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty(
      'max_turn_tokens'
    );
  });

  test('Summarize after writes compaction_threshold_tokens, 1,000 to 1,000,000', () => {
    const latest = open('agent');
    const after = field('agent', 'compact-after');
    expect(after).toHaveAttribute('placeholder', '40000');
    type(after, '500', false);
    expect(latest.graph).toBeUndefined();
    fireEvent.blur(after);
    expect(configOf(latest.graph, 'agent').compaction_threshold_tokens).toBe(
      1000
    );
    type(after, '60000');
    expect(configOf(latest.graph, 'agent').compaction_threshold_tokens).toBe(
      60000
    );
    type(after, '');
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty(
      'compaction_threshold_tokens'
    );
  });

  test('Summarize with takes a model name while the step has no vendor', () => {
    const latest = open('agent');
    fireEvent.change(field('agent', 'compact-model'), {
      target: { value: 'gpt-5.4-nano' },
    });
    expect(configOf(latest.graph, 'agent').compaction_model).toBe(
      'gpt-5.4-nano'
    );
    fireEvent.change(field('agent', 'compact-model'), {
      target: { value: '' },
    });
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty(
      'compaction_model'
    );
  });

  test('with a vendor on the step, Summarize with lists its models', async () => {
    const getModelsForVendor = jest.fn(() =>
      Promise.resolve(['gpt-5.4-nano', 'gpt-5.4'])
    );
    const latest = open(
      'agent',
      undefined,
      agent({
        model_preference: { vendor: 'OPENAI', model: 'gpt-5.4' },
        compaction_model: 'gpt-4o-old',
      }),
      { getModelsForVendor }
    );
    await act(async () => {});
    expect(getModelsForVendor).toHaveBeenCalledWith('OPENAI');
    const select = field('agent', 'compact-model');
    expect(select.tagName).toBe('SELECT');
    expect(select).toHaveValue('gpt-4o-old');
    expect(
      Array.from((select as HTMLSelectElement).options).map(o => o.value)
    ).toEqual(['', 'gpt-4o-old', 'gpt-5.4-nano', 'gpt-5.4']);
    fireEvent.change(select, { target: { value: 'gpt-5.4-nano' } });
    expect(configOf(latest.graph, 'agent').compaction_model).toBe(
      'gpt-5.4-nano'
    );
    fireEvent.change(select, { target: { value: '' } });
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty(
      'compaction_model'
    );
  });

  test('a step that doesn’t answer has no budgets', () => {
    open('classify');
    expect(field('classify', 'loop')).toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-steps-llm-classify-budgets')
    ).not.toBeInTheDocument();
  });
});

describe('Temperature', () => {
  test('the exact value sits beside the presets, from 0 to 2', () => {
    const latest = open('classify', 'instruction');
    const exact = field('classify', 'temperature');
    type(exact, '0.35');
    expect(configOf(latest.graph, 'classify').temperature).toBe(0.35);
    expect(field('classify', 'creativity')).toHaveValue('custom');
    expect(
      screen.getByTestId('agent-steps-summary-classify')
    ).toHaveTextContent('creativity 0.35');

    type(exact, '3', false);
    expect(configOf(latest.graph, 'classify').temperature).toBe(0.35);
    fireEvent.blur(exact);
    expect(configOf(latest.graph, 'classify').temperature).toBe(2);

    fireEvent.change(field('classify', 'creativity'), {
      target: { value: 'low' },
    });
    expect(configOf(latest.graph, 'classify').temperature).toBe(0.2);
    expect(exact).toHaveValue(0.2);

    type(exact, '');
    expect(configOf(latest.graph, 'classify')).not.toHaveProperty(
      'temperature'
    );
    expect(field('classify', 'creativity')).toHaveValue('default');
  });
});

describe('Runs as a helper', () => {
  test('picks a helper of the library, says so in the digest, and None removes it', () => {
    const latest = open('classify', 'instruction', agent(), {
      helperLibrary: library,
    });
    const helper = field('classify', 'helper');
    expect(helper).toHaveValue('');
    fireEvent.change(helper, { target: { value: 'h-research' } });
    expect(configOf(latest.graph, 'classify').helper).toBe('h-research');
    expect(field('classify', 'digest')).toHaveTextContent('runs as Researcher');
    fireEvent.change(helper, { target: { value: '' } });
    expect(configOf(latest.graph, 'classify')).not.toHaveProperty('helper');
  });

  test('a helper the library doesn’t have shows as not available', () => {
    const graph = agent();
    graph.nodes[0].config = JSON.stringify({
      ...JSON.parse(graph.nodes[0].config),
      helper: 'h-gone',
    });
    open('classify', 'instruction', graph, { helperLibrary: library });
    expect(field('classify', 'helper')).toHaveValue('h-gone');
    expect(
      screen.getByTestId('agent-steps-llm-classify-helper-option-h-gone')
    ).toHaveTextContent('Not available (h-gone)');
  });

  test('without the library there is no helper to pick', () => {
    open('classify', 'instruction');
    expect(
      screen.queryByTestId('agent-steps-llm-classify-helper')
    ).not.toBeInTheDocument();
  });
});

describe('the tool limits', () => {
  test('the answering step keeps them on its loop’s Tools step', () => {
    const latest = open('agent', 'tools');
    const cap = field('agent', 'search-cap');
    expect(cap).toHaveAttribute('placeholder', '5');
    type(cap, '8');
    expect(configOf(latest.graph, 'tools').max_web_searches_hard).toBe(8);
    expect(
      screen.getByTestId('agent-steps-llm-agent-searches-info-icon')
    ).toHaveAccessibleName(expect.stringContaining('up to 8.'));
    type(cap, '25');
    expect(configOf(latest.graph, 'tools').max_web_searches_hard).toBe(20);
    type(cap, '');
    expect(configOf(latest.graph, 'tools')).not.toHaveProperty(
      'max_web_searches_hard'
    );

    const chars = field('agent', 'result-chars');
    expect(chars).toHaveAttribute('placeholder', '8000');
    type(chars, '12000');
    expect(configOf(latest.graph, 'tools').max_tool_result_chars).toBe(12000);
    type(chars, '100');
    expect(configOf(latest.graph, 'tools').max_tool_result_chars).toBe(500);
    type(chars, '900000');
    expect(configOf(latest.graph, 'tools').max_tool_result_chars).toBe(200000);
    type(chars, '');
    expect(configOf(latest.graph, 'tools')).toEqual({ tools: ['web_search'] });
    expect(configOf(latest.graph, 'agent')).toEqual({
      output_key: 'generated_response',
    });
  });

  test('a step with its own tools keeps them on the step', () => {
    const latest = open('classify', 'tools');
    type(field('classify', 'search-cap'), '3');
    type(field('classify', 'result-chars'), '4000');
    expect(configOf(latest.graph, 'classify')).toEqual({
      output_key: 'intent',
      tools: ['web_search'],
      maxWebSearchesHard: 3,
      maxToolResultChars: 4000,
    });
    expect(configOf(latest.graph, 'ctools')).toEqual({ tools: [] });
  });

  test('a step with no tool on has no result limit to set', () => {
    open('agent', 'tools', agent({}, { tools: [] }));
    expect(
      screen.queryByTestId('agent-steps-llm-agent-result-chars')
    ).not.toBeInTheDocument();
  });

  test('the model sets nothing out of range and removes what is cleared', () => {
    const graph = agent();
    expect(setToolLimit(graph, 'agent', 'searchCap', 21)).toBe(graph);
    expect(setToolLimit(graph, 'agent', 'resultChars', 499)).toBe(graph);
    expect(setToolLimit(graph, 'agent', 'resultChars', 1000.5)).toBe(graph);
    const set = setToolLimit(graph, 'classify', 'searchCap', 1);
    expect(toolLimit(set, 'classify', 'searchCap')).toBe(1);
    expect(
      configOf(
        setToolLimit(set, 'classify', 'searchCap', undefined),
        'classify'
      )
    ).not.toHaveProperty('maxWebSearchesHard');
  });
});

describe('Answers the person', () => {
  /** Draft → Review (answers, reads the draft) → Notify (reads the answer) → End. */
  const chain = (): AgentGraph => ({
    name: 'Chain',
    entryPoint: 'draft',
    maxIterations: 10,
    edges: JSON.stringify({
      edges: [
        { from: 'draft', to: 'review' },
        { from: 'review', to: 'notify' },
        { from: 'notify', to: END_NODE_ID },
      ],
      conditional_edges: [],
    }),
    nodes: [
      {
        nodeId: 'draft',
        nodeType: 'GENERATION',
        name: 'Draft',
        config: JSON.stringify({ output_key: 'draft' }),
      },
      {
        nodeId: 'review',
        nodeType: 'GENERATION',
        name: 'Review',
        config: JSON.stringify({
          input_template: 'Check {draft}',
          output_key: 'generated_response',
        }),
      },
      {
        nodeId: 'notify',
        nodeType: 'GENERATION',
        name: 'Notify',
        config: JSON.stringify({
          input_template: 'Tell {generated_response}',
          output_key: 'note',
        }),
      },
    ],
  });

  test('moves the answer to the step, and the step that answered keeps its response under its own name', () => {
    const { graph, renames } = makeAnsweringStep(chain(), 'draft');
    expect(configOf(graph, 'draft')).toEqual({
      output_key: 'generated_response',
    });
    expect(configOf(graph, 'review')).toEqual({
      input_template: 'Check {generated_response}',
      output_key: 'review',
    });
    expect(configOf(graph, 'notify')).toEqual({
      input_template: 'Tell {review}',
      output_key: 'note',
    });
    expect(renames).toEqual([
      { from: 'generated_response', to: 'review' },
      { from: 'draft', to: 'generated_response' },
    ]);
    expect(makeAnsweringStep(graph, 'draft').graph).toBe(graph);
  });

  test('the step that answered keeps its tools as its own list, and its loop goes on', () => {
    const before = agent(
      {},
      { tools: ['web_search'], ask_before: ['web_search'] }
    );
    const { graph } = makeAnsweringStep(before, 'classify');
    expect(configOf(graph, 'agent')).toEqual({
      output_key: 'agent',
      tools: ['web_search'],
      ask_before: ['web_search'],
    });
    expect(configOf(graph, 'classify').output_key).toBe('generated_response');
    const routes = (from: string) =>
      parseEdgesJson(graph.edges).conditional_edges.find(c => c.from === from)
        ?.routes;
    expect(routes('classify')).toEqual({
      builtin: 'ctools',
      caller: END_NODE_ID,
      none: 'agent',
    });
    expect(routes('agent')).toEqual({
      builtin: 'tools',
      caller: END_NODE_ID,
      none: END_NODE_ID,
    });
  });

  test('a step in another route lane keeps its answer', () => {
    const lanes: AgentGraph = {
      name: 'Lanes',
      entryPoint: 'classify',
      maxIterations: 10,
      edges: JSON.stringify({
        edges: [
          { from: 'billing', to: END_NODE_ID },
          { from: 'general', to: END_NODE_ID },
        ],
        conditional_edges: [
          {
            from: 'classify',
            condition_key: 'intent',
            condition_type: 'value',
            routes: { billing: 'billing', __default__: 'general' },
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
          nodeId: 'billing',
          nodeType: 'GENERATION',
          name: 'Billing',
          config: '{"output_key":"generated_response"}',
        },
        {
          nodeId: 'general',
          nodeType: 'GENERATION',
          name: 'General',
          config: '{"output_key":"general"}',
        },
      ],
    };
    const { graph } = makeAnsweringStep(lanes, 'general');
    expect(configOf(graph, 'general').output_key).toBe('generated_response');
    expect(configOf(graph, 'billing').output_key).toBe('generated_response');
    // The step before both lanes answering takes the answer from both.
    const first = makeAnsweringStep(graph, 'classify').graph;
    expect(configOf(first, 'billing').output_key).toBe('billing');
    expect(configOf(first, 'general').output_key).toBe('general');
  });

  test('the Response tab’s switch makes the step answer; the answering step’s is on and fixed', () => {
    const latest = open('draft', 'response', chain());
    const answers = field('draft', 'answers');
    expect(answers).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(answers);
    expect(configOf(latest.graph, 'draft').output_key).toBe(
      'generated_response'
    );
    expect(configOf(latest.graph, 'review').output_key).toBe('review');
    expect(field('draft', 'answers')).toHaveAttribute('aria-checked', 'true');
    expect(field('draft', 'answers')).toBeDisabled();
    expect(field('draft', 'answer-note')).toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-summary-review')).toHaveTextContent(
      'Platform default'
    );
  });

  test('a step inside a flow step has no switch', () => {
    const graph: AgentGraph = {
      name: 'Each',
      entryPoint: 'each',
      maxIterations: 10,
      edges: JSON.stringify({
        edges: [{ from: 'each', to: END_NODE_ID }],
        conditional_edges: [],
      }),
      nodes: [
        {
          nodeId: 'each',
          nodeType: 'FOR_EACH',
          name: 'Each',
          config: '{"items":[1],"steps":["check"],"saves":"checks"}',
        },
        {
          nodeId: 'check',
          nodeType: 'GENERATION',
          name: 'Check',
          config: '{"output_key":"verdict"}',
        },
      ],
    };
    render(<Harness initial={graph} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-each'));
    fireEvent.click(screen.getByTestId('agent-steps-toggle-check'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-check-tab-response'));
    expect(
      screen.queryByTestId('agent-steps-llm-check-answers')
    ).not.toBeInTheDocument();
  });
});

describe('a stored agent', () => {
  test('opening every tab of its steps changes nothing', () => {
    const latest = open(
      'agent',
      undefined,
      agent(
        {
          max_rounds: 8,
          max_turn_tokens: 50000,
          compaction_threshold_tokens: 30000,
          compaction_model: 'gpt-5.4-nano',
          temperature: 0.4,
          helper: 'h-research',
        },
        { tools: ['web_search'], max_web_searches_hard: 4 }
      ),
      { helperLibrary: library }
    );
    (['instruction', 'prompt', 'tools', 'response', 'rules'] as Tab[]).forEach(
      tab =>
        fireEvent.click(screen.getByTestId(`agent-steps-llm-agent-tab-${tab}`))
    );
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tab-tools'));
    expect(field('agent', 'search-cap')).toHaveValue(4);
    expect(field('agent', 'result-chars')).toHaveValue(null);
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-tab-instruction')
    );
    expect(field('agent', 'temperature')).toHaveValue(0.4);
    expect(field('agent', 'helper')).toHaveValue('h-research');
    expect(field('agent', 'max-rounds')).toHaveValue(8);
    expect(field('agent', 'turn-tokens')).toHaveValue(50000);
    expect(field('agent', 'compact-after')).toHaveValue(30000);
    expect(field('agent', 'compact-model')).toHaveValue('gpt-5.4-nano');
    expect(latest.graph).toBeUndefined();
  });
});
