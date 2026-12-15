import {
  AgentGraph,
  AgentGraphNode,
  ConditionalEdgeSpec,
  DEFAULT_ROUTE_LABEL,
  END_NODE_ID,
} from '../GraphEditorWidget/types';
import { nextTempNodeId } from '../GraphEditorWidget/serialization';
import { uniqueStepName } from './stepChoices';
import { variableLabel } from './variables';
import {
  applyConditional,
  buildSteps,
  edgesOf,
  flattenRows,
  InsertPosition,
  insertStep,
  newStep,
  parseConfig,
  RouteRow,
  setStepConfig,
  withEdges,
} from './stepsModel';

/**
 * A Route step: no model call; it sends the run down the first path whose
 * rule holds, else down Otherwise. Its paths are its config's `paths`, in
 * order; its conditional edge (type "rules") maps each path's id, and
 * Otherwise (`__default__`), to the step the path goes to.
 */
export const ROUTE_NODE_TYPE = 'ROUTE';

export const ROUTE_OPS = [
  'is',
  'is_not',
  'contains',
  'not_contains',
  'is_empty',
  'is_not_empty',
  'greater_than',
  'less_than',
] as const;
export type RouteOp = (typeof ROUTE_OPS)[number];

/** The rules that need no value to compare with. */
export const VALUELESS_OPS: RouteOp[] = ['is_empty', 'is_not_empty'];

export interface RoutePath {
  /** The path's name in the route's edge; never shown. */
  id: string;
  /** The value the rule reads, as a template names it (`verdict`, `item.vendor`). */
  key: string;
  op: RouteOp;
  /** What the value is compared with; unused by is_empty and is_not_empty. */
  value?: string;
}

export function isRouteStep(node: AgentGraphNode | undefined): boolean {
  return node?.nodeType === ROUTE_NODE_TYPE;
}

/** A Route step's paths, in the order they are checked. */
export function pathsOf(node: AgentGraphNode | undefined): RoutePath[] {
  const raw = node ? parseConfig(node).paths : undefined;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id) return [];
    const op = ROUTE_OPS.includes(p.op as RouteOp) ? (p.op as RouteOp) : 'is';
    const path: RoutePath = {
      id: p.id,
      key: typeof p.key === 'string' ? p.key : '',
      op,
    };
    if (
      !VALUELESS_OPS.includes(op) &&
      p.value !== undefined &&
      p.value !== null
    )
      path.value = String(p.value);
    return [path];
  });
}

/** A path id no path of the step has yet. */
export function freshPathId(paths: RoutePath[]): string {
  const taken = new Set(paths.map(p => p.id));
  let n = paths.length + 1;
  while (taken.has(`path_${n}`)) n += 1;
  return `path_${n}`;
}

/** The config and edge of a new Route step: one blank path and Otherwise. */
export function newRouteConfig(): { paths: RoutePath[] } {
  return { paths: [{ id: 'path_1', key: '', op: 'is', value: '' }] };
}

/** Gives a Route step (just placed on the path) its two lanes, both going where it went. */
export function routeLanes(graph: AgentGraph, id: string): AgentGraph {
  const node = graph.nodes.find(n => n.nodeId === id);
  const ids = pathsOf(node).map(p => p.id);
  return applyConditional(graph, id, {
    key: '',
    type: 'rules',
    routes: [...ids, DEFAULT_ROUTE_LABEL],
  });
}

/** A new Route step at `position`, with one blank path and Otherwise, both going on where the run went. */
export function insertRouteStep(
  graph: AgentGraph,
  name: string,
  position: InsertPosition
): { graph: AgentGraph; node: AgentGraphNode } {
  const node = newStep(
    graph,
    ROUTE_NODE_TYPE,
    name,
    JSON.stringify(newRouteConfig())
  );
  return {
    graph: routeLanes(insertStep(graph, node, position), node.nodeId),
    node,
  };
}

function routeRowOf(graph: AgentGraph, id: string): RouteRow | undefined {
  return flattenRows(buildSteps(graph).rows).find(
    (r): r is RouteRow => r.kind === 'route' && r.fromId === id
  );
}

/**
 * Sets a Route step's paths. A path keeps where it goes; a new one goes
 * where the lanes meet again (else where Otherwise goes); a removed one's
 * lane goes with it.
 */
export function setRoutePaths(
  graph: AgentGraph,
  id: string,
  paths: RoutePath[]
): AgentGraph {
  const node = graph.nodes.find(n => n.nodeId === id);
  if (!node) return graph;
  const cond = edgesOf(graph).conditional_edges.find(c => c.from === id);
  const routes = cond?.routes ?? {};
  const meet =
    routeRowOf(graph, id)?.mergeId ??
    routes[DEFAULT_ROUTE_LABEL] ??
    END_NODE_ID;
  const config = { ...parseConfig(node), paths };
  const withConfig = setStepConfig(graph, id, JSON.stringify(config));
  const edges = edgesOf(withConfig);
  const ordered: Record<string, string> = {};
  paths.forEach(p => {
    ordered[p.id] = routes[p.id] ?? meet;
  });
  ordered[DEFAULT_ROUTE_LABEL] = routes[DEFAULT_ROUTE_LABEL] ?? meet;
  edges.conditional_edges = [
    ...edges.conditional_edges.filter(c => c.from !== id),
    { from: id, condition_key: '', condition_type: 'rules', routes: ordered },
  ];
  edges.edges = edges.edges.filter(e => e.from !== id);
  return withEdges(withConfig, edges);
}

/** The paths and Otherwise target that a step's route by value, yes/no or list emptiness becomes. */
function pathsFromCondition(cond: ConditionalEdgeSpec): {
  paths: RoutePath[];
  routes: Record<string, string>;
} {
  const key = cond.condition_key;
  const type = cond.condition_type ?? 'bool';
  if (type === 'value') {
    const labels = Object.keys(cond.routes).filter(
      l => l !== DEFAULT_ROUTE_LABEL
    );
    const routes: Record<string, string> = {};
    labels.forEach(l => {
      routes[l] = cond.routes[l];
    });
    // The runtime fell back to the first route when no value matched.
    routes[DEFAULT_ROUTE_LABEL] =
      cond.routes[DEFAULT_ROUTE_LABEL] ??
      Object.values(cond.routes)[0] ??
      END_NODE_ID;
    return {
      paths: labels.map(l => ({ id: l, key, op: 'is', value: l })),
      routes,
    };
  }
  return {
    paths: [
      {
        id: 'true',
        key,
        op: type === 'list_empty' ? 'is_empty' : 'is_not_empty',
      },
    ],
    routes: {
      true: cond.routes.true ?? END_NODE_ID,
      [DEFAULT_ROUTE_LABEL]: cond.routes.false ?? END_NODE_ID,
    },
  };
}

/**
 * Moves routing a step does itself (by a value, yes/no or an empty list) into
 * a Route step right after it, with the same paths. Tool loops and an
 * Approval step's decisions stay as they are. The new steps have `new-` ids,
 * so the next save stores them.
 */
export function withRouteSteps(graph: AgentGraph): AgentGraph {
  const edges = edgesOf(graph);
  const legacy = edges.conditional_edges.filter(
    c =>
      c.condition_type !== 'tool_route' &&
      c.condition_type !== 'rules' &&
      c.condition_type !== 'approval' &&
      !isRouteStep(graph.nodes.find(n => n.nodeId === c.from))
  );
  if (legacy.length === 0) return graph;
  const nodes = [...graph.nodes];
  legacy.forEach(cond => {
    const nodeId = nextTempNodeId(nodes.map(n => n.nodeId));
    const { paths, routes } = pathsFromCondition(cond);
    nodes.push({
      nodeId,
      nodeType: ROUTE_NODE_TYPE,
      name: uniqueStepName(
        `Route by ${variableLabel(cond.condition_key, [])}`,
        nodes.map(n => n.name)
      ),
      config: JSON.stringify({ paths }),
    });
    edges.conditional_edges = edges.conditional_edges.filter(c => c !== cond);
    edges.conditional_edges.push({
      from: nodeId,
      condition_key: '',
      condition_type: 'rules',
      routes,
    });
    edges.edges.push({ from: cond.from, to: nodeId });
  });
  return withEdges({ ...graph, nodes }, edges);
}
