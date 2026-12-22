import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { edgesOf, parseConfig, setStepConfig, withEdges } from './stepsModel';
import {
  flowsAround,
  freshKey,
  placeOf,
  renameKeyReferences,
} from './flowModel';
import { stepsBefore } from './approvalModel';
import {
  askBeforeNames,
  isAnsweringStep,
  stepToolNames,
  stepToolsSource,
} from './stepTools';

/** The value the answering step writes: the answer the person sees. */
export const ANSWER_KEY = 'generated_response';

/** A step can be made the answering one where it runs on its own: not inside a flow step. */
export function canAnswer(graph: AgentGraph, id: string): boolean {
  return graph.nodes.some(n => n.nodeId === id) && !placeOf(graph, id);
}

/** Tools the caller runs end the turn when the answer is being written, else go on. */
function withCallerRoute(
  graph: AgentGraph,
  id: string,
  answering: boolean
): AgentGraph {
  const edges = edgesOf(graph);
  const route = edges.conditional_edges.find(
    c => c.from === id && c.condition_type === 'tool_route'
  );
  if (!route) return graph;
  const caller = answering ? END_NODE_ID : route.routes.none || END_NODE_ID;
  if (route.routes.caller === caller) return graph;
  route.routes.caller = caller;
  return withEdges(graph, edges);
}

/**
 * Makes a top-level step the one that answers: it writes the answer, and the
 * steps that read its value read the answer. A top-level step that answered
 * in the same run (before or after it) keeps its response under a name of its
 * own, after the step ("Draft" → draft): the steps after it that read the
 * answer read that name, and its tools move onto its own list. A step in
 * another route lane keeps its answer: only one lane runs.
 *
 * `renames` lists the values renamed, in the order they apply.
 */
export function makeAnsweringStep(
  graph: AgentGraph,
  id: string
): { graph: AgentGraph; renames: { from: string; to: string }[] } {
  const node = graph.nodes.find(n => n.nodeId === id);
  if (!node || !canAnswer(graph, id) || isAnsweringStep(graph, id)) {
    return { graph, renames: [] };
  }
  /** Whether `stepId` (or the flow step it sits in) runs after `other`. */
  const runsAfter = (stepId: string, other: string) =>
    stepsBefore(graph, flowsAround(graph, stepId)[0] ?? stepId).has(other);
  const previous = graph.nodes.filter(
    n =>
      n.nodeId !== id &&
      !placeOf(graph, n.nodeId) &&
      isAnsweringStep(graph, n.nodeId) &&
      (runsAfter(id, n.nodeId) || runsAfter(n.nodeId, id))
  );

  let next = graph;
  const renames: { from: string; to: string }[] = [];
  previous.forEach(p => {
    const loopTools = stepToolsSource(next, p.nodeId).kind === 'loop';
    const tools = stepToolNames(next, p.nodeId);
    const asked = askBeforeNames(next, p.nodeId);
    const key = freshKey(next, p.name);
    next = renameKeyReferences(next, ANSWER_KEY, key, stepId =>
      runsAfter(stepId, p.nodeId)
    );
    const config: Record<string, unknown> = {
      ...parseConfig(next.nodes.find(n => n.nodeId === p.nodeId)),
      output_key: key,
    };
    // Only the answering step reads its loop's list.
    if (loopTools) {
      config.tools = tools;
      if (asked.length > 0) config.ask_before = asked;
    }
    next = withCallerRoute(
      setStepConfig(next, p.nodeId, JSON.stringify(config)),
      p.nodeId,
      false
    );
    renames.push({ from: ANSWER_KEY, to: key });
  });

  const oldKey = parseConfig(node).output_key;
  if (typeof oldKey === 'string' && oldKey) {
    next = renameKeyReferences(next, oldKey, ANSWER_KEY);
    renames.push({ from: oldKey, to: ANSWER_KEY });
  }
  next = setStepConfig(
    next,
    id,
    JSON.stringify({
      ...parseConfig(next.nodes.find(n => n.nodeId === id)),
      output_key: ANSWER_KEY,
    })
  );
  return { graph: withCallerRoute(next, id, true), renames };
}
