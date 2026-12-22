import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        readOnly={props.readOnly}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          props.onChange(e.target.value)
        }
      />
    );
  },
}));

const agent = (): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent-1-forked',
  entryPoint: 'mem',
  maxIterations: 40,
  edges: JSON.stringify({
    edges: [
      { from: 'mem', to: 'agent' },
      { from: 'tools', to: 'agent' },
    ],
    conditional_edges: [
      {
        from: 'agent',
        condition_key: 'tool_route',
        condition_type: 'tool_route',
        routes: { builtin: 'tools', caller: END_NODE_ID, none: END_NODE_ID },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'mem',
      nodeType: 'MEMORY',
      name: 'Memory',
      config: '{"max_memories":20,"recall_top_k":10}',
    },
    {
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        tools: ['web_search', 'a', 'b', 'c', 'd'],
        subagents: [{ name: 'x' }, { name: 'y' }, { name: 'z' }],
      }),
    },
    { nodeId: 'tools', nodeType: 'TOOL_EXECUTOR', name: 'Tools', config: '{}' },
  ],
});

const routed = (): AgentGraph => ({
  name: 'Router',
  entryPoint: 'classify',
  maxIterations: 25,
  edges: JSON.stringify({
    edges: [
      { from: 'b', to: END_NODE_ID },
      { from: 'g', to: END_NODE_ID },
    ],
    conditional_edges: [
      {
        from: 'classify',
        condition_key: 'intent',
        condition_type: 'value',
        routes: { billing: 'b', __default__: 'g' },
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
    { nodeId: 'b', nodeType: 'GENERATION', name: 'Billing', config: '{}' },
    { nodeId: 'g', nodeType: 'GENERATION', name: 'General', config: '{}' },
  ],
});

/** AgentSteps holding its graph, like the editor does; the latest graph is in `latest`. */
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

const edges = (graph: AgentGraph) => JSON.parse(graph.edges);

describe('AgentSteps', () => {
  test('the person’s message is renamed at Start; the default name stores nothing', () => {
    const onChange = jest.fn();
    const { rerender } = render(
      <AgentSteps graph={agent()} onChange={onChange} />
    );
    const name = screen.getByTestId('agent-steps-start-name');
    fireEvent.change(name, { target: { value: '  User   question ' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.blur(name);
    expect(onChange).toHaveBeenCalledTimes(1);
    const renamed: AgentGraph = onChange.mock.calls[0][0];
    expect(renamed.inputName).toBe('User question');

    rerender(<AgentSteps graph={renamed} onChange={onChange} />);
    const again = screen.getByTestId('agent-steps-start-name');
    expect(again).toHaveValue('User question');
    fireEvent.change(again, { target: { value: ' ' } });
    fireEvent.blur(again);
    expect(again).toHaveValue('User question');
    expect(onChange).toHaveBeenCalledTimes(1);

    fireEvent.change(again, { target: { value: 'Prompt' } });
    fireEvent.blur(again);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect('inputName' in onChange.mock.calls[1][0]).toBe(false);
  });

  test('the person’s message reads the agent’s name wherever a step is offered it', () => {
    const readableKeys = {
      agent: [
        { key: 'original_query', label: 'Prompt', sourceType: 'BUILTIN' },
        { key: 'current_date', label: 'Today’s date', sourceType: 'BUILTIN' },
      ],
    };
    const graph = { ...agent(), inputName: 'User question' };
    const { unmount } = render(
      <AgentSteps
        graph={graph}
        onChange={jest.fn()}
        readableKeys={readableKeys}
      />
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-reads-picker-toggle')
    );
    expect(
      screen.getByTestId('agent-steps-llm-agent-reads-pick-original_query')
    ).toHaveTextContent('User question');
    unmount();

    render(<AgentSteps graph={graph} onChange={jest.fn()} readOnly />);
    expect(screen.getByTestId('agent-steps-start-name')).toHaveTextContent(
      'User question'
    );
    expect(
      screen.queryByRole('textbox', { name: 'Name of the person’s message' })
    ).not.toBeInTheDocument();
  });

  test('reads Start, a card per step with its summary, then End', () => {
    render(<AgentSteps graph={agent()} onChange={jest.fn()} />);
    expect(screen.getByText('START')).toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-start-name')).toHaveValue('Prompt');
    expect(screen.getByTestId('agent-steps-summary-mem')).toHaveTextContent(
      '20 core memories · recalls up to 10 related'
    );
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'Platform default · 5 tools · 3 helpers · up to 40 rounds'
    );
    expect(
      screen.queryByTestId('agent-steps-step-tools')
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('The response goes back to the chat')
    ).toBeInTheDocument();
    // Start, after Memory, after Agent
    expect(
      screen.getAllByRole('button', { name: '+ Add a step' })
    ).toHaveLength(3);
  });

  test('one round and one core memory read in the singular', () => {
    const graph = { ...agent(), maxIterations: 1 };
    graph.nodes[0] = {
      ...graph.nodes[0],
      config: '{"max_memories":1,"recall_top_k":10}',
    };
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-steps-summary-mem')).toHaveTextContent(
      /^1 core memory · recalls up to 10 related$/
    );
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      /^Platform default · 5 tools · 3 helpers · up to 1 round$/
    );
  });

  test("an LLM step's tools and helpers come from its tool loop when it lists none", () => {
    const graph = agent();
    graph.nodes[1] = { ...graph.nodes[1], config: '{"model":"gpt-5.4-nano"}' };
    graph.nodes[2] = {
      ...graph.nodes[2],
      config: JSON.stringify({
        tools: ['web_search', 'fetch_url'],
        subagents: [{ name: 'critic' }],
      }),
    };
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'gpt-5.4-nano · 2 tools · 1 helper · up to 40 rounds'
    );
  });

  test("an LLM step's library helpers count in its summary", () => {
    const graph = agent();
    graph.nodes[1] = {
      ...graph.nodes[1],
      config: JSON.stringify({
        model: 'gpt-5.4-nano',
        helperIds: ['HLP_GENERAL', 'HLP1', 'HLP1'],
      }),
    };
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      '2 helpers'
    );
  });

  test('a step takes its type accent; an unknown type reads as an error', () => {
    const graph = agent();
    graph.nodes[0] = { ...graph.nodes[0], nodeType: 'RETRIEVAL' };
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-steps-step-agent')).toHaveStyle({
      '--step-color': 'var(--color-accent-violet)',
    });
    expect(screen.getByTestId('agent-steps-summary-mem')).toHaveTextContent(
      'Unknown step type: RETRIEVAL'
    );
  });

  test('Add a step offers Steps and Flow', () => {
    render(<AgentSteps graph={agent()} onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-mem'));
    const menu = screen.getByTestId('agent-steps-add-mem-menu');
    expect(within(menu).getByText('Steps')).toBeInTheDocument();
    expect(within(menu).getByText('Flow')).toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-add-mem-GENERATION')).toBeEnabled();
    expect(screen.getByTestId('agent-steps-add-mem-APPROVAL')).toBeEnabled();
    expect(
      screen.queryByTestId('agent-steps-add-mem-HUMAN_INPUT')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-add-mem-LOOP')).toBeEnabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByTestId('agent-steps-add-mem-menu')
    ).not.toBeInTheDocument();
  });

  test('adding a step updates the graph JSON and opens the new step', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-mem'));
    fireEvent.click(screen.getByTestId('agent-steps-add-mem-MEMORY'));
    const graph = latest.graph!;
    expect(graph.nodes.map(n => [n.nodeId, n.nodeType, n.name])).toContainEqual(
      ['new-1', 'MEMORY', 'Memory 2']
    );
    expect(edges(graph).edges).toEqual([
      { from: 'mem', to: 'new-1' },
      { from: 'tools', to: 'agent' },
      { from: 'new-1', to: 'agent' },
    ]);
    expect(screen.getByTestId('agent-steps-toggle-new-1')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByTestId('agent-steps-name-new-1')).toHaveValue(
      'Memory 2'
    );
  });

  test('opening a step leaves the others open', () => {
    render(<Harness initial={agent()} latest={{}} />);
    const toggle = (id: string) =>
      screen.getByTestId(`agent-steps-toggle-${id}`);
    fireEvent.click(toggle('mem'));
    fireEvent.click(toggle('agent'));
    expect(toggle('mem')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('agent')).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle('agent'));
    expect(toggle('agent')).toHaveAttribute('aria-expanded', 'false');
    expect(toggle('mem')).toHaveAttribute('aria-expanded', 'true');
  });

  test("a step's settings have no routing or delete button: the trash icon deletes it", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    for (const id of ['mem', 'agent']) {
      fireEvent.click(screen.getByTestId(`agent-steps-toggle-${id}`));
      expect(screen.queryByText('Conditional routing')).not.toBeInTheDocument();
      expect(screen.queryByText('Delete node')).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('agent-steps-settings-delete')
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId(`agent-steps-toggle-${id}`));
    }
    fireEvent.click(screen.getByTestId('agent-steps-remove-mem'));
    expect(latest.graph!.nodes.some(n => n.nodeId === 'mem')).toBe(false);
  });

  test('the chevron is the button that opens and closes a step; the header opens it too', () => {
    render(<Harness initial={agent()} latest={{}} />);
    const toggle = screen.getByTestId('agent-steps-toggle-mem');
    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle).toHaveAccessibleName('Edit Memory');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Close Memory');
    fireEvent.click(screen.getByTestId('agent-steps-summary-mem'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test("selecting a step's header text doesn't open or close it", () => {
    render(<Harness initial={agent()} latest={{}} />);
    const toggle = screen.getByTestId('agent-steps-toggle-mem');
    const summary = screen.getByTestId('agent-steps-summary-mem');
    const selection = jest.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: summary.firstChild,
    } as unknown as Selection);
    try {
      fireEvent.click(summary);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
    } finally {
      selection.mockRestore();
    }
    fireEvent.click(summary);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  test("an open step's name is edited in its header", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-mem'));
    const name = screen.getByTestId('agent-steps-name-mem');
    expect(name).toHaveValue('Memory');
    fireEvent.click(name);
    expect(screen.getByTestId('agent-steps-toggle-mem')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    fireEvent.change(name, { target: { value: '  Recall  ' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.blur(name);
    expect(latest.graph!.nodes[0].name).toBe('Recall');
    expect(screen.getByTestId('agent-steps-name-mem')).toHaveValue('Recall');
  });

  test('Escape or a blank name puts the old name back', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-mem'));
    const name = screen.getByTestId('agent-steps-name-mem');
    fireEvent.change(name, { target: { value: 'Recall' } });
    fireEvent.keyDown(name, { key: 'Escape' });
    fireEvent.blur(name);
    expect(name).toHaveValue('Memory');
    fireEvent.change(name, { target: { value: '   ' } });
    fireEvent.blur(name);
    expect(name).toHaveValue('Memory');
    expect(latest.graph).toBeUndefined();
  });

  test('a closed step shows its name as text', () => {
    render(<Harness initial={agent()} latest={{}} />);
    expect(
      screen.queryByTestId('agent-steps-name-mem')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-step-mem')).toHaveTextContent(
      'Memory'
    );
  });

  test('a new step opens next to the steps already open', () => {
    render(<Harness initial={agent()} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    fireEvent.click(screen.getByTestId('agent-steps-add-mem'));
    fireEvent.click(screen.getByTestId('agent-steps-add-mem-MEMORY'));
    expect(screen.getByTestId('agent-steps-toggle-new-1')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    expect(screen.getByTestId('agent-steps-toggle-agent')).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  test('a second step of a type gets a numbered name', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-start'));
    fireEvent.click(screen.getByTestId('agent-steps-add-start-MEMORY'));
    expect(latest.graph!.entryPoint).toBe('new-1');
    expect(latest.graph!.nodes.find(n => n.nodeId === 'new-1')!.name).toBe(
      'Memory 2'
    );
  });

  test('removing a step re-links the graph', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-remove-mem'));
    expect(latest.graph!.entryPoint).toBe('agent');
    expect(latest.graph!.nodes.map(n => n.nodeId)).toEqual(['agent', 'tools']);
    expect(
      screen.queryByTestId('agent-steps-step-mem')
    ).not.toBeInTheDocument();
  });

  test('reordering moves a step and keeps the tool loop', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    expect(screen.getByTestId('agent-steps-up-mem')).toBeDisabled();
    fireEvent.click(screen.getByTestId('agent-steps-down-mem'));
    expect(latest.graph!.entryPoint).toBe('agent');
    expect(edges(latest.graph!).conditional_edges[0].routes).toEqual({
      builtin: 'tools',
      caller: END_NODE_ID,
      none: 'mem',
    });
    const cards = screen.getAllByTestId(/^agent-steps-step-/);
    expect(cards.map(c => c.getAttribute('data-testid'))).toEqual([
      'agent-steps-step-agent',
      'agent-steps-step-mem',
    ]);
  });

  test('editing a step in its card renames it in the graph', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-mem'));
    expect(
      screen.queryByTestId('agent-steps-settings-set-entry')
    ).not.toBeInTheDocument();
    const name = screen.getByTestId('agent-steps-name-mem');
    fireEvent.change(name, { target: { value: 'Recall' } });
    fireEvent.blur(name);
    expect(latest.graph!.nodes[0].name).toBe('Recall');
    expect(screen.getByTestId('agent-steps-step-mem')).toHaveTextContent(
      'Recall'
    );
  });

  test('conditional edges render as route lanes; the default route is its own lane', () => {
    render(<AgentSteps graph={routed()} onChange={jest.fn()} />);
    const route = screen.getByTestId('agent-steps-route-classify');
    expect(route).toHaveTextContent('Route by');
    // The key is a tag with its name, never the raw key in braces.
    expect(
      screen.getByTestId('agent-steps-route-key-classify')
    ).toHaveTextContent('Intent');
    expect(route).not.toHaveTextContent('{intent}');
    const billing = screen.getByTestId('agent-steps-lane-classify-billing');
    const fallback = screen.getByTestId(
      'agent-steps-lane-classify-__default__'
    );
    expect(billing).toHaveTextContent('If Intent is billing');
    expect(within(billing).getByText('billing')).toBeInTheDocument();
    expect(within(billing).getByText('Billing')).toBeInTheDocument();
    expect(within(fallback).getByText('Default')).toBeInTheDocument();
    expect(within(fallback).getByText('General')).toBeInTheDocument();
    expect(within(fallback).getByText('Ends the run')).toBeInTheDocument();
  });

  test('Add a route adds a lane before the default route', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={routed()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-route-classify'));
    fireEvent.change(screen.getByTestId('agent-steps-new-route-classify'), {
      target: { value: 'sales' },
    });
    fireEvent.submit(screen.getByTestId('agent-steps-new-route-classify'));
    expect(
      Object.keys(edges(latest.graph!).conditional_edges[0].routes)
    ).toEqual(['billing', 'sales', '__default__']);
    expect(
      screen.getByTestId('agent-steps-lane-classify-sales')
    ).toBeInTheDocument();
  });

  test('read-only shows the steps without edit controls', () => {
    render(<AgentSteps graph={agent()} onChange={jest.fn()} readOnly />);
    expect(
      screen.queryByRole('button', { name: '+ Add a step' })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-steps-remove-mem')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-steps-toggle-mem')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-steps-header-mem'));
    expect(
      screen.queryByTestId('agent-steps-name-mem')
    ).not.toBeInTheDocument();
  });

  test('steps on no path from Start are listed under Not connected', () => {
    const graph = agent();
    graph.nodes.push({
      nodeId: 'lost',
      nodeType: 'GENERATION',
      name: 'Lost',
      config: '{}',
    });
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    expect(screen.getByTestId('agent-steps-unplaced')).toHaveTextContent(
      'Lost'
    );
  });
});
