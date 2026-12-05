import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { validateAgentGraph } from '../GraphEditorWidget/validation';
import { buildSteps, insertStep, parseConfig } from './stepsModel';
import {
  addBranch,
  canMoveAnyStep,
  chainsOf,
  flowsAround,
  moveAnyStep,
  newFlow,
  placeOf,
  removeAnyStep,
  setFlowConfig,
  withJoin,
} from './flowModel';

const configOf = (graph: AgentGraph, id: string) =>
  parseConfig(graph.nodes.find(n => n.nodeId === id));
const edges = (graph: AgentGraph) => JSON.parse(graph.edges);
const rowIds = (graph: AgentGraph) =>
  buildSteps(graph).rows.flatMap(r => (r.kind === 'step' ? [r.nodeId] : []));

/** Extract → Report (answers) → End. */
const twoSteps = (): AgentGraph => ({
  name: 'Claims',
  entryPoint: 'extract',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'extract', to: 'report' },
      { from: 'report', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'extract',
      nodeType: 'GENERATION',
      name: 'Extract',
      config: '{"output_key":"claims"}',
    },
    {
      nodeId: 'report',
      nodeType: 'GENERATION',
      name: 'Report',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

/** For each vendor at the start: Extract inside nothing yet. */
function withForEach(graph = twoSteps()): {
  graph: AgentGraph;
  flowId: string;
  innerId: string;
} {
  const made = newFlow(graph, 'FOR_EACH', 'For each vendor', 'Step');
  const next = insertStep(made.graph, made.flow, { at: 'start' });
  return {
    graph: next,
    flowId: made.flow.nodeId,
    innerId: chainsOf(made.flow)[0][0],
  };
}

describe('flow steps', () => {
  test('a new For each holds an LLM step, an empty list and a key for its results, and validates', () => {
    const { graph, flowId, innerId } = withForEach();
    expect(configOf(graph, flowId)).toEqual({
      steps: [innerId],
      items: [],
      saves: 'results',
    });
    expect(configOf(graph, innerId)).toEqual({
      input_template: '{item}',
      response_format: 'text',
      output_key: 'result',
    });
    // The step inside has no edges; the For each is a row, its step isn't.
    expect(JSON.stringify(edges(graph))).not.toContain(innerId);
    expect(rowIds(graph)).toEqual([flowId, 'extract', 'report']);
    expect(validateAgentGraph(graph)).toEqual([]);
  });

  test('flowsAround names the flow steps a step sits in', () => {
    const { graph, flowId, innerId } = withForEach();
    expect(flowsAround(graph, innerId)).toEqual([flowId]);
    expect(flowsAround(graph, flowId)).toEqual([]);
    expect(flowsAround(graph, 'report')).toEqual([]);
  });

  test('moving a step into and out of a For each updates the graph JSON', () => {
    const { graph, flowId, innerId } = withForEach();
    // Extract is below the For each: moving it up puts it last inside.
    expect(canMoveAnyStep(graph, 'extract', 'up')).toBe(true);
    const inside = moveAnyStep(graph, 'extract', 'up');
    expect(configOf(inside, flowId).steps).toEqual([innerId, 'extract']);
    expect(placeOf(inside, 'extract')).toEqual({
      flowId,
      branch: undefined,
      index: 1,
    });
    expect(edges(inside).edges).toEqual([
      { from: 'report', to: END_NODE_ID },
      { from: flowId, to: 'report' },
    ]);
    expect(rowIds(inside)).toEqual([flowId, 'report']);
    expect(validateAgentGraph(inside)).toEqual([]);

    // Moving down past the end takes it out again, right after the For each.
    const outside = moveAnyStep(inside, 'extract', 'down');
    expect(configOf(outside, flowId).steps).toEqual([innerId]);
    expect(rowIds(outside)).toEqual([flowId, 'extract', 'report']);
    expect(placeOf(outside, 'extract')).toBeUndefined();
    expect(validateAgentGraph(outside)).toEqual([]);
  });

  test('a step moves within its list, and the answering step never goes inside', () => {
    const { graph, flowId, innerId } = withForEach();
    const twoInside = moveAnyStep(graph, 'extract', 'up');
    const swapped = moveAnyStep(twoInside, 'extract', 'up');
    expect(configOf(swapped, flowId).steps).toEqual(['extract', innerId]);
    // Up past the top takes it out, before the For each (here: the start).
    const before = moveAnyStep(swapped, 'extract', 'up');
    expect(rowIds(before)).toEqual(['extract', flowId, 'report']);
    expect(before.entryPoint).toBe('extract');

    // Report writes the answer: moving it up past the For each swaps, it doesn't go in.
    const reportFirst = moveAnyStep(graph, 'report', 'up');
    expect(placeOf(reportFirst, 'report')).toBeUndefined();
  });

  test('removing a step inside takes it off the list', () => {
    const { graph, flowId, innerId } = withForEach();
    const removed = removeAnyStep(graph, innerId);
    expect(configOf(removed, flowId).steps).toEqual([]);
    expect(removed.nodes.some(n => n.nodeId === innerId)).toBe(false);
    expect(validateAgentGraph(removed).map(i => [i.code, i.nodeId])).toEqual([
      ['flow-steps-missing', flowId],
    ]);
  });

  test('a Loop without a pass cap is an issue on the Loop', () => {
    const made = newFlow(twoSteps(), 'LOOP', 'Review loop', 'Review');
    const graph = insertStep(made.graph, made.flow, { at: 'start' });
    expect(configOf(graph, made.flow.nodeId)).toEqual({
      steps: chainsOf(made.flow)[0],
      exit: { key: 'verdict', type: 'value', value: 'approved' },
      maxPasses: 3,
    });
    expect(validateAgentGraph(graph)).toEqual([]);
    const capless = setFlowConfig(graph, made.flow.nodeId, {
      maxPasses: undefined,
    });
    expect(validateAgentGraph(capless)).toEqual([
      {
        code: 'loop-cap-missing',
        message: 'Review loop needs a pass cap from 1 to 10.',
        nodeId: made.flow.nodeId,
      },
    ]);
  });

  test('a Parallel joins on the keys its branches write, and a new branch joins too', () => {
    const made = newFlow(twoSteps(), 'PARALLEL', 'Research', 'Step');
    let graph = insertStep(made.graph, made.flow, { at: 'start' });
    const flowId = made.flow.nodeId;
    expect(configOf(graph, flowId).join).toEqual(['branch_1', 'branch_2']);
    expect(validateAgentGraph(graph)).toEqual([]);
    graph = addBranch(graph, flowId, 'Step');
    expect(chainsOf(graph.nodes.find(n => n.nodeId === flowId))).toHaveLength(
      3
    );
    expect(configOf(graph, flowId).join).toEqual([
      'branch_1',
      'branch_2',
      'branch_3',
    ]);
    const [, second] = chainsOf(graph.nodes.find(n => n.nodeId === flowId));
    graph = withJoin(removeAnyStep(graph, second[0]), flowId);
    expect(configOf(graph, flowId).join).toEqual(['branch_1', 'branch_3']);
    // An empty branch is an issue.
    expect(validateAgentGraph(graph).map(i => i.code)).toEqual([
      'parallel-branches',
    ]);
  });
});
