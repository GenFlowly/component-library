import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { buildSteps } from './stepsModel';
import {
  isToolOn,
  searchesPerTurn,
  setSearchesPerTurn,
  setSimilarityThreshold,
  similarityThreshold,
  setStepTool,
  STEP_TOOLS,
  stepToolNames,
  stepToolsSource,
  toolUnavailable,
} from './stepTools';

const tool = (id: string) => STEP_TOOLS.find(t => t.id === id)!;
const configOf = (graph: AgentGraph, id: string) =>
  JSON.parse(graph.nodes.find(n => n.nodeId === id)!.config);
const edges = (graph: AgentGraph) => JSON.parse(graph.edges);

/** The System agent: Memory → Agent (answers, tool loop through Tools) → End. */
const systemAgent = (
  toolsConfig: object = {
    tools: [
      'search_knowledge_base',
      'web_search',
      'fs_write',
      'fs_read',
      'fs_list',
    ],
  }
): AgentGraph => ({
  name: 'Agent',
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
        condition_key: 'tool_calls',
        condition_type: 'tool_route',
        routes: { builtin: 'tools', caller: END_NODE_ID, none: END_NODE_ID },
      },
    ],
  }),
  nodes: [
    { nodeId: 'mem', nodeType: 'MEMORY', name: 'Memory', config: '{}' },
    {
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: '{"output_key":"generated_response"}',
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: JSON.stringify(toolsConfig),
    },
  ],
});

/** Classify (writes `intent`) → Answer → End. */
const twoSteps = (): AgentGraph => ({
  name: 'Two steps',
  entryPoint: 'classify',
  maxIterations: 12,
  edges: JSON.stringify({
    edges: [
      { from: 'classify', to: 'answer' },
      { from: 'answer', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'classify',
      nodeType: 'GENERATION',
      name: 'Classify',
      config: '{"output_key":"intent"}',
    },
    {
      nodeId: 'answer',
      nodeType: 'GENERATION',
      name: 'Answer',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

/** A For each over claims (Check inside) and a Parallel (Facts, Tips). */
const flows = (): AgentGraph => ({
  name: 'Flows',
  entryPoint: 'each',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'each', to: 'both' },
      { from: 'both', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'each',
      nodeType: 'FOR_EACH',
      name: 'Each claim',
      config: '{"itemsFrom":"claims","steps":["check"]}',
    },
    {
      nodeId: 'check',
      nodeType: 'GENERATION',
      name: 'Check',
      config: '{"output_key":"verdict"}',
    },
    {
      nodeId: 'both',
      nodeType: 'PARALLEL',
      name: 'Both',
      config: '{"branches":[["facts"],["tips"]]}',
    },
    { nodeId: 'facts', nodeType: 'GENERATION', name: 'Facts', config: '{}' },
    { nodeId: 'tips', nodeType: 'GENERATION', name: 'Tips', config: '{}' },
  ],
});

describe('step tools', () => {
  test("the answering step without a list reads and writes its loop's Tools step", () => {
    const graph = systemAgent();
    expect(stepToolsSource(graph, 'agent')).toEqual({
      kind: 'loop',
      toolsSteps: ['tools'],
    });
    const names = stepToolNames(graph, 'agent');
    expect(isToolOn(names, tool('files'))).toBe(true);
    expect(isToolOn(names, tool('pdf'))).toBe(false);

    const off = setStepTool(graph, 'agent', tool('files'), false);
    expect(configOf(off, 'tools').tools).toEqual([
      'search_knowledge_base',
      'web_search',
    ]);
    expect(configOf(off, 'agent')).toEqual({
      output_key: 'generated_response',
    });
    const on = setStepTool(off, 'agent', tool('pdf'), true);
    expect(configOf(on, 'tools').tools).toEqual([
      'search_knowledge_base',
      'web_search',
      'generate_pdf',
    ]);
  });

  test('Earlier turns names read_conversation_turn and keeps the rest of the list', () => {
    const graph = systemAgent();
    expect(isToolOn(stepToolNames(graph, 'agent'), tool('turns'))).toBe(false);

    const on = setStepTool(graph, 'agent', tool('turns'), true);
    expect(configOf(on, 'tools').tools).toEqual([
      'search_knowledge_base',
      'web_search',
      'fs_write',
      'fs_read',
      'fs_list',
      'read_conversation_turn',
    ]);
    const off = setStepTool(on, 'agent', tool('turns'), false);
    expect(configOf(off, 'tools').tools).toEqual(
      configOf(graph, 'tools').tools
    );
  });

  test('a Tools step with no list runs the default built-ins until a switch names them', () => {
    const graph = systemAgent({});
    expect(stepToolNames(graph, 'agent')).toEqual([
      'generate_pdf',
      'web_search',
      'search_knowledge_base',
    ]);
    const next = setStepTool(graph, 'agent', tool('todos'), true);
    expect(configOf(next, 'tools').tools).toEqual([
      'generate_pdf',
      'web_search',
      'search_knowledge_base',
      'write_todos',
    ]);
  });

  test("a non-answering step's switches save its own tools list and give it a tool loop", () => {
    const on = setStepTool(twoSteps(), 'classify', tool('web'), true);
    expect(configOf(on, 'classify')).toEqual({
      output_key: 'intent',
      tools: ['web_search'],
    });
    const loop = on.nodes.find(n => n.nodeType === 'TOOL_EXECUTOR')!;
    expect(JSON.parse(loop.config)).toEqual({ tools: [] });
    expect(edges(on).conditional_edges).toEqual([
      {
        from: 'classify',
        condition_key: 'tool_calls',
        condition_type: 'tool_route',
        routes: { builtin: loop.nodeId, caller: 'answer', none: 'answer' },
      },
    ]);
    expect(edges(on).edges).toContainEqual({
      from: loop.nodeId,
      to: 'classify',
    });
    expect(buildSteps(on).rows.map(r => r.kind === 'step' && r.nodeId)).toEqual(
      ['classify', 'answer']
    );
    expect(buildSteps(on).toolsOf.classify).toEqual([loop.nodeId]);

    const off = setStepTool(on, 'classify', tool('web'), false);
    expect(configOf(off, 'classify')).toEqual({
      output_key: 'intent',
      tools: [],
    });
    expect(off.nodes.map(n => n.nodeId)).toEqual(['classify', 'answer']);
    expect(edges(off)).toEqual({
      edges: [
        { from: 'answer', to: END_NODE_ID },
        { from: 'classify', to: 'answer' },
      ],
      conditional_edges: [],
    });
  });

  test("the answering step's new loop ends the turn for tools the caller runs", () => {
    const on = setStepTool(twoSteps(), 'answer', tool('knowledge'), true);
    const route = edges(on).conditional_edges[0];
    expect(route.routes.caller).toBe(END_NODE_ID);
    expect(route.routes.none).toBe(END_NODE_ID);
    expect(configOf(on, 'answer').tools).toEqual(['search_knowledge_base']);
  });

  test('steps inside a For each keep a list and no loop; Parallel branches and routing steps cannot call tools', () => {
    const graph = flows();
    const on = setStepTool(graph, 'check', tool('web'), true);
    expect(configOf(on, 'check').tools).toEqual(['web_search']);
    expect(on.nodes).toHaveLength(graph.nodes.length);
    expect(
      setStepTool(on, 'check', tool('web'), false).nodes.find(
        n => n.nodeId === 'check'
      )!.config
    ).toBe('{"output_key":"verdict","tools":[]}');

    expect(stepToolsSource(graph, 'facts')).toEqual({
      kind: 'blocked',
      reason: 'parallel',
    });
    expect(setStepTool(graph, 'facts', tool('web'), true)).toBe(graph);

    const routing: AgentGraph = {
      ...twoSteps(),
      edges: JSON.stringify({
        edges: [{ from: 'answer', to: END_NODE_ID }],
        conditional_edges: [
          {
            from: 'classify',
            condition_key: 'intent',
            condition_type: 'value',
            routes: { billing: 'answer', __default__: 'answer' },
          },
        ],
      }),
    };
    expect(stepToolsSource(routing, 'classify')).toEqual({
      kind: 'blocked',
      reason: 'routes',
    });
  });

  test('every step can turn on every tool, but for helpers and asking inside a For each, and none in a Parallel branch', () => {
    const blocked = (graph: AgentGraph, id: string) =>
      Object.fromEntries(
        STEP_TOOLS.map(t => [t.id, toolUnavailable(graph, id, t)]).filter(
          ([, why]) => why !== null
        )
      );
    expect(blocked(systemAgent(), 'agent')).toEqual({});
    expect(toolUnavailable(systemAgent(), 'agent', tool('similarity'))).toBe(
      null
    );
    expect(blocked(flows(), 'check')).toEqual({
      helpers: 'innerHelpers',
      askUser: 'innerAskUser',
    });
    expect(Object.values(blocked(flows(), 'facts'))).toEqual(
      STEP_TOOLS.map(() => 'parallel')
    );
  });

  test("searches per turn: the step's own budget, or its loop's", () => {
    const graph = systemAgent();
    expect(searchesPerTurn(graph, 'agent')).toBe(3);
    const loop = setSearchesPerTurn(graph, 'agent', 4);
    expect(configOf(loop, 'tools').max_web_searches).toBe(4);
    expect(searchesPerTurn(loop, 'agent')).toBe(4);

    const own = setSearchesPerTurn(
      setStepTool(flows(), 'check', tool('web'), true),
      'check',
      2
    );
    expect(configOf(own, 'check').maxWebSearches).toBe(2);
    expect(searchesPerTurn(own, 'check')).toBe(2);
  });

  test("similarity threshold: the step's own, or its loop's", () => {
    const graph = systemAgent();
    expect(similarityThreshold(graph, 'agent')).toBe(0.85);
    const loop = setSimilarityThreshold(graph, 'agent', 0.9);
    expect(configOf(loop, 'tools').similarity_threshold).toBe(0.9);
    expect(similarityThreshold(loop, 'agent')).toBe(0.9);

    const own = setSimilarityThreshold(
      setStepTool(flows(), 'check', tool('similarity'), true),
      'check',
      0.7
    );
    expect(configOf(own, 'check').similarityThreshold).toBe(0.7);
    expect(similarityThreshold(own, 'check')).toBe(0.7);
    expect(setSimilarityThreshold(flows(), 'facts', 0.7)).toEqual(flows());
  });
});
