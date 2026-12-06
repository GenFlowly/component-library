import { graphFromSpec, SpecGraph } from './agentSpec';
import { AgentGraph } from '../GraphEditorWidget/types';

const current: AgentGraph = {
  graphId: 'g1',
  name: 'Old',
  entryPoint: 'a',
  maxIterations: 10,
  inputName: 'User question',
  edges: '{"edges":[],"conditional_edges":[]}',
  layout: '{"positions":{}}',
  nodes: [{ nodeId: 'a', nodeType: 'GENERATION', name: 'A', config: '{}' }],
};

const spec = (extra: Partial<SpecGraph> = {}): SpecGraph => ({
  name: 'New',
  maxIterations: 12,
  entryPoint: 'a',
  edges: current.edges,
  nodes: current.nodes,
  ...extra,
});

describe('graphFromSpec', () => {
  test('keeps the agent’s id and layout and takes the spec’s name for the person’s message', () => {
    const graph = graphFromSpec(current, spec({ inputName: 'Request' }));
    expect(graph.graphId).toBe('g1');
    expect(graph.layout).toBe(current.layout);
    expect(graph.name).toBe('New');
    expect(graph.inputName).toBe('Request');
  });

  test('a spec without one leaves the person’s message on its default name', () => {
    expect('inputName' in graphFromSpec(current, spec())).toBe(false);
    expect(
      'inputName' in graphFromSpec(current, spec({ inputName: null }))
    ).toBe(false);
  });
});
