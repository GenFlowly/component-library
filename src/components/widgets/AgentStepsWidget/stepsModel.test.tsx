import {
  addRoute,
  applyConditional,
  buildSteps,
  canMoveStep,
  canonicalGraph,
  conditionalOf,
  insertStep,
  moveStep,
  newStep,
  removeStep,
  renameStep,
  setStepConfig,
} from './stepsModel';
import { AgentGraph, EdgesJson, END_NODE_ID } from '../GraphEditorWidget/types';
import {
  editorStateToGraph,
  graphToEditorState,
} from '../GraphEditorWidget/serialization';

const node = (nodeId: string, nodeType = 'GENERATION', config = '{}') => ({
  nodeId,
  nodeType,
  name: nodeId,
  config,
});

const graphOf = (
  nodes: ReturnType<typeof node>[],
  edges: EdgesJson,
  entryPoint: string
): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent',
  entryPoint,
  maxIterations: 40,
  edges: JSON.stringify(edges),
  nodes,
});

const edgesOf = (graph: AgentGraph): EdgesJson => JSON.parse(graph.edges);

/** Memory → Agent (tool loop through Tools) → END */
const simple = (): AgentGraph =>
  graphOf(
    [node('mem', 'MEMORY'), node('agent'), node('tools', 'TOOL_EXECUTOR')],
    {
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
    },
    'mem'
  );

/** Classify routes by value (billing, tech, default) and the lanes meet at Final. */
const routed = (): AgentGraph =>
  graphOf(
    [node('classify'), node('b'), node('t'), node('g'), node('final')],
    {
      edges: [
        { from: 'b', to: 'final' },
        { from: 't', to: 'final' },
        { from: 'g', to: 'final' },
        { from: 'final', to: END_NODE_ID },
      ],
      conditional_edges: [
        {
          from: 'classify',
          condition_key: 'intent',
          condition_type: 'value',
          routes: { billing: 'b', tech: 't', __default__: 'g' },
        },
      ],
    },
    'classify'
  );

const stepIds = (graph: AgentGraph) =>
  buildSteps(graph).rows.flatMap(r =>
    r.kind === 'step' ? [r.nodeId] : ['route']
  );

describe('buildSteps', () => {
  test('lists steps top to bottom; a tool loop belongs to its LLM step', () => {
    const layout = buildSteps(simple());
    expect(stepIds(simple())).toEqual(['mem', 'agent']);
    expect(layout.toolsOf).toEqual({ agent: ['tools'] });
    expect(layout.unplaced).toEqual([]);
  });

  test('a routing step is followed by one lane per route; the default route is its own lane', () => {
    const layout = buildSteps(routed());
    expect(layout.rows.map(r => r.kind)).toEqual(['step', 'route', 'step']);
    const route = layout.rows[1];
    if (route.kind !== 'route') throw new Error('expected a route');
    expect(route.conditionKey).toBe('intent');
    expect(route.mergeId).toBe('final');
    expect(route.lanes.map(l => l.label)).toEqual([
      'billing',
      'tech',
      '__default__',
    ]);
    expect(route.lanes.map(l => l.rows)).toEqual([
      [{ kind: 'step', nodeId: 'b' }],
      [{ kind: 'step', nodeId: 't' }],
      [{ kind: 'step', nodeId: 'g' }],
    ]);
    expect(route.lanes.every(l => !l.endsRun)).toBe(true);
  });

  test('lanes that never meet end the run; a lane back to an earlier step jumps to it', () => {
    const graph = graphOf(
      [node('writer'), node('reviewer'), node('revise')],
      {
        edges: [
          { from: 'writer', to: 'reviewer' },
          { from: 'revise', to: END_NODE_ID },
        ],
        conditional_edges: [
          {
            from: 'reviewer',
            condition_key: 'verdict',
            condition_type: 'value',
            routes: {
              approved: END_NODE_ID,
              fixable: 'revise',
              redo: 'writer',
            },
          },
        ],
      },
      'writer'
    );
    const route = buildSteps(graph).rows[2];
    if (route.kind !== 'route') throw new Error('expected a route');
    expect(route.mergeId).toBeUndefined();
    expect(route.lanes).toEqual([
      { label: 'approved', rows: [], jumpsTo: undefined, endsRun: true },
      {
        label: 'fixable',
        rows: [{ kind: 'step', nodeId: 'revise' }],
        jumpsTo: undefined,
        endsRun: true,
      },
      { label: 'redo', rows: [], jumpsTo: 'writer', endsRun: false },
    ]);
  });

  test('bool routes render true and false lanes', () => {
    const graph = graphOf(
      [node('check'), node('fix')],
      {
        edges: [{ from: 'fix', to: END_NODE_ID }],
        conditional_edges: [
          {
            from: 'check',
            condition_key: 'ok',
            routes: { true: END_NODE_ID, false: 'fix' },
          },
        ],
      },
      'check'
    );
    const route = buildSteps(graph).rows[1];
    if (route.kind !== 'route') throw new Error('expected a route');
    expect(route.conditionType).toBe('bool');
    expect(route.lanes.map(l => [l.label, l.rows.length])).toEqual([
      ['true', 0],
      ['false', 1],
    ]);
  });

  test('steps on no path from Start are listed as unplaced; steps inside a flow step are not', () => {
    const graph = graphOf(
      [
        node('a'),
        node('orphan'),
        node('each', 'FOR_EACH', JSON.stringify({ steps: ['inner'] })),
        node('inner'),
      ],
      {
        edges: [
          { from: 'a', to: 'each' },
          { from: 'each', to: END_NODE_ID },
        ],
        conditional_edges: [],
      },
      'a'
    );
    const layout = buildSteps(graph);
    expect(stepIds(graph)).toEqual(['a', 'each']);
    expect(layout.unplaced).toEqual(['orphan']);
  });

  test('an empty agent has no rows', () => {
    const graph = graphOf([], { edges: [], conditional_edges: [] }, '');
    expect(buildSteps(graph)).toEqual({ rows: [], toolsOf: {}, unplaced: [] });
  });
});

describe('adding a step', () => {
  test('at the start becomes the entry point and leads to the old first step', () => {
    const g = simple();
    const next = insertStep(g, newStep(g, 'HUMAN_INPUT', 'Human check'), {
      at: 'start',
    });
    expect(next.entryPoint).toBe('new-1');
    expect(edgesOf(next).edges).toContainEqual({ from: 'new-1', to: 'mem' });
    expect(stepIds(next)).toEqual(['new-1', 'mem', 'agent']);
    expect(next.nodes.find(n => n.nodeId === 'new-1')).toEqual({
      nodeId: 'new-1',
      nodeType: 'HUMAN_INPUT',
      name: 'Human check',
      config: '{}',
    });
  });

  test('between two steps re-links the edge through the new step', () => {
    const g = simple();
    const next = insertStep(g, newStep(g, 'GENERATION', 'LLM step'), {
      at: 'after',
      nodeId: 'mem',
    });
    expect(edgesOf(next).edges).toEqual([
      { from: 'mem', to: 'new-1' },
      { from: 'tools', to: 'agent' },
      { from: 'new-1', to: 'agent' },
    ]);
    expect(stepIds(next)).toEqual(['mem', 'new-1', 'agent']);
  });

  test('after an LLM step with tools continues its way out, keeping the tool loop', () => {
    const g = simple();
    const next = insertStep(g, newStep(g, 'GENERATION', 'Check'), {
      at: 'after',
      nodeId: 'agent',
    });
    const edges = edgesOf(next);
    expect(edges.conditional_edges[0].routes).toEqual({
      builtin: 'tools',
      caller: END_NODE_ID,
      none: 'new-1',
    });
    expect(edges.edges).toContainEqual({ from: 'new-1', to: END_NODE_ID });
    expect(edges.edges).toContainEqual({ from: 'tools', to: 'agent' });
    expect(stepIds(next)).toEqual(['mem', 'agent', 'new-1']);
  });

  test('into an empty agent makes the first step', () => {
    const g = graphOf([], { edges: [], conditional_edges: [] }, '');
    const next = insertStep(g, newStep(g, 'GENERATION', 'LLM step'), {
      at: 'start',
    });
    expect(next.entryPoint).toBe('new-1');
    expect(edgesOf(next).edges).toEqual([{ from: 'new-1', to: END_NODE_ID }]);
  });

  test('at the start of a lane goes between the routing step and the lane', () => {
    const g = routed();
    const next = insertStep(g, newStep(g, 'GENERATION', 'Refund'), {
      at: 'lane',
      fromId: 'classify',
      label: 'billing',
    });
    const edges = edgesOf(next);
    expect(edges.conditional_edges[0].routes.billing).toBe('new-1');
    expect(edges.edges).toContainEqual({ from: 'new-1', to: 'b' });
    const route = buildSteps(next).rows[1];
    if (route.kind !== 'route') throw new Error('expected a route');
    expect(route.lanes[0].rows.map(r => r.kind === 'step' && r.nodeId)).toEqual(
      ['new-1', 'b']
    );
  });

  test('after a route block goes where the lanes meet', () => {
    const g = routed();
    const next = insertStep(g, newStep(g, 'GENERATION', 'Summarize'), {
      at: 'afterRoute',
      fromId: 'classify',
    });
    const edges = edgesOf(next).edges;
    ['b', 't', 'g'].forEach(lane =>
      expect(edges).toContainEqual({ from: lane, to: 'new-1' })
    );
    expect(edges).toContainEqual({ from: 'new-1', to: 'final' });
    expect(stepIds(next)).toEqual(['classify', 'route', 'new-1', 'final']);
  });

  test('right after a routing step is refused: it continues in its routes', () => {
    const g = routed();
    expect(() =>
      insertStep(g, newStep(g, 'GENERATION', 'X'), {
        at: 'after',
        nodeId: 'classify',
      })
    ).toThrow(/routes/);
  });
});

describe('removing a step', () => {
  test('re-links around it', () => {
    const g = simple();
    const withCheck = insertStep(g, newStep(g, 'GENERATION', 'Check'), {
      at: 'after',
      nodeId: 'mem',
    });
    const next = removeStep(withCheck, 'new-1');
    expect(JSON.parse(next.edges)).toEqual(JSON.parse(g.edges));
    expect(next.nodes).toEqual(g.nodes);
  });

  test('the first step hands the entry point on', () => {
    const next = removeStep(simple(), 'mem');
    expect(next.entryPoint).toBe('agent');
    expect(next.nodes.map(n => n.nodeId)).toEqual(['agent', 'tools']);
  });

  test('an LLM step goes with its tool loop', () => {
    const next = removeStep(simple(), 'agent');
    expect(next.nodes.map(n => n.nodeId)).toEqual(['mem']);
    expect(edgesOf(next)).toEqual({
      edges: [{ from: 'mem', to: END_NODE_ID }],
      conditional_edges: [],
    });
  });

  test('a flow step goes with the steps inside it', () => {
    const g = graphOf(
      [
        node('a'),
        node('each', 'FOR_EACH', JSON.stringify({ steps: ['inner'] })),
        node('inner'),
      ],
      {
        edges: [
          { from: 'a', to: 'each' },
          { from: 'each', to: END_NODE_ID },
        ],
        conditional_edges: [],
      },
      'a'
    );
    const next = removeStep(g, 'each');
    expect(next.nodes.map(n => n.nodeId)).toEqual(['a']);
    expect(edgesOf(next).edges).toEqual([{ from: 'a', to: END_NODE_ID }]);
  });

  test('a routing step continues where its lanes meet', () => {
    const next = removeStep(routed(), 'classify');
    expect(next.entryPoint).toBe('final');
  });

  test('the last step leaves an empty agent', () => {
    const g = graphOf(
      [node('only')],
      { edges: [{ from: 'only', to: END_NODE_ID }], conditional_edges: [] },
      'only'
    );
    const next = removeStep(g, 'only');
    expect(next.entryPoint).toBe('');
    expect(next.nodes).toEqual([]);
    expect(edgesOf(next)).toEqual({ edges: [], conditional_edges: [] });
  });
});

describe('reordering', () => {
  test('moving a step down swaps it with the next and keeps the tool loop', () => {
    const next = moveStep(simple(), 'mem', 'down');
    expect(stepIds(next)).toEqual(['agent', 'mem']);
    expect(next.entryPoint).toBe('agent');
    const edges = edgesOf(next);
    expect(edges.conditional_edges[0].routes).toEqual({
      builtin: 'tools',
      caller: END_NODE_ID,
      none: 'mem',
    });
    expect(edges.edges).toContainEqual({ from: 'tools', to: 'agent' });
    expect(edges.edges).toContainEqual({ from: 'mem', to: END_NODE_ID });
  });

  test('moving a step up is the inverse', () => {
    const down = moveStep(simple(), 'mem', 'down');
    const back = moveStep(down, 'mem', 'up');
    expect(stepIds(back)).toEqual(['mem', 'agent']);
    expect(back.entryPoint).toBe('mem');
  });

  test('three steps: the middle one moves up to the top', () => {
    const g = insertStep(simple(), newStep(simple(), 'GENERATION', 'Plan'), {
      at: 'after',
      nodeId: 'mem',
    });
    const next = moveStep(g, 'new-1', 'up');
    expect(stepIds(next)).toEqual(['new-1', 'mem', 'agent']);
    expect(next.entryPoint).toBe('new-1');
  });

  test('the ends and routing steps do not move', () => {
    expect(canMoveStep(simple(), 'mem', 'up')).toBe(false);
    expect(canMoveStep(simple(), 'agent', 'down')).toBe(false);
    expect(canMoveStep(routed(), 'classify', 'down')).toBe(false);
    expect(canMoveStep(routed(), 'final', 'up')).toBe(false);
    expect(moveStep(simple(), 'mem', 'up')).toEqual(simple());
  });
});

describe('editing a step', () => {
  test('renames and config changes touch only that step', () => {
    const renamed = renameStep(simple(), 'mem', 'Recall');
    expect(renamed.nodes[0].name).toBe('Recall');
    const configured = setStepConfig(
      renamed,
      'agent',
      '{"model":"gpt-5.4-nano"}'
    );
    expect(configured.nodes[1].config).toBe('{"model":"gpt-5.4-nano"}');
    expect(configured.edges).toBe(simple().edges);
  });

  test('turning routing on keeps where the step went; off continues to its first route', () => {
    const g = simple();
    const on = applyConditional(g, 'mem', {
      key: 'needs_memory',
      type: 'bool',
      routes: ['true', 'false'],
    });
    expect(conditionalOf(on, 'mem')).toEqual({
      key: 'needs_memory',
      type: 'bool',
      routes: ['true', 'false'],
    });
    expect(edgesOf(on).conditional_edges).toContainEqual({
      from: 'mem',
      condition_key: 'needs_memory',
      routes: { true: 'agent', false: 'agent' },
    });
    expect(edgesOf(on).edges.some(e => e.from === 'mem')).toBe(false);
    const off = applyConditional(on, 'mem', null);
    expect(edgesOf(off).edges).toContainEqual({ from: 'mem', to: 'agent' });
    expect(conditionalOf(off, 'mem')).toBeNull();
  });

  test('renamed routes keep their targets', () => {
    const next = applyConditional(
      routed(),
      'classify',
      {
        key: 'intent',
        type: 'value',
        routes: ['money', 'tech', '__default__'],
      },
      { billing: 'money' }
    );
    expect(edgesOf(next).conditional_edges[0].routes).toEqual({
      money: 'b',
      tech: 't',
      __default__: 'g',
    });
  });

  test('a new route goes before the default route and ends the run', () => {
    const next = addRoute(routed(), 'classify', 'sales');
    expect(Object.entries(edgesOf(next).conditional_edges[0].routes)).toEqual([
      ['billing', 'b'],
      ['tech', 't'],
      ['sales', END_NODE_ID],
      ['__default__', 'g'],
    ]);
    expect(addRoute(next, 'classify', 'sales')).toBe(next);
    expect(addRoute(next, 'classify', '  ')).toBe(next);
  });
});

describe('canonicalGraph', () => {
  test('matches what the Graph view serializes', () => {
    const g = {
      ...simple(),
      layout: JSON.stringify({
        positions: {
          mem: { x: 0, y: 0 },
          agent: { x: 300, y: 0 },
          tools: { x: 300, y: 200 },
        },
      }),
    };
    const { state } = graphToEditorState(g);
    expect(canonicalGraph(g)).toEqual(editorStateToGraph(state));
  });

  test('is stable: canonical of canonical is itself', () => {
    const once = canonicalGraph(routed());
    expect(canonicalGraph(once)).toEqual(once);
  });

  test('a step with no position gets one, and every step is placed', () => {
    const g = canonicalGraph(simple());
    const next = canonicalGraph(
      insertStep(g, newStep(g, 'GENERATION', 'Check'), {
        at: 'after',
        nodeId: 'mem',
      })
    );
    const positions = JSON.parse(next.layout!).positions;
    ['mem', 'agent', 'tools', 'new-1', END_NODE_ID].forEach(id =>
      expect(positions[id]).toEqual({
        x: expect.any(Number),
        y: expect.any(Number),
      })
    );
  });

  test('adding a step keeps the positions someone arranged', () => {
    const arranged = {
      ...simple(),
      layout: JSON.stringify({
        positions: {
          mem: { x: 11, y: 22 },
          agent: { x: 333, y: 44 },
          tools: { x: 555, y: 666 },
          [END_NODE_ID]: { x: 777, y: 88 },
        },
      }),
    };
    const next = canonicalGraph(
      insertStep(arranged, newStep(arranged, 'GENERATION', 'Check'), {
        at: 'after',
        nodeId: 'mem',
      })
    );
    const positions = JSON.parse(next.layout!).positions;
    expect(positions.mem).toEqual({ x: 11, y: 22 });
    expect(positions.agent).toEqual({ x: 333, y: 44 });
    expect(positions.tools).toEqual({ x: 555, y: 666 });
    expect(positions['new-1']).toEqual({
      x: expect.any(Number),
      y: expect.any(Number),
    });
  });
});
