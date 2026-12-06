import React, { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import {
  AgentGraph,
  DEFAULT_ROUTE_LABEL,
  END_NODE_ID,
} from '../GraphEditorWidget/types';
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import type { ActivityEvent } from '../ActivityPanel/activity.models';
import { parseConfig } from './stepsModel';
import {
  freshPathId,
  pathsOf,
  RoutePath,
  setRoutePaths,
  withRouteSteps,
} from './routeModel';
import { ruleText } from './RouteSettings';
import type { ReadableKeys } from './variables';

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

/** Review (writes verdict) → Report → End. */
const twoSteps = (): AgentGraph => ({
  name: 'Review',
  entryPoint: 'review',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'review', to: 'report' },
      { from: 'report', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'review',
      nodeType: 'GENERATION',
      name: 'Review',
      config: '{"output_key":"verdict"}',
    },
    {
      nodeId: 'report',
      nodeType: 'GENERATION',
      name: 'Report',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

const readable: ReadableKeys = {
  review: [{ key: 'original_query', label: 'Question', sourceType: 'BUILTIN' }],
  report: [
    { key: 'original_query', label: 'Question', sourceType: 'BUILTIN' },
    {
      key: 'verdict',
      label: 'Verdict',
      sourceStepId: 'review',
      sourceType: 'GENERATION',
    },
  ],
};

function Harness({
  initial,
  latest,
  events,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
  events?: ActivityEvent[];
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      readableKeys={readable}
      run={events ? { events, isLive: false } : undefined}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const routeOf = (graph: AgentGraph | undefined) =>
  graph!.nodes.find(n => n.nodeType === 'ROUTE')!;
const edgeOf = (graph: AgentGraph | undefined, from: string) =>
  parseEdgesJson(graph!.edges).conditional_edges.find(c => c.from === from)!;

function addRouteAfterReview() {
  fireEvent.click(screen.getByTestId('agent-steps-add-review'));
  fireEvent.click(screen.getByTestId('agent-steps-add-review-ROUTE'));
}

describe('a Route step in the Steps view', () => {
  test('comes with one path and Otherwise, both going on to the next step', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addRouteAfterReview();
    const route = routeOf(latest.graph);
    expect(pathsOf(route)).toEqual([
      { id: 'path_1', key: '', op: 'is', value: '' },
    ]);
    const edge = edgeOf(latest.graph, route.nodeId);
    expect(edge.condition_type).toBe('rules');
    expect(edge.routes).toEqual({
      path_1: 'report',
      [DEFAULT_ROUTE_LABEL]: 'report',
    });
    expect(
      parseEdgesJson(latest.graph!.edges).edges.find(e => e.from === 'review')
        ?.to
    ).toBe(route.nodeId);
    // Its card is open on its rules; its route block names the lanes by them.
    expect(
      screen.getByTestId(`agent-steps-route-settings-${route.nodeId}`)
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`agent-steps-lane-${route.nodeId}-path_1`)
    ).toHaveTextContent('If … is …');
    expect(
      screen.getByTestId(
        `agent-steps-lane-${route.nodeId}-${DEFAULT_ROUTE_LABEL}`
      )
    ).toHaveTextContent('Otherwise');
  });

  test('its rules read the values so far, and the lanes say each rule', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addRouteAfterReview();
    const id = routeOf(latest.graph).nodeId;
    const row = `agent-steps-route-settings-${id}-path-path_1`;
    const keys = within(screen.getByTestId(`${row}-key`))
      .getAllByRole('option')
      .map(o => o.textContent);
    expect(keys).toEqual(['Pick a value…', 'Question', 'Verdict']);
    fireEvent.change(screen.getByTestId(`${row}-key`), {
      target: { value: 'verdict' },
    });
    fireEvent.change(screen.getByTestId(`${row}-value`), {
      target: { value: 'approved' },
    });
    expect(pathsOf(routeOf(latest.graph))).toEqual([
      { id: 'path_1', key: 'verdict', op: 'is', value: 'approved' },
    ]);
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-path_1`)
    ).toHaveTextContent('If Verdict is approved');
    // A rule that checks for emptiness compares with nothing.
    fireEvent.change(screen.getByTestId(`${row}-op`), {
      target: { value: 'is_empty' },
    });
    expect(screen.queryByTestId(`${row}-value`)).not.toBeInTheDocument();
    expect(pathsOf(routeOf(latest.graph))[0]).toEqual({
      id: 'path_1',
      key: 'verdict',
      op: 'is_empty',
    });
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      '1 path and Otherwise'
    );
  });

  test('paths are added, reordered and removed, and their lanes with them', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addRouteAfterReview();
    const id = routeOf(latest.graph).nodeId;
    const settings = `agent-steps-route-settings-${id}`;
    fireEvent.click(screen.getByTestId(`${settings}-add-path`));
    expect(pathsOf(routeOf(latest.graph)).map(p => p.id)).toEqual([
      'path_1',
      'path_2',
    ]);
    expect(edgeOf(latest.graph, id).routes.path_2).toBe('report');
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-path_2`)
    ).toBeInTheDocument();
    expect(screen.getByTestId(`${settings}-path-path_1-remove`)).toBeEnabled();

    fireEvent.click(screen.getByTestId(`${settings}-path-path_2-up`));
    expect(pathsOf(routeOf(latest.graph)).map(p => p.id)).toEqual([
      'path_2',
      'path_1',
    ]);
    expect(Object.keys(edgeOf(latest.graph, id).routes)).toEqual([
      'path_2',
      'path_1',
      DEFAULT_ROUTE_LABEL,
    ]);

    fireEvent.click(screen.getByTestId(`${settings}-path-path_2-remove`));
    expect(pathsOf(routeOf(latest.graph)).map(p => p.id)).toEqual(['path_1']);
    expect(edgeOf(latest.graph, id).routes).toEqual({
      path_1: 'report',
      [DEFAULT_ROUTE_LABEL]: 'report',
    });
    // The last path stays: a Route needs one besides Otherwise.
    expect(screen.getByTestId(`${settings}-path-path_1-remove`)).toBeDisabled();
  });

  test('a run lights the path its Route took', () => {
    const graph = withRouteSteps({
      ...twoSteps(),
      edges: JSON.stringify({
        edges: [{ from: 'report', to: END_NODE_ID }],
        conditional_edges: [
          {
            from: 'review',
            condition_key: 'verdict',
            condition_type: 'value',
            routes: { approved: END_NODE_ID, fixable: 'report' },
          },
        ],
      }),
    });
    const id = routeOf(graph).nodeId;
    render(
      <Harness
        initial={graph}
        latest={{}}
        events={[
          { v: 1, type: 'turn.start', at: 0 },
          {
            v: 1,
            type: 'step.route',
            at: 10,
            node: id,
            name: 'Route by Verdict',
            path: 'fixable',
            to: 'report',
          },
          { v: 1, type: 'turn.end', at: 20, outcome: 'completed' },
        ]}
      />
    );
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-fixable`)
    ).toHaveAttribute('data-taken', 'true');
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-approved`)
    ).toHaveAttribute('data-taken', 'false');
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      'Took: Verdict is fixable'
    );
  });
});

describe('routing a step did itself', () => {
  const routedBy = (cond: Record<string, unknown>): AgentGraph => ({
    ...twoSteps(),
    edges: JSON.stringify({
      edges: [{ from: 'report', to: END_NODE_ID }],
      conditional_edges: [{ from: 'review', ...cond }],
    }),
  });

  test('by a value becomes a Route step with a path per value, Otherwise where no match went', () => {
    const graph = withRouteSteps(
      routedBy({
        condition_key: 'verdict',
        condition_type: 'value',
        routes: { approved: END_NODE_ID, fixable: 'report' },
      })
    );
    const route = routeOf(graph);
    expect(route.nodeId).toBe('new-1');
    expect(route.name).toBe('Route by Verdict');
    expect(pathsOf(route)).toEqual([
      { id: 'approved', key: 'verdict', op: 'is', value: 'approved' },
      { id: 'fixable', key: 'verdict', op: 'is', value: 'fixable' },
    ]);
    const edges = parseEdgesJson(graph.edges);
    expect(edges.edges).toContainEqual({ from: 'review', to: 'new-1' });
    expect(edges.conditional_edges).toEqual([
      {
        from: 'new-1',
        condition_key: '',
        condition_type: 'rules',
        routes: {
          approved: END_NODE_ID,
          fixable: 'report',
          [DEFAULT_ROUTE_LABEL]: END_NODE_ID,
        },
      },
    ]);
  });

  test('yes/no and an empty list become one path and Otherwise', () => {
    const yes = withRouteSteps(
      routedBy({
        condition_key: 'needs_more',
        routes: { true: 'report', false: END_NODE_ID },
      })
    );
    expect(pathsOf(routeOf(yes))).toEqual([
      { id: 'true', key: 'needs_more', op: 'is_not_empty' },
    ]);
    expect(edgeOf(yes, routeOf(yes).nodeId).routes).toEqual({
      true: 'report',
      [DEFAULT_ROUTE_LABEL]: END_NODE_ID,
    });
    const empty = withRouteSteps(
      routedBy({
        condition_key: 'claims',
        condition_type: 'list_empty',
        routes: { true: END_NODE_ID, false: 'report' },
      })
    );
    expect(pathsOf(routeOf(empty))[0].op).toBe('is_empty');
  });

  test('a tool loop, a Route step and a graph with neither stay as they are', () => {
    const plain = twoSteps();
    expect(withRouteSteps(plain)).toBe(plain);
    const tools = routedBy({
      condition_key: '',
      condition_type: 'tool_route',
      routes: { builtin: 'report', caller: END_NODE_ID, none: END_NODE_ID },
    });
    expect(withRouteSteps(tools)).toBe(tools);
    const once = withRouteSteps(
      routedBy({
        condition_key: 'verdict',
        condition_type: 'value',
        routes: { approved: END_NODE_ID },
      })
    );
    expect(withRouteSteps(once)).toBe(once);
  });

  test('the editor opens it as a Route step, with nothing to save yet', () => {
    const onDirtyChange = jest.fn();
    render(
      <AgentEditor
        graph={routedBy({
          condition_key: 'verdict',
          condition_type: 'value',
          routes: { approved: END_NODE_ID, fixable: 'report' },
        })}
        onSave={jest.fn()}
        onDirtyChange={onDirtyChange}
      />
    );
    expect(
      screen.getByTestId('agent-editor-steps-route-new-1')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-editor-steps-lane-new-1-approved')
    ).toHaveTextContent('If Verdict is approved');
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
  });
});

describe('the Route model', () => {
  test("setRoutePaths keeps each path's target; a new one goes where the lanes meet", () => {
    const graph = withRouteSteps({
      ...twoSteps(),
      edges: JSON.stringify({
        edges: [{ from: 'report', to: END_NODE_ID }],
        conditional_edges: [
          {
            from: 'review',
            condition_key: 'verdict',
            condition_type: 'value',
            routes: { approved: 'report', fixable: 'report' },
          },
        ],
      }),
    });
    const id = routeOf(graph).nodeId;
    const paths: RoutePath[] = [
      ...pathsOf(routeOf(graph)),
      {
        id: freshPathId(pathsOf(routeOf(graph))),
        key: 'verdict',
        op: 'is_empty',
      },
    ];
    const next = setRoutePaths(graph, id, paths);
    expect(edgeOf(next, id).routes).toEqual({
      approved: 'report',
      fixable: 'report',
      path_3: 'report',
      [DEFAULT_ROUTE_LABEL]: 'report',
    });
    expect(parseConfig(routeOf(next)).paths).toEqual(paths);
  });

  test('ruleText names the value and leaves blanks visible', () => {
    const known = readable.report;
    expect(
      ruleText(
        { id: 'a', key: 'verdict', op: 'is_not', value: 'unsafe' },
        known
      )
    ).toBe('Verdict is not unsafe');
    expect(
      ruleText({ id: 'a', key: 'verdict', op: 'is_not_empty' }, known)
    ).toBe('Verdict has a value');
    expect(ruleText({ id: 'a', key: '', op: 'greater_than' }, known)).toBe(
      '… is more than …'
    );
  });
});
