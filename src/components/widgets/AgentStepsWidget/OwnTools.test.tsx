import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import {
  OwnToolOption,
  ownToolGroups,
  setToolNames,
  unavailableToolNames,
} from './stepTools';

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

const OWN_TOOLS: OwnToolOption[] = [
  {
    name: 'linear_create_issue',
    label: 'Create issue',
    description: 'Files an issue in Linear.',
    source: { kind: 'mcp', name: 'Linear' },
  },
  {
    name: 'create_ticket',
    label: 'Create ticket',
    description: 'Opens a support ticket.',
    source: { kind: 'http', name: 'Helpdesk' },
  },
  {
    name: 'linear_search',
    label: 'Search issues',
    source: { kind: 'mcp', name: 'Linear' },
  },
  { name: 'weather', label: 'Weather' },
];

/** Classify → Agent (answers; tool loop through Tools) → End. */
const agent = (tools: string[] = ['web_search']): AgentGraph => ({
  name: 'Support',
  entryPoint: 'classify',
  maxIterations: 20,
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
      nodeType: 'GENERATION',
      name: 'Agent',
      config: '{"output_key":"generated_response"}',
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
  ownTools = OWN_TOOLS,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
  /** null: the host hasn't said which tools the account has. */
  ownTools?: OwnToolOption[] | null;
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      ownTools={ownTools ?? undefined}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);

function openTools(step: string) {
  fireEvent.click(screen.getByTestId(`agent-steps-toggle-${step}`));
  fireEvent.click(screen.getByTestId(`agent-steps-llm-${step}-tab-tools`));
}

describe('own tools in the model', () => {
  test('HTTP tools come first, then each MCP connector’s tools under its name', () => {
    expect(
      ownToolGroups(OWN_TOOLS).map(g => [
        g.connector ?? null,
        g.tools.map(t => t.name),
      ])
    ).toEqual([
      [null, ['create_ticket', 'weather']],
      ['Linear', ['linear_create_issue', 'linear_search']],
    ]);
  });

  test('a name neither built in nor own is not available', () => {
    expect(
      unavailableToolNames(
        ['web_search', 'fs_read', 'weather', 'gone_tool'],
        OWN_TOOLS
      )
    ).toEqual(['gone_tool']);
  });

  test('a switch adds and removes its runtime name, keeping every other name', () => {
    const on = setToolNames(agent(), 'agent', ['create_ticket'], true);
    expect(configOf(on, 'tools').tools).toEqual([
      'web_search',
      'create_ticket',
    ]);
    const off = setToolNames(on, 'agent', ['web_search'], false);
    expect(configOf(off, 'tools').tools).toEqual(['create_ticket']);
  });
});

describe('own tools in a step’s Tools tab', () => {
  test('they are listed after the built-in tools, MCP ones under their connector', () => {
    render(<Harness initial={agent()} latest={{}} />);
    openTools('agent');
    const own = screen.getByTestId('agent-steps-llm-agent-own-tools');
    expect(within(own).getByText('Your tools')).toBeInTheDocument();
    expect(
      within(own)
        .getAllByRole('switch')
        .map(s => s.getAttribute('data-testid'))
    ).toEqual([
      'agent-steps-llm-agent-own-tool-create_ticket',
      'agent-steps-llm-agent-own-tool-weather',
    ]);
    const linear = screen.getByTestId('agent-steps-llm-agent-own-tools-Linear');
    expect(within(linear).getByText('Linear')).toBeInTheDocument();
    expect(within(linear).getByText('Create issue')).toBeInTheDocument();
    expect(within(linear).getByText('linear_create_issue')).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-own-tool-linear_create_issue')
    ).toHaveAttribute('aria-checked', 'false');
    expect(
      screen.getByTestId(
        'agent-steps-llm-agent-own-tool-create_ticket-info-icon'
      )
    ).toHaveAccessibleName(expect.stringContaining('support ticket'));
    expect(
      screen.queryByTestId('agent-steps-llm-agent-unavailable-tools')
    ).not.toBeInTheDocument();
  });

  test('a switch writes the runtime name in tools, and the counts include it', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    openTools('agent');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tools-count')
    ).toHaveTextContent('1 of 14 on');

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-own-tool-linear_create_issue')
    );
    // The answering step without a list keeps its tools on its loop's Tools step.
    expect(configOf(latest.graph, 'tools').tools).toEqual([
      'web_search',
      'linear_create_issue',
    ]);
    expect(configOf(latest.graph, 'agent')).not.toHaveProperty('tools');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tools-count')
    ).toHaveTextContent('2 of 14 on');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tab-tools')
    ).toHaveTextContent('Tools2');
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      '2 tools'
    );
    expect(
      screen.getByTestId('agent-steps-llm-agent-digest')
    ).toHaveTextContent('Web search, Create issue');

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-own-tool-linear_create_issue')
    );
    expect(configOf(latest.graph, 'tools').tools).toEqual(['web_search']);
  });

  test('Ask before using writes ask_before, and turning the tool off drops it', () => {
    const latest: { graph?: AgentGraph } = {};
    render(
      <Harness initial={agent(['web_search', 'weather'])} latest={latest} />
    );
    openTools('agent');
    expect(
      screen.queryByTestId('agent-steps-llm-agent-own-tool-create_ticket-ask')
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-own-tool-weather-ask')
    );
    expect(configOf(latest.graph, 'tools').ask_before).toEqual(['weather']);
    expect(
      screen.getByTestId('agent-steps-llm-agent-own-tool-weather-ask-row')
    ).toHaveTextContent('shows each call and waits for Approve');
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      '2 tools, 1 asks first'
    );

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-own-tool-weather')
    );
    expect(configOf(latest.graph, 'tools')).toEqual({ tools: ['web_search'] });
  });

  test('a name nobody offers is listed as not available, counted, and can be turned off', () => {
    const latest: { graph?: AgentGraph } = {};
    render(
      <Harness initial={agent(['web_search', 'gone_tool'])} latest={latest} />
    );
    openTools('agent');
    const gone = screen.getByTestId('agent-steps-llm-agent-unavailable-tools');
    expect(gone).toHaveTextContent('Not available');
    expect(within(gone).getByText('gone_tool')).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-unavailable-tool-gone_tool')
    ).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tools-count')
    ).toHaveTextContent('2 of 15 on');
    // Opening the step changes nothing.
    expect(latest.graph).toBeUndefined();

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-unavailable-tool-gone_tool')
    );
    expect(configOf(latest.graph, 'tools').tools).toEqual(['web_search']);
    expect(
      screen.queryByTestId('agent-steps-llm-agent-unavailable-tools')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-tools-count')
    ).toHaveTextContent('1 of 14 on');
  });

  test('without own tools from the host, every name that isn’t built in is not available', () => {
    render(
      <Harness
        initial={agent(['web_search', 'weather'])}
        latest={{}}
        ownTools={[]}
      />
    );
    openTools('agent');
    expect(
      screen.queryByTestId('agent-steps-llm-agent-own-tools')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-unavailable-tool-weather')
    ).toBeInTheDocument();
  });

  test('while the host hasn’t said which tools the account has, a name that isn’t built in is listed, not flagged', () => {
    const latest: { graph?: AgentGraph } = {};
    render(
      <Harness
        initial={agent(['web_search', 'weather'])}
        latest={latest}
        ownTools={null}
      />
    );
    openTools('agent');
    const listed = screen.getByTestId(
      'agent-steps-llm-agent-unavailable-tools'
    );
    expect(listed).toHaveTextContent('Your tools');
    expect(listed).not.toHaveTextContent('Not available');
    expect(
      screen.queryByTestId('agent-steps-llm-agent-unavailable-tools-info')
    ).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-unavailable-tool-weather')
    );
    expect(configOf(latest.graph, 'tools').tools).toEqual(['web_search']);
  });

  test("a non-answering step's own tool goes on its own list and gives it a tool loop", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    openTools('classify');
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-own-tool-create_ticket')
    );
    expect(configOf(latest.graph, 'classify').tools).toEqual(['create_ticket']);
    expect(
      parseEdgesJson(latest.graph!.edges).conditional_edges.find(
        c => c.from === 'classify'
      )?.condition_type
    ).toBe('tool_route');
    expect(configOf(latest.graph, 'tools')).toEqual({ tools: ['web_search'] });
    expect(
      screen.getByTestId('agent-steps-llm-classify-tab-tools')
    ).toHaveTextContent('Tools1');
  });

  test('a routing step lists them greyed and off', () => {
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
    render(<Harness initial={graph} latest={{}} />);
    openTools('classify');
    expect(
      screen.getByTestId('agent-steps-llm-classify-own-tool-weather')
    ).toBeDisabled();
  });

  test('the editor passes them to the steps', () => {
    const onSave = jest.fn();
    render(
      <AgentEditor graph={agent()} ownTools={OWN_TOOLS} onSave={onSave} />
    );
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-agent'));
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-tab-tools')
    );
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-own-tool-linear_search')
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const saved: AgentGraph = onSave.mock.calls[0][0];
    expect(configOf(saved, 'tools').tools).toEqual([
      'web_search',
      'linear_search',
    ]);
  });
});
