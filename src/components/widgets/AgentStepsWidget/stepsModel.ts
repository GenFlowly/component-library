import {
  AgentGraph,
  AgentGraphNode,
  APPROVAL_NODE_TYPE,
  ConditionalEdgeSpec,
  ConditionType,
  DEFAULT_ROUTE_LABEL,
  EdgesJson,
  END_NODE_ID,
  NodeConditional,
  TOOL_EXECUTOR_NODE_TYPE,
} from '../GraphEditorWidget/types';
import {
  conditionRouteLabels,
  editorStateToGraph,
  graphToEditorState,
  nextTempNodeId,
  parseEdgesJson,
  parseLayoutJson,
} from '../GraphEditorWidget/serialization';
import { applyAutoLayout } from '../GraphEditorWidget/autoLayout';

/**
 * The Steps view's reading of an agent graph: the steps from the entry point
 * to END, top to bottom. An LLM step's tool loop (the Tools step its
 * `builtin` route runs) belongs to the step and is not a row; a routing step
 * is followed by a route block with one lane per route; the steps inside a
 * flow step (Parallel, For each, Loop) belong to it and are not rows.
 */
export type StepRow =
  | { kind: 'step'; nodeId: string }
  | {
      kind: 'route';
      fromId: string;
      conditionKey: string;
      conditionType: ConditionType;
      lanes: RouteLane[];
      /** Where the lanes meet again; undefined when they never do. */
      mergeId?: string;
    };

export type RouteRow = Extract<StepRow, { kind: 'route' }>;

export interface RouteLane {
  label: string;
  rows: StepRow[];
  /** The lane goes to a step placed elsewhere (e.g. back up the list). */
  jumpsTo?: string;
  /** The lane ends the run instead of meeting the other lanes. */
  endsRun: boolean;
}

export interface StepsLayout {
  rows: StepRow[];
  /** LLM step id → the Tools steps its tool loop runs. */
  toolsOf: Record<string, string[]>;
  /** Steps on no path from the entry point. */
  unplaced: string[];
}

/** Where "Add a step" puts the new step. */
export type InsertPosition =
  | { at: 'start' }
  | { at: 'after'; nodeId: string }
  | { at: 'lane'; fromId: string; label: string }
  | { at: 'afterRoute'; fromId: string };

export const FLOW_NODE_TYPES: readonly string[] = [
  'PARALLEL',
  'FOR_EACH',
  'LOOP',
];

export function parseConfig(
  node: AgentGraphNode | undefined
): Record<string, unknown> {
  if (!node) return {};
  try {
    const parsed = JSON.parse(node.config || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? parsed
      : {};
  } catch {
    return {};
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

/** The steps a flow step holds: its Parallel branches, or its For each / Loop steps. */
export function flowStepIds(node: AgentGraphNode | undefined): string[] {
  if (!node || !FLOW_NODE_TYPES.includes(node.nodeType)) return [];
  const config = parseConfig(node);
  const branches = Array.isArray(config.branches)
    ? (config.branches as unknown[]).flatMap(strings)
    : [];
  return [...branches, ...strings(config.steps)];
}

function innerStepIds(graph: AgentGraph): Set<string> {
  return new Set(graph.nodes.flatMap(flowStepIds));
}

export function edgesOf(graph: AgentGraph): EdgesJson {
  const parsed = parseEdgesJson(graph.edges);
  return {
    edges: parsed.edges.map(e => ({ ...e })),
    conditional_edges: parsed.conditional_edges.map(c => ({
      ...c,
      routes: { ...c.routes },
    })),
  };
}

export function withEdges(graph: AgentGraph, edges: EdgesJson): AgentGraph {
  return { ...graph, edges: JSON.stringify(edges) };
}

function isToolRoute(c: ConditionalEdgeSpec): boolean {
  return c.condition_type === 'tool_route';
}

/** Where a step goes next on the main line: its plain edge, or its tool loop's `none` route. */
function nextOf(edges: EdgesJson, id: string): string | undefined {
  const plain = edges.edges.find(e => e.from === id);
  if (plain) return plain.to;
  const cond = edges.conditional_edges.find(c => c.from === id);
  if (cond && isToolRoute(cond)) return cond.routes.none || undefined;
  return undefined;
}

function forwardPath(edges: EdgesJson, start: string | undefined): string[] {
  const path: string[] = [];
  let cur = start;
  while (cur && cur !== END_NODE_ID && !path.includes(cur)) {
    path.push(cur);
    cur = nextOf(edges, cur);
  }
  return path;
}

export function buildSteps(graph: AgentGraph): StepsLayout {
  const edges = edgesOf(graph);
  const nodeById = new Map(graph.nodes.map(n => [n.nodeId, n]));
  const inner = innerStepIds(graph);
  const placed = new Set<string>();
  const toolsOf: Record<string, string[]> = {};
  const isTools = (id: string | undefined): id is string =>
    !!id && nodeById.get(id)?.nodeType === TOOL_EXECUTOR_NODE_TYPE;

  const walk = (start: string | undefined, stopAt: Set<string>): StepRow[] => {
    const rows: StepRow[] = [];
    let cur = start;
    while (cur && nodeById.has(cur) && !placed.has(cur) && !stopAt.has(cur)) {
      const id: string = cur;
      placed.add(id);
      rows.push({ kind: 'step', nodeId: id });
      const cond = edges.conditional_edges.find(c => c.from === id);
      if (cond && isToolRoute(cond)) {
        const tools = cond.routes.builtin;
        if (isTools(tools) && !placed.has(tools)) {
          toolsOf[id] = [tools];
          placed.add(tools);
        }
        cur = cond.routes.none || undefined;
        continue;
      }
      if (!cond) {
        cur = nextOf(edges, id);
        continue;
      }
      const labels = conditionRouteLabels(cond);
      // An Approval step's Ask for changes lane goes back up; the others meet.
      const paths = labels
        .filter(l => !(cond.condition_type === 'approval' && l === 'changes'))
        .map(label => forwardPath(edges, cond.routes[label]));
      const mergeId = paths[0]?.find(
        pid =>
          pid !== id && !placed.has(pid) && paths.every(p => p.includes(pid))
      );
      const stop = new Set(stopAt);
      if (mergeId) stop.add(mergeId);
      const lanes: RouteLane[] = labels.map(label => {
        const target = cond.routes[label];
        const jumpsTo =
          target &&
          target !== END_NODE_ID &&
          target !== mergeId &&
          placed.has(target)
            ? target
            : undefined;
        return {
          label,
          rows: jumpsTo ? [] : walk(target, stop),
          jumpsTo,
          endsRun: !mergeId && !jumpsTo,
        };
      });
      rows.push({
        kind: 'route',
        fromId: id,
        conditionKey: cond.condition_key,
        conditionType: cond.condition_type ?? 'bool',
        lanes,
        mergeId,
      });
      cur = mergeId;
    }
    return rows;
  };

  const rows = walk(graph.entryPoint, new Set());
  const unplaced = graph.nodes
    .map(n => n.nodeId)
    .filter(id => !placed.has(id) && !inner.has(id));
  return { rows, toolsOf, unplaced };
}

/** Every row, lanes included, depth first. */
export function flattenRows(rows: StepRow[]): StepRow[] {
  return rows.flatMap(r =>
    r.kind === 'route' ? [r, ...r.lanes.flatMap(l => flattenRows(l.rows))] : [r]
  );
}

function routeRowOf(graph: AgentGraph, fromId: string): RouteRow | undefined {
  return flattenRows(buildSteps(graph).rows).find(
    (r): r is RouteRow => r.kind === 'route' && r.fromId === fromId
  );
}

type Link = { from: string; route?: string };

function linksTo(edges: EdgesJson, target: string): Link[] {
  const links: Link[] = edges.edges
    .filter(e => e.to === target)
    .map(e => ({ from: e.from }));
  edges.conditional_edges.forEach(c => {
    Object.entries(c.routes).forEach(([route, to]) => {
      if (to === target) links.push({ from: c.from, route });
    });
  });
  return links;
}

function retarget(edges: EdgesJson, links: Link[], to: string): void {
  links.forEach(link => {
    if (link.route === undefined) {
      const edge = edges.edges.find(e => e.from === link.from);
      if (edge) edge.to = to;
    } else {
      const cond = edges.conditional_edges.find(c => c.from === link.from);
      if (cond) cond.routes[link.route] = to;
    }
  });
}

/** The links "Add a step" at `position` cuts, and where they lead today. */
function insertionPoint(
  graph: AgentGraph,
  edges: EdgesJson,
  position: Exclude<InsertPosition, { at: 'start' }>
): { links: Link[]; to: string } {
  if (position.at === 'lane') {
    const cond = edges.conditional_edges.find(c => c.from === position.fromId);
    if (!cond) throw new Error(`Step "${position.fromId}" has no routes.`);
    return {
      links: [{ from: position.fromId, route: position.label }],
      to: cond.routes[position.label] || END_NODE_ID,
    };
  }
  if (position.at === 'afterRoute') {
    const mergeId = routeRowOf(graph, position.fromId)?.mergeId;
    if (!mergeId) {
      throw new Error(
        'The routes never meet again; add the step inside a route.'
      );
    }
    return { links: linksTo(edges, mergeId), to: mergeId };
  }
  const id = position.nodeId;
  const plain = edges.edges.find(e => e.from === id);
  if (plain) return { links: [{ from: id }], to: plain.to };
  const cond = edges.conditional_edges.find(c => c.from === id);
  if (cond && isToolRoute(cond)) {
    return {
      links: [{ from: id, route: 'none' }],
      to: cond.routes.none || END_NODE_ID,
    };
  }
  if (cond)
    throw new Error(
      'A routing step continues in its routes; add the step inside a route.'
    );
  return { links: [], to: END_NODE_ID };
}

/** Points the step's way out (its plain edge, or its tool loop's `none` route) at `to`. */
function continueTo(edges: EdgesJson, id: string, to: string): void {
  const toolCond = edges.conditional_edges.find(
    c => c.from === id && isToolRoute(c)
  );
  if (toolCond) {
    toolCond.routes.none = to;
    return;
  }
  edges.edges = edges.edges.filter(e => e.from !== id);
  edges.edges.push({ from: id, to });
}

function attach(
  graph: AgentGraph,
  node: AgentGraphNode,
  position: InsertPosition
): AgentGraph {
  const edges = edgesOf(graph);
  const nodes = graph.nodes.some(n => n.nodeId === node.nodeId)
    ? graph.nodes
    : [...graph.nodes, node];
  if (position.at === 'start') {
    continueTo(edges, node.nodeId, graph.entryPoint || END_NODE_ID);
    return { ...withEdges(graph, edges), nodes, entryPoint: node.nodeId };
  }
  const point = insertionPoint(graph, edges, position);
  if (point.links.length === 0 && position.at === 'after') {
    edges.edges.push({ from: position.nodeId, to: node.nodeId });
  } else {
    retarget(edges, point.links, node.nodeId);
  }
  continueTo(edges, node.nodeId, point.to);
  return { ...withEdges(graph, edges), nodes };
}

/** A new step of `nodeType` named `name`, with `config` (JSON). */
export function newStep(
  graph: AgentGraph,
  nodeType: string,
  name: string,
  config: string = '{}'
): AgentGraphNode {
  return {
    nodeId: nextTempNodeId(graph.nodes.map(n => n.nodeId)),
    nodeType,
    name,
    config,
  };
}

export function insertStep(
  graph: AgentGraph,
  node: AgentGraphNode,
  position: InsertPosition
): AgentGraph {
  return attach(graph, node, position);
}

/**
 * Takes a step off the path: every link into it now leads where it led (for
 * a routing step, where its routes meet again, else its first route). With
 * `keep`, the step stays in the graph (to be attached elsewhere) with its
 * tool loop; otherwise it goes, with its own tool loop and the steps inside
 * it.
 */
function detach(graph: AgentGraph, id: string, keep: boolean): AgentGraph {
  const edges = edgesOf(graph);
  const layout = buildSteps(graph);
  const node = graph.nodes.find(n => n.nodeId === id);
  const routing = edges.conditional_edges.find(
    c => c.from === id && !isToolRoute(c)
  );
  const next = routing
    ? (routeRowOf(graph, id)?.mergeId ?? Object.values(routing.routes)[0])
    : nextOf(edges, id);
  const to = next || END_NODE_ID;
  const tools = layout.toolsOf[id] ?? [];
  retarget(
    edges,
    linksTo(edges, id).filter(l => l.from !== id && !tools.includes(l.from)),
    to
  );

  const sharedTools = (t: string) =>
    edges.conditional_edges.some(c => c.from !== id && c.routes.builtin === t);
  const gone = new Set(
    keep
      ? []
      : [id, ...tools.filter(t => !sharedTools(t)), ...flowStepIds(node)]
  );
  if (keep) {
    edges.edges = edges.edges.filter(e => e.from !== id);
    const toolCond = edges.conditional_edges.find(
      c => c.from === id && isToolRoute(c)
    );
    if (toolCond) toolCond.routes.none = END_NODE_ID;
  }
  edges.edges = edges.edges.filter(e => !gone.has(e.from) && !gone.has(e.to));
  edges.conditional_edges = edges.conditional_edges.filter(
    c => !gone.has(c.from)
  );
  const entryPoint =
    graph.entryPoint === id ? (to === END_NODE_ID ? '' : to) : graph.entryPoint;
  return {
    ...withEdges(graph, edges),
    entryPoint,
    nodes: graph.nodes.filter(n => !gone.has(n.nodeId)),
  };
}

export function removeStep(graph: AgentGraph, id: string): AgentGraph {
  return withoutLostApprovalSteps(detach(graph, id, false));
}

/**
 * An Approval step whose shown or Send back step is gone forgets it; without
 * a Send back step it has no Ask for changes route.
 */
function withoutLostApprovalSteps(graph: AgentGraph): AgentGraph {
  const ids = new Set(graph.nodes.map(n => n.nodeId));
  const edges = edgesOf(graph);
  let changed = false;
  const nodes = graph.nodes.map(n => {
    if (n.nodeType !== APPROVAL_NODE_TYPE) return n;
    const config = { ...parseConfig(n) };
    const lost = (key: string) =>
      typeof config[key] === 'string' &&
      config[key] !== '' &&
      !ids.has(config[key] as string);
    const lostShow = lost('show');
    const lostSendBack = lost('send_back');
    if (!lostShow && !lostSendBack) return n;
    if (lostShow) delete config.show;
    if (lostSendBack) {
      delete config.send_back;
      const cond = edges.conditional_edges.find(c => c.from === n.nodeId);
      if (cond) delete cond.routes.changes;
    }
    changed = true;
    return { ...n, config: JSON.stringify(config) };
  });
  return changed ? { ...withEdges(graph, edges), nodes } : graph;
}

function routes(graph: AgentGraph, id: string): boolean {
  return parseEdgesJson(graph.edges).conditional_edges.some(
    c => c.from === id && !isToolRoute(c)
  );
}

/** The step a step can swap places with, or undefined when it can't move that way. */
function swapTarget(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): string | undefined {
  const order = buildSteps(graph).rows.flatMap(r =>
    r.kind === 'step' ? [r.nodeId] : ['']
  );
  const at = order.indexOf(id);
  const other = order[direction === 'up' ? at - 1 : at + 1];
  if (at < 0 || !other || routes(graph, id) || routes(graph, other)) {
    return undefined;
  }
  return other;
}

export function canMoveStep(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): boolean {
  return swapTarget(graph, id, direction) !== undefined;
}

/**
 * Moves a top-level step one place up or down, past a neighbour that doesn't
 * route. Returns the graph unchanged when it can't move that way.
 */
export function moveStep(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): AgentGraph {
  const other = swapTarget(graph, id, direction);
  if (!other) return graph;
  const node = graph.nodes.find(n => n.nodeId === id)!;
  const detached = detach(graph, id, true);
  if (direction === 'down') {
    return attach(detached, node, { at: 'after', nodeId: other });
  }
  const order = buildSteps(graph).rows.flatMap(r =>
    r.kind === 'step' ? [r.nodeId] : []
  );
  const before = order[order.indexOf(other) - 1];
  return attach(
    detached,
    node,
    before ? { at: 'after', nodeId: before } : { at: 'start' }
  );
}

export function renameStep(
  graph: AgentGraph,
  id: string,
  name: string
): AgentGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(n => (n.nodeId === id ? { ...n, name } : n)),
  };
}

export function setStepConfig(
  graph: AgentGraph,
  id: string,
  config: string
): AgentGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(n => (n.nodeId === id ? { ...n, config } : n)),
  };
}

/** The step's routing as the step settings edit it; null when it doesn't route. */
export function conditionalOf(
  graph: AgentGraph,
  id: string
): NodeConditional | null {
  const cond = parseEdgesJson(graph.edges).conditional_edges.find(
    c => c.from === id
  );
  if (!cond) return null;
  return {
    key: cond.condition_key,
    type: cond.condition_type ?? 'bool',
    routes: conditionRouteLabels(cond),
  };
}

/**
 * Applies a routing change from the step settings. Routes keep their targets
 * (renamed ones through `renames`); a new route goes where the step went
 * before; turning routing off continues to the first route's target.
 */
export function applyConditional(
  graph: AgentGraph,
  id: string,
  conditional: NodeConditional | null,
  renames: Record<string, string> = {}
): AgentGraph {
  const edges = edgesOf(graph);
  const old = edges.conditional_edges.find(c => c.from === id);
  const plain = edges.edges.find(e => e.from === id);
  if (!conditional) {
    if (old) {
      edges.conditional_edges = edges.conditional_edges.filter(c => c !== old);
      const first = Object.values(old.routes).find(Boolean) || END_NODE_ID;
      edges.edges.push({ from: id, to: first });
    }
    return withEdges(graph, edges);
  }
  const oldLabelOf = Object.fromEntries(
    Object.entries(renames).map(([from, to]) => [to, from])
  );
  const fallback = plain?.to ?? END_NODE_ID;
  const nextRoutes: Record<string, string> = {};
  conditional.routes.forEach(label => {
    nextRoutes[label] =
      old?.routes[label] ?? old?.routes[oldLabelOf[label]] ?? fallback;
  });
  const spec: ConditionalEdgeSpec = {
    from: id,
    condition_key: conditional.key,
    routes: nextRoutes,
  };
  if (conditional.type !== 'bool') spec.condition_type = conditional.type;
  edges.conditional_edges = [
    ...edges.conditional_edges.filter(c => c !== old),
    spec,
  ];
  edges.edges = edges.edges.filter(e => e.from !== id);
  return withEdges(graph, edges);
}

/** Adds a route to a step that routes by value; it ends the run until a step is added to it. */
export function addRoute(
  graph: AgentGraph,
  id: string,
  label: string
): AgentGraph {
  const edges = edgesOf(graph);
  const cond = edges.conditional_edges.find(c => c.from === id);
  const name = label.trim();
  if (
    !cond ||
    cond.condition_type !== 'value' ||
    !name ||
    name in cond.routes
  ) {
    return graph;
  }
  const ordered: Record<string, string> = {};
  Object.entries(cond.routes).forEach(([l, to]) => {
    if (l !== DEFAULT_ROUTE_LABEL) ordered[l] = to;
  });
  ordered[name] = END_NODE_ID;
  if (DEFAULT_ROUTE_LABEL in cond.routes) {
    ordered[DEFAULT_ROUTE_LABEL] = cond.routes[DEFAULT_ROUTE_LABEL];
  }
  cond.routes = ordered;
  return withEdges(graph, edges);
}

/** A blank agent: no steps yet. */
export function blankGraph(name: string): AgentGraph {
  return {
    name,
    entryPoint: '',
    maxIterations: graphToEditorState(null).state.maxIterations,
    edges: JSON.stringify({ edges: [], conditional_edges: [] }),
    nodes: [],
  };
}

/**
 * The graph exactly as the Graph view serializes it, so a save from either
 * view sends the same payload. Steps with no stored position (added in the
 * Steps view) get one from the auto-layout; steps someone placed keep theirs.
 */
export function canonicalGraph(graph: AgentGraph): AgentGraph {
  const { state } = graphToEditorState(graph);
  const positions = parseLayoutJson(graph.layout).positions;
  if (graph.nodes.every(n => positions[n.nodeId])) {
    return editorStateToGraph(state);
  }
  const laidOut = new Map(
    applyAutoLayout(state.nodes, state.edges).map(n => [n.id, n])
  );
  const nodes = state.nodes.map(n =>
    positions[n.id] ? n : (laidOut.get(n.id) ?? n)
  );
  return editorStateToGraph({ ...state, nodes });
}
