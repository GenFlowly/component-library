import {
  AgentGraph,
  AgentGraphNode,
  APPROVAL_NODE_TYPE,
  NodeKind,
} from '../GraphEditorWidget/types';
import {
  applyConditional,
  buildSteps,
  edgesOf,
  flattenRows,
  InsertPosition,
  insertStep,
  newStep,
  parseConfig,
  setStepConfig,
  withEdges,
} from './stepsModel';

/**
 * An Approval step: no model call; it shows an earlier step's response and
 * waits. Its conditional edge (type "approval") sends Approved and Not
 * approved on, and Ask for changes back to its Send back step, the one way
 * back a graph may hold.
 */
export const DEFAULT_APPROVAL_QUESTION = 'Approve this?';
export const DEFAULT_APPROVAL_ROUNDS = 3;
export const MAX_APPROVAL_ROUNDS = 5;

export interface ApprovalSettingsValue {
  /** The earlier step whose response the person reads; '' until picked. */
  show: string;
  question: string;
  /** The LLM step that rewrites on Ask for changes; '' for none. */
  sendBack: string;
  rounds: number;
}

export function isApprovalStep(node: AgentGraphNode | undefined): boolean {
  return node?.nodeType === APPROVAL_NODE_TYPE;
}

export function approvalOf(
  node: AgentGraphNode | undefined
): ApprovalSettingsValue {
  const config = parseConfig(node);
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  const rounds = config.max_rounds;
  return {
    show: text(config.show),
    question: text(config.question),
    sendBack: text(config.send_back),
    rounds:
      typeof rounds === 'number' && Number.isInteger(rounds)
        ? rounds
        : DEFAULT_APPROVAL_ROUNDS,
  };
}

/** Every step that runs before `id`, Approval steps' Ask for changes routes left out. */
export function stepsBefore(graph: AgentGraph, id: string): Set<string> {
  const edges = edgesOf(graph);
  const into = new Map<string, string[]>();
  const link = (from: string, to: string) => {
    if (to) into.set(to, [...(into.get(to) ?? []), from]);
  };
  edges.edges.forEach(e => link(e.from, e.to));
  edges.conditional_edges.forEach(c =>
    Object.entries(c.routes).forEach(([label, to]) => {
      if (c.condition_type === 'approval' && label === 'changes') return;
      link(c.from, to);
    })
  );
  const seen = new Set<string>();
  const stack = [...(into.get(id) ?? [])];
  while (stack.length > 0) {
    const next = stack.pop() as string;
    if (next !== id && !seen.has(next)) {
      seen.add(next);
      stack.push(...(into.get(next) ?? []));
    }
  }
  return seen;
}

/**
 * What an Approval step can show (earlier steps that write a response) and
 * send back to (earlier LLM steps, up to the one it shows), top to bottom.
 */
export function approvalChoices(
  graph: AgentGraph,
  id: string,
  kindOf: (nodeType: string) => NodeKind | undefined,
  show: string
): { show: AgentGraphNode[]; sendBack: AgentGraphNode[] } {
  const before = stepsBefore(graph, id);
  const beforeShow = show ? stepsBefore(graph, show) : new Set<string>();
  const nodeById = new Map(graph.nodes.map(n => [n.nodeId, n]));
  const earlier = flattenRows(buildSteps(graph).rows).flatMap(r =>
    r.kind === 'step' && before.has(r.nodeId)
      ? (nodeById.get(r.nodeId) ?? [])
      : []
  );
  const kind = (n: AgentGraphNode) => kindOf(n.nodeType) ?? 'llm';
  return {
    show: earlier.filter(n => kind(n) === 'llm' || kind(n) === 'coding'),
    sendBack: earlier.filter(
      n => kind(n) === 'llm' && (n.nodeId === show || beforeShow.has(n.nodeId))
    ),
  };
}

/** An Approval step's decisions: Approved and Not approved go on where the step went. */
const APPROVAL_ROUTES = {
  key: '',
  type: 'approval' as const,
  routes: ['approved', 'not_approved'],
};

/**
 * Writes the step's settings, and its Ask for changes route to its Send back
 * step (none without one). A step without its decisions' edge gets one.
 */
export function setApproval(
  graph: AgentGraph,
  id: string,
  value: ApprovalSettingsValue
): AgentGraph {
  const node = graph.nodes.find(n => n.nodeId === id);
  const config: Record<string, unknown> = { ...parseConfig(node) };
  const put = (key: string, v: unknown) => {
    if (v === '' || v === undefined) delete config[key];
    else config[key] = v;
  };
  put('show', value.show);
  put('question', value.question);
  put('send_back', value.sendBack);
  put('max_rounds', value.rounds);
  let next = setStepConfig(graph, id, JSON.stringify(config));
  if (!edgesOf(next).conditional_edges.some(c => c.from === id)) {
    next = applyConditional(next, id, APPROVAL_ROUTES);
  }
  const edges = edgesOf(next);
  const cond = edges.conditional_edges.find(c => c.from === id);
  if (!cond) return next;
  if (value.sendBack) cond.routes.changes = value.sendBack;
  else delete cond.routes.changes;
  return withEdges(next, edges);
}

/**
 * A new Approval step at `position`: it shows the nearest earlier step with
 * a response and sends back to it when that's an LLM step; Approved and Not
 * approved both go on where the run went.
 */
export function insertApprovalStep(
  graph: AgentGraph,
  name: string,
  position: InsertPosition,
  kindOf: (nodeType: string) => NodeKind | undefined
): { graph: AgentGraph; node: AgentGraphNode } {
  const node = newStep(
    graph,
    APPROVAL_NODE_TYPE,
    name,
    JSON.stringify({
      question: DEFAULT_APPROVAL_QUESTION,
      max_rounds: DEFAULT_APPROVAL_ROUNDS,
    })
  );
  let next = applyConditional(
    insertStep(graph, node, position),
    node.nodeId,
    APPROVAL_ROUTES
  );
  const shown = approvalChoices(next, node.nodeId, kindOf, '').show.pop();
  const show = shown?.nodeId ?? '';
  next = setApproval(next, node.nodeId, {
    show,
    question: DEFAULT_APPROVAL_QUESTION,
    sendBack: shown && (kindOf(shown.nodeType) ?? 'llm') === 'llm' ? show : '',
    rounds: DEFAULT_APPROVAL_ROUNDS,
  });
  return {
    graph: next,
    node: next.nodes.find(n => n.nodeId === node.nodeId) as AgentGraphNode,
  };
}
