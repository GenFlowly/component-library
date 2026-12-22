import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import GraphEditor from './GraphEditor';

import { PALETTE_DRAG_MIME } from './NodePalette';
import {
  colorForNodeType,
  DEFAULT_NODE_TYPE_INFOS,
  mergeNodeTypeInfos,
  TYPE_COLOR_CSS_VAR,
} from './nodeTypeInfo';
import {
  AgentGraph,
  ConditionOption,
  END_NODE_ID,
  InstructionOption,
  NodeCatalogEntry,
  NodeTypeInfo,
} from './types';

// The config panel (AgentMaker node flavor) embeds TextEditor, which
// lazy-loads the UIW markdown editor — that does not work in JSDOM, so
// replace it with a plain textarea.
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

const nodeCatalog: NodeCatalogEntry[] = [
  {
    nodeType: 'QUERY_ANALYZER',
    label: 'Query Analyzer',
    description: 'Decides whether the query needs rewriting.',
    defaultConfig: '{}',
    hasPrompt: true,
  },
  {
    nodeType: 'QUERY_REWRITER',
    label: 'Query Rewriter',
    defaultConfig: '{}',
    hasPrompt: true,
  },
  {
    nodeType: 'MEMORY',
    label: 'Memory recall',
    defaultConfig: '{"max_memories":8}',
    hasPrompt: false,
  },
  {
    nodeType: 'RESPONSE_GENERATOR',
    label: 'Generator',
    defaultConfig: '{}',
    hasPrompt: true,
  },
];

const instructions: InstructionOption[] = [
  {
    instructionId: 'inst-analyzer',
    name: 'Analyzer prompt',
    latestVersion: 4,
    preview: 'Decide whether the user query needs rewriting.',
  },
  {
    instructionId: 'inst-generator',
    name: 'Generator prompt',
    latestVersion: 2,
  },
];

const conditionOptions: ConditionOption[] = [
  { key: 'needs_rewrite', type: 'bool', label: 'Needs rewrite' },
  {
    key: 'retrieval_results',
    type: 'list_empty',
    label: 'Retrieval results empty',
  },
];

const buildGraph = (): AgentGraph => ({
  graphId: 'graph-1',
  name: 'Default RAG',
  entryPoint: 'n-analyzer',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'n-rewriter', to: 'n-generator' },
      { from: 'n-generator', to: END_NODE_ID },
    ],
    conditional_edges: [
      {
        from: 'n-analyzer',
        condition_key: 'needs_rewrite',
        routes: { true: 'n-rewriter', false: 'n-generator' },
      },
    ],
  }),
  layout: JSON.stringify({
    positions: {
      'n-analyzer': { x: 0, y: 100 },
      'n-rewriter': { x: 300, y: 0 },
      'n-generator': { x: 600, y: 100 },
      [END_NODE_ID]: { x: 900, y: 100 },
    },
  }),
  nodes: [
    {
      nodeId: 'n-analyzer',
      nodeType: 'QUERY_ANALYZER',
      name: 'Analyzer',
      config: JSON.stringify({
        instruction_id: 'inst-analyzer',
        instruction_version: null,
      }),
    },
    {
      nodeId: 'n-rewriter',
      nodeType: 'QUERY_REWRITER',
      name: 'Rewriter',
      config: JSON.stringify({ system_prompt: 'Rewrite the query.' }),
    },
    {
      nodeId: 'n-generator',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Generator',
      config: '{}',
    },
  ],
});

const defaultProps = {
  nodeCatalog,
  instructions,
  conditionOptions,
  onSave: jest.fn(),
};

describe('GraphEditor', () => {
  test('renders graph nodes, END node, palette and top bar', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);

    expect(screen.getByTestId('graph-editor-name')).toHaveValue('Default RAG');
    expect(screen.getByTestId('graph-editor-max-iterations')).toHaveValue(10);
    expect(
      screen.getByTestId('graph-editor-node-n-analyzer')
    ).toBeInTheDocument();
    expect(screen.getByTestId('graph-editor-node-end')).toBeInTheDocument();
    expect(screen.getByTestId('graph-editor-palette')).toBeInTheDocument();
    expect(
      screen.getByTestId('graph-editor-palette-item-MEMORY')
    ).toBeInTheDocument();
  });

  test('shows the entry-point badge and instruction summary', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);

    expect(
      screen.getByTestId('graph-editor-node-n-analyzer-entry-badge')
    ).toHaveTextContent('START');
    expect(
      screen.getByTestId('graph-editor-node-n-analyzer-instruction')
    ).toHaveTextContent('Analyzer prompt');
    // Legacy inline system_prompt configs get no badge — instructions are
    // the only prompt affordance surfaced on the canvas.
    expect(
      screen.queryByTestId('graph-editor-node-n-rewriter-inline-prompt')
    ).not.toBeInTheDocument();
  });

  test('embedded: no top bar or palette; Auto layout sits on the canvas', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} embedded />);

    expect(screen.queryByTestId('graph-editor-name')).not.toBeInTheDocument();
    expect(screen.queryByTestId('graph-editor-save')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-palette')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('graph-editor-auto-layout')).toBeInTheDocument();
    expect(
      screen.getByTestId('graph-editor-node-n-analyzer')
    ).toBeInTheDocument();
  });

  test('onChange reports the graph as it loads and after every edit', () => {
    const onChange = jest.fn();
    render(
      <GraphEditor {...defaultProps} graph={buildGraph()} onChange={onChange} />
    );

    const loaded = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(loaded.name).toBe('Default RAG');
    fireEvent.change(screen.getByTestId('graph-editor-name'), {
      target: { value: 'Renamed RAG' },
    });
    const edited = onChange.mock.calls[onChange.mock.calls.length - 1][0];
    expect(edited).toEqual({ ...loaded, name: 'Renamed RAG' });
  });

  test('save is disabled while pristine and enables after an edit', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);

    const save = screen.getByTestId('graph-editor-save');
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByTestId('graph-editor-name'), {
      target: { value: 'Renamed RAG' },
    });
    expect(save).toBeEnabled();
  });

  test('save calls onSave with the rebuilt AgentGraph shape', () => {
    const onSave = jest.fn();
    render(
      <GraphEditor {...defaultProps} graph={buildGraph()} onSave={onSave} />
    );

    fireEvent.change(screen.getByTestId('graph-editor-name'), {
      target: { value: 'Renamed RAG' },
    });
    fireEvent.click(screen.getByTestId('graph-editor-save'));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0][0];
    expect(saved.name).toBe('Renamed RAG');
    expect(saved.graphId).toBe('graph-1');
    expect(saved.entryPoint).toBe('n-analyzer');
    expect(saved.nodes).toHaveLength(3);
    expect(JSON.parse(saved.edges).conditional_edges).toHaveLength(1);
    expect(JSON.parse(saved.layout).positions[END_NODE_ID]).toBeDefined();
  });

  test('reports dirty state through onDirtyChange', () => {
    const onDirtyChange = jest.fn();
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        onDirtyChange={onDirtyChange}
      />
    );
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);

    fireEvent.change(screen.getByTestId('graph-editor-max-iterations'), {
      target: { value: '20' },
    });
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });

  test('structural problems surface in the validation panel and block save', () => {
    const graph = buildGraph();
    graph.entryPoint = 'ghost';
    render(<GraphEditor {...defaultProps} graph={graph} />);

    const issues = screen.getByTestId('graph-editor-issues');
    expect(issues).toBeInTheDocument();
    expect(issues.textContent).toContain('ghost');

    fireEvent.change(screen.getByTestId('graph-editor-name'), {
      target: { value: 'Still invalid' },
    });
    expect(screen.getByTestId('graph-editor-save')).toBeDisabled();

    fireEvent.click(screen.getByTestId('graph-editor-issues-dismiss'));
    expect(screen.queryByTestId('graph-editor-issues')).not.toBeInTheDocument();
  });

  test('displays a server error message', () => {
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        errorMessage="Server rejected the graph"
      />
    );
    expect(screen.getByTestId('graph-editor-issues').textContent).toContain(
      'Server rejected the graph'
    );
  });

  test('clicking a node opens the config panel and fires onNodeSelect', () => {
    const onNodeSelect = jest.fn();
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        onNodeSelect={onNodeSelect}
      />
    );

    fireEvent.click(screen.getByTestId('graph-editor-node-n-analyzer'));

    expect(screen.getByTestId('graph-editor-config-panel')).toBeInTheDocument();
    expect(screen.getByTestId('graph-editor-config-name')).toHaveValue(
      'Analyzer'
    );
    expect(onNodeSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodeId: 'n-analyzer',
        nodeType: 'QUERY_ANALYZER',
      })
    );
  });

  test('selecting a node collapses the palette; the footer toggle expands/collapses it', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    expect(screen.getByTestId('graph-editor-palette')).toBeVisible();

    // Right sidebar opens → palette collapses to the slim strip (content
    // stays mounted but hidden, so search state etc. survive)
    fireEvent.click(screen.getByTestId('graph-editor-node-n-analyzer'));
    expect(screen.getByTestId('graph-editor-palette')).not.toBeVisible();
    expect(screen.getByTestId('graph-editor-config-panel')).toBeInTheDocument();

    // Manual expand via the footer toggle while the config panel stays open
    fireEvent.click(screen.getByTestId('graph-editor-palette-toggle'));
    expect(screen.getByTestId('graph-editor-palette')).toBeVisible();
    expect(screen.getByTestId('graph-editor-config-panel')).toBeInTheDocument();

    // Same toggle collapses again
    fireEvent.click(screen.getByTestId('graph-editor-palette-toggle'));
    expect(screen.getByTestId('graph-editor-palette')).not.toBeVisible();
  });

  test('readOnly hides palette, save and config panel but still reports taps', () => {
    const onNodeSelect = jest.fn();
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        readOnly
        onNodeSelect={onNodeSelect}
      />
    );

    expect(
      screen.queryByTestId('graph-editor-palette')
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('graph-editor-save')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('graph-editor-node-n-generator'));
    expect(
      screen.queryByTestId('graph-editor-config-panel')
    ).not.toBeInTheDocument();
    expect(onNodeSelect).toHaveBeenLastCalledWith(
      expect.objectContaining({ nodeId: 'n-generator' })
    );
  });

  test('null graph starts blank with only the END node', () => {
    render(<GraphEditor {...defaultProps} graph={null} />);

    expect(screen.getByTestId('graph-editor-name')).toHaveValue('New agent');
    expect(screen.getByTestId('graph-editor-node-end')).toBeInTheDocument();
    // Blank graph is invalid (no entry point) so save stays blocked.
    expect(screen.getByTestId('graph-editor-save')).toBeDisabled();
  });

  test('saving state disables the button and shows the saving label', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} saving />);
    const save = screen.getByTestId('graph-editor-save');
    expect(save).toBeDisabled();
    expect(save).toHaveTextContent('Saving…');
  });

  test('the palette renders "Node types" and "Pre-made nodes" sections', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const palette = screen.getByTestId('graph-editor-palette');
    expect(palette).toHaveTextContent('Node types');
    expect(palette).toHaveTextContent('Pre-made nodes');
  });

  test('the palette tolerates multiple presets sharing a nodeType', () => {
    const catalogWithPresets: NodeCatalogEntry[] = [
      ...nodeCatalog,
      {
        nodeType: 'QUERY_REWRITER',
        label: 'HyDE Rewriter',
        description: 'Rewrites via a hypothetical answer.',
        defaultConfig: '{"style":"hyde"}',
        hasPrompt: true,
      },
    ];
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        nodeCatalog={catalogWithPresets}
      />
    );
    const items = screen.getAllByTestId(
      'graph-editor-palette-item-QUERY_REWRITER'
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Query Rewriter');
    expect(items[1]).toHaveTextContent('HyDE Rewriter');
    // The type badge names the runtime primitive; the node's own name
    // carries its purpose.
    expect(
      screen.getByTestId('graph-editor-node-n-rewriter')
    ).toHaveTextContent('LLM');
  });

  test('output key field writes output_key and removes it when cleared', () => {
    const onSave = jest.fn();
    render(
      <GraphEditor {...defaultProps} graph={buildGraph()} onSave={onSave} />
    );

    fireEvent.click(screen.getByTestId('graph-editor-node-n-analyzer'));
    const input = screen.getByTestId('graph-editor-config-output-key');
    fireEvent.change(input, { target: { value: 'analysis_verdict' } });
    fireEvent.click(screen.getByTestId('graph-editor-save'));

    let saved = onSave.mock.calls[0][0];
    let analyzer = saved.nodes.find(
      (n: { nodeId: string }) => n.nodeId === 'n-analyzer'
    );
    expect(JSON.parse(analyzer.config).output_key).toBe('analysis_verdict');

    fireEvent.change(input, { target: { value: '' } });
    // Clearing restores the original config (pristine), so dirty the graph
    // another way to re-enable save.
    fireEvent.change(screen.getByTestId('graph-editor-name'), {
      target: { value: 'Renamed' },
    });
    fireEvent.click(screen.getByTestId('graph-editor-save'));
    saved = onSave.mock.calls[1][0];
    analyzer = saved.nodes.find(
      (n: { nodeId: string }) => n.nodeId === 'n-analyzer'
    );
    expect('output_key' in JSON.parse(analyzer.config)).toBe(false);
  });

  /** The analyzer goes to a Route step that checks its intent. */
  const routed = () => {
    const graph = buildGraph();
    graph.nodes = [
      ...graph.nodes,
      {
        nodeId: 'n-route',
        nodeType: 'ROUTE',
        name: 'Route by intent',
        config: JSON.stringify({
          paths: [{ id: 'rewrite', key: 'intent', op: 'is', value: 'rewrite' }],
        }),
      },
    ];
    graph.edges = JSON.stringify({
      edges: [
        { from: 'n-analyzer', to: 'n-route' },
        { from: 'n-rewriter', to: 'n-generator' },
        { from: 'n-generator', to: END_NODE_ID },
      ],
      conditional_edges: [
        {
          from: 'n-route',
          condition_key: '',
          condition_type: 'rules',
          routes: { rewrite: 'n-rewriter', __default__: 'n-generator' },
        },
      ],
    });
    return graph;
  };

  test('a step has no Conditional routing in its panel', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    fireEvent.click(screen.getByTestId('graph-editor-node-n-analyzer'));
    expect(screen.queryByText('Conditional routing')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-config-condition-key')
    ).not.toBeInTheDocument();
  });

  test("a Route step's panel shows its rules, and its routes read as rules", () => {
    render(<GraphEditor {...defaultProps} graph={routed()} />);
    fireEvent.click(screen.getByTestId('graph-editor-node-n-route'));
    expect(
      screen.getByTestId('graph-editor-route-path-rewrite-op')
    ).toHaveValue('is');
    expect(
      screen.getByTestId('graph-editor-route-path-rewrite-value')
    ).toHaveValue('rewrite');
    expect(
      screen.getByTestId('graph-editor-route-otherwise')
    ).toBeInTheDocument();
    expect(screen.getAllByText('Intent is rewrite').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Otherwise').length).toBeGreaterThan(0);
  });

  test('editing a rule in the panel keeps its route; a new path adds a route to the step', () => {
    const onSave = jest.fn();
    render(<GraphEditor {...defaultProps} graph={routed()} onSave={onSave} />);
    fireEvent.click(screen.getByTestId('graph-editor-node-n-route'));
    fireEvent.change(
      screen.getByTestId('graph-editor-route-path-rewrite-value'),
      { target: { value: 'rephrase' } }
    );
    fireEvent.click(screen.getByTestId('graph-editor-save'));

    const saved = onSave.mock.calls[0][0];
    const route = saved.nodes.find(
      (n: { nodeId: string }) => n.nodeId === 'n-route'
    );
    expect(JSON.parse(route.config).paths).toEqual([
      { id: 'rewrite', key: 'intent', op: 'is', value: 'rephrase' },
    ]);
    const ce = JSON.parse(saved.edges).conditional_edges.find(
      (c: { from: string }) => c.from === 'n-route'
    );
    expect(ce.condition_type).toBe('rules');
    expect(ce.routes).toEqual({
      rewrite: 'n-rewriter',
      __default__: 'n-generator',
    });

    fireEvent.click(screen.getByTestId('graph-editor-route-add-path'));
    expect(
      screen.getByTestId('graph-editor-route-path-path_2-value')
    ).toHaveValue('');
    expect(screen.getAllByText('Intent is …').length).toBeGreaterThan(0);
  });
});

describe('GraphEditor palette node types', () => {
  test('without a nodeTypes prop only the runtime primitives populate the section', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    // In a browser: a Mac-app-only step (Coding agent) isn't offered either.
    const shown = DEFAULT_NODE_TYPE_INFOS.filter(
      info => !info.paletteHidden && !info.desktopOnly
    );
    const hidden = DEFAULT_NODE_TYPE_INFOS.filter(
      info => info.paletteHidden || info.desktopOnly
    );
    shown.forEach(info => {
      expect(
        screen.getByTestId(`graph-editor-palette-type-${info.nodeType}`)
      ).toBeInTheDocument();
    });
    hidden.forEach(info => {
      expect(
        screen.queryByTestId(`graph-editor-palette-type-${info.nodeType}`)
      ).not.toBeInTheDocument();
    });
    // The step types to add: LLM (GENERATION), Memory, Tools, Approval. Human input still runs but isn't offered.
    const listed = Array.from(
      document.querySelectorAll('[data-testid^="graph-editor-palette-type-"]')
    ).map(el =>
      el.getAttribute('data-testid')!.replace('graph-editor-palette-type-', '')
    );
    expect(listed).toEqual([
      'GENERATION',
      'MEMORY',
      'TOOL_EXECUTOR',
      'APPROVAL',
    ]);
    ['RETRIEVAL', 'WEB_SEARCH', 'RESPONSE_GENERATOR_WITH_REFLECTION'].forEach(
      gone => {
        expect(
          screen.queryByTestId(`graph-editor-palette-type-${gone}`)
        ).not.toBeInTheDocument();
      }
    );
    expect(
      screen.getByTestId('graph-editor-palette-type-GENERATION')
    ).toHaveTextContent('LLM');
    expect(
      screen.queryByTestId('graph-editor-palette-type-QUERY_ANALYZER')
    ).not.toBeInTheDocument();
  });

  test('type items show label, raw type, description and contract lines', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const item = screen.getByTestId('graph-editor-palette-type-APPROVAL');
    expect(item).toHaveTextContent('Approval');
    expect(item).toHaveTextContent('APPROVAL');
    expect(item).toHaveTextContent(
      'Shows an earlier step’s response and waits: approve, ask for changes, or reject.'
    );
    expect(item).toHaveTextContent(
      'Writes approved (the shown text) and approval (decision, note, round)'
    );
    // Three contract lines collapse behind a <details> toggle.
    expect(item.querySelector('details')).not.toBeNull();
    // The LLM primitive shows its raw stored type and contract.
    const llm = screen.getByTestId('graph-editor-palette-type-GENERATION');
    expect(llm).toHaveTextContent('LLM');
    expect(llm).toHaveTextContent('GENERATION');
    expect(llm).toHaveTextContent('Prompt via instruction');
  });

  test('type items are draggable and carry the type defaultConfig', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const item = screen.getByTestId('graph-editor-palette-type-GENERATION');
    expect(item).toHaveAttribute('draggable', 'true');

    const setData = jest.fn();
    fireEvent.dragStart(item, {
      dataTransfer: { setData, effectAllowed: 'none' },
    });
    expect(setData).toHaveBeenCalledTimes(1);
    const [mime, payload] = setData.mock.calls[0];
    expect(mime).toBe(PALETTE_DRAG_MIME);
    const preset = JSON.parse(payload);
    expect(preset.nodeType).toBe('GENERATION');
    expect(preset.label).toBe('LLM');
    expect(JSON.parse(preset.defaultConfig)).toEqual({
      input_template: '{original_query}',
      response_format: 'text',
    });
  });

  test('dropping a type payload on the canvas creates a node', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const canvas = screen.getByTestId('graph-editor-canvas');
    const payload = JSON.stringify({
      nodeType: 'HUMAN_INPUT',
      label: 'Human input',
      defaultConfig: '{}',
    });
    fireEvent.drop(canvas, {
      clientX: 300,
      clientY: 200,
      dataTransfer: {
        getData: (type: string) => (type === PALETTE_DRAG_MIME ? payload : ''),
        types: [PALETTE_DRAG_MIME],
      },
    });
    expect(screen.getByTestId('graph-editor-node-new-1')).toHaveTextContent(
      'Human input'
    );
  });

  test('color accents: canvas nodes and both palette sections expose the type color', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    // Legacy alias types resolve to their primitive's hue (LLM).
    expect(
      screen
        .getByTestId('graph-editor-node-n-analyzer')
        .style.getPropertyValue(TYPE_COLOR_CSS_VAR)
    ).toBe('var(--color-accent-violet)');
    expect(
      screen
        .getByTestId('graph-editor-palette-type-MEMORY')
        .style.getPropertyValue(TYPE_COLOR_CSS_VAR)
    ).toBe('var(--color-accent-amber)');
    // Pre-made preset items carry the same accent for their nodeType.
    expect(
      screen
        .getByTestId('graph-editor-palette-item-MEMORY')
        .style.getPropertyValue(TYPE_COLOR_CSS_VAR)
    ).toBe('var(--color-accent-amber)');
  });

  test('nodeTypes entries merge field-by-field over the defaults', () => {
    const overrides: NodeTypeInfo[] = [
      { nodeType: 'MEMORY', label: 'Recall', color: 'rgb(1, 2, 3)' },
      { nodeType: 'CUSTOM_STEP', label: 'Custom Step' },
    ];
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        nodeTypes={overrides}
      />
    );
    const memory = screen.getByTestId('graph-editor-palette-type-MEMORY');
    expect(memory).toHaveTextContent('Recall');
    // Fields not overridden keep their default values.
    expect(memory).toHaveTextContent(
      'Injects what the system has learned about this user'
    );
    expect(memory.style.getPropertyValue(TYPE_COLOR_CSS_VAR)).toBe(
      'rgb(1, 2, 3)'
    );
    // A type the app adds without a colour gets none invented.
    const custom = screen.getByTestId('graph-editor-palette-type-CUSTOM_STEP');
    expect(custom.style.getPropertyValue(TYPE_COLOR_CSS_VAR)).toBe('');
  });

  test('declared config fields render as dedicated inputs (type-info fallback)', () => {
    const graph = buildGraph();
    graph.nodes.push({
      nodeId: 'n-memory',
      nodeType: 'MEMORY',
      name: 'User Memory',
      config: JSON.stringify({ max_memories: 20 }),
    });
    // Wire it in as the entry so the graph stays valid (reachability).
    const edges = JSON.parse(graph.edges);
    edges.edges.push({ from: 'n-memory', to: 'n-analyzer' });
    graph.edges = JSON.stringify(edges);
    graph.entryPoint = 'n-memory';
    const onSave = jest.fn();
    render(<GraphEditor {...defaultProps} graph={graph} onSave={onSave} />);

    fireEvent.click(screen.getByTestId('graph-editor-node-n-memory'));
    const field = screen.getByTestId('graph-editor-config-field-max_memories');
    expect(field).toHaveValue(20);

    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.click(screen.getByTestId('graph-editor-save'));
    const saved = onSave.mock.calls[0][0];
    const memoryNode = saved.nodes.find((n: any) => n.nodeId === 'n-memory');
    expect(JSON.parse(memoryNode.config)).toEqual({ max_memories: 5 });
  });

  test('preset items show their own contract or inherit the primitive contract', () => {
    const catalog: NodeCatalogEntry[] = [
      {
        nodeType: 'GENERATION',
        label: 'Own Contract',
        defaultConfig: '{}',
        hasPrompt: true,
        requiredAttributes: ['Writes my_custom_key'],
      },
      {
        nodeType: 'MEMORY',
        label: 'Inherits',
        defaultConfig: '{}',
        hasPrompt: false,
      },
    ];
    render(
      <GraphEditor
        {...defaultProps}
        graph={buildGraph()}
        nodeCatalog={catalog}
      />
    );
    expect(
      screen.getByTestId('graph-editor-palette-item-GENERATION')
    ).toHaveTextContent('Writes my_custom_key');
    // No own contract lines → the primitive's contract shows.
    expect(
      screen.getByTestId('graph-editor-palette-item-MEMORY')
    ).toHaveTextContent(
      'Recalls EPISODIC memories related to the current message'
    );
  });

  test('search filters across both sections and can empty the palette', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const search = screen.getByTestId('graph-editor-palette-search');

    fireEvent.change(search, { target: { value: 'rewriter' } });
    expect(
      screen.getByTestId('graph-editor-palette-item-QUERY_REWRITER')
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-palette-type-GENERATION')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-palette-type-WEB_SEARCH')
    ).not.toBeInTheDocument();

    fireEvent.change(search, { target: { value: 'zzz-no-such-node' } });
    expect(screen.getByTestId('graph-editor-palette')).toHaveTextContent(
      'No matching nodes.'
    );
    expect(
      screen.queryByTestId('graph-editor-palette-type-MEMORY')
    ).not.toBeInTheDocument();
  });

  test('the footer note stays visible in the palette', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    expect(screen.getByTestId('graph-editor-palette-footer')).toHaveTextContent(
      'Graphs must produce generated_response · only a Tools step loops; to repeat steps, use a Loop step'
    );
  });

  test('the palette sits inside a resizable sidebar', () => {
    render(<GraphEditor {...defaultProps} graph={buildGraph()} />);
    const sidebar = screen.getByTestId('graph-editor-palette-sidebar');
    expect(sidebar).toContainElement(
      screen.getByTestId('graph-editor-palette')
    );
    expect(
      screen.getByTestId('graph-editor-palette-resize-handle')
    ).toBeInTheDocument();
  });
});

describe('nodeTypeInfo helpers', () => {
  test('mergeNodeTypeInfos returns the defaults untouched without overrides', () => {
    expect(mergeNodeTypeInfos()).toBe(DEFAULT_NODE_TYPE_INFOS);
    expect(mergeNodeTypeInfos([])).toBe(DEFAULT_NODE_TYPE_INFOS);
  });

  test('mergeNodeTypeInfos never lets explicit undefined erase a default', () => {
    const merged = mergeNodeTypeInfos([
      { nodeType: 'MEMORY', label: 'Override', color: undefined },
    ]);
    const memory = merged.find(i => i.nodeType === 'MEMORY');
    expect(memory?.label).toBe('Override');
    expect(memory?.color).toBe('var(--color-accent-amber)');
    expect(merged).toHaveLength(DEFAULT_NODE_TYPE_INFOS.length);
  });

  test('colorForNodeType uses the info color and invents none for an unknown type', () => {
    expect(
      colorForNodeType('X', { nodeType: 'X', label: 'X', color: 'tomato' })
    ).toBe('tomato');
    expect(colorForNodeType('SOME_UNKNOWN_TYPE')).toBeUndefined();
  });
});

describe('UA-56: the step types the backend runs', () => {
  const singleNode = (nodeType: string, config = '{}'): AgentGraph => ({
    graphId: 'g',
    name: 'One',
    entryPoint: 'n1',
    maxIterations: 5,
    edges: JSON.stringify({ edges: [{ from: 'n1', to: END_NODE_ID }] }),
    nodes: [{ nodeId: 'n1', nodeType, name: 'Step', config }],
  });

  test('a stored QUERY_ANALYZER step renders as LLM with the LLM accent', () => {
    render(
      <GraphEditor {...defaultProps} graph={singleNode('QUERY_ANALYZER')} />
    );
    const node = screen.getByTestId('graph-editor-node-n1');
    expect(node.style.getPropertyValue(TYPE_COLOR_CSS_VAR)).toBe(
      'var(--color-accent-violet)'
    );
    expect(node).toHaveTextContent('LLM');
    expect(
      screen.queryByTestId('graph-editor-node-n1-unknown-type')
    ).not.toBeInTheDocument();
  });

  test('an unknown type renders the error state, never an invented colour', () => {
    render(<GraphEditor {...defaultProps} graph={singleNode('RETRIEVAL')} />);
    const node = screen.getByTestId('graph-editor-node-n1');
    expect(node.style.getPropertyValue(TYPE_COLOR_CSS_VAR)).toBe('');
    expect(
      screen.getByTestId('graph-editor-node-n1-unknown-type')
    ).toHaveTextContent('Unknown step type: RETRIEVAL');
  });

  test('flow steps render with their accent though the palette leaves them to the Steps view', () => {
    render(<GraphEditor {...defaultProps} graph={singleNode('FOR_EACH')} />);
    expect(screen.getByTestId('graph-editor-node-n1')).toHaveTextContent(
      'For each'
    );
    expect(
      screen.queryByTestId('graph-editor-node-n1-unknown-type')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-palette-type-FOR_EACH')
    ).not.toBeInTheDocument();
  });

  test('Max output tokens takes 16 to 200000, the least the vendors accept', () => {
    render(
      <GraphEditor
        {...defaultProps}
        nodeCatalog={[]}
        graph={singleNode('GENERATION')}
      />
    );
    fireEvent.click(screen.getByTestId('graph-editor-node-n1'));
    const field = screen
      .getByTestId('graph-editor-config-panel')
      .querySelector('[data-testid="graph-editor-config-field-max_tokens"]');
    const input =
      field?.tagName === 'INPUT' ? field : field?.querySelector('input');
    expect(input).toHaveAttribute('min', '16');
    expect(input).toHaveAttribute('max', '200000');
  });

  test.each([
    ['GENERATION', true, ['max_tokens']],
    ['QUERY_ANALYZER', true, []],
    ['MEMORY', false, ['max_memories', 'recall_top_k', 'recall_min_score']],
    ['TOOL_EXECUTOR', false, []],
    ['HUMAN_INPUT', false, ['prompt', 'output_key']],
  ])(
    'the settings panel for %s shows only its own fields',
    (nodeType, llmFields, fields) => {
      render(
        <GraphEditor
          {...defaultProps}
          nodeCatalog={[]}
          graph={singleNode(nodeType as string)}
        />
      );
      fireEvent.click(screen.getByTestId('graph-editor-node-n1'));
      const panel = screen.getByTestId('graph-editor-config-panel');
      const shown = (id: string) =>
        panel.querySelector(`[data-testid="graph-editor-config-${id}"]`) !==
        null;
      expect(shown('input-template')).toBe(llmFields);
      for (const field of [
        'max_tokens',
        'max_memories',
        'recall_top_k',
        'recall_min_score',
        'prompt',
      ]) {
        expect(shown(`field-${field}`)).toBe(
          (fields as string[]).includes(field)
        );
      }
    }
  );
});
