import { AgentGraph, AgentGraphNode } from '../GraphEditorWidget/types';
import { keyFromLabel, outputFieldsOf } from './outputContract';
import { RESERVED_KEYS } from './variables';
import {
  buildSteps,
  FLOW_NODE_TYPES,
  insertStep,
  newStep,
  parseConfig,
  removeStep,
  canMoveStep,
  moveStep,
} from './stepsModel';

/**
 * Flow steps in the Steps view: For each and Loop hold a list of steps,
 * Parallel holds branches of them. The steps inside have no edges of their
 * own; the flow step's config orders them.
 */

export interface FlowPlace {
  flowId: string;
  /** The Parallel branch; undefined for For each and Loop. */
  branch?: number;
  index: number;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
}

/** A flow step's chains: Parallel's branches, or the one list of a For each or Loop. */
export function chainsOf(node: AgentGraphNode | undefined): string[][] {
  if (!node || !FLOW_NODE_TYPES.includes(node.nodeType)) return [];
  const config = parseConfig(node);
  if (node.nodeType === 'PARALLEL') {
    return Array.isArray(config.branches)
      ? (config.branches as unknown[]).map(strings)
      : [];
  }
  return [strings(config.steps)];
}

function withChains(node: AgentGraphNode, chains: string[][]): AgentGraphNode {
  const config = { ...parseConfig(node) };
  if (node.nodeType === 'PARALLEL') config.branches = chains;
  else config.steps = chains[0] ?? [];
  return { ...node, config: JSON.stringify(config) };
}

/** Where a step sits inside a flow step, or undefined for a top-level step. */
export function placeOf(graph: AgentGraph, id: string): FlowPlace | undefined {
  for (const node of graph.nodes) {
    const chains = chainsOf(node);
    for (let c = 0; c < chains.length; c += 1) {
      const index = chains[c].indexOf(id);
      if (index >= 0) {
        return {
          flowId: node.nodeId,
          branch: node.nodeType === 'PARALLEL' ? c : undefined,
          index,
        };
      }
    }
  }
  return undefined;
}

/** The flow steps a step sits inside, outermost first. */
export function flowsAround(graph: AgentGraph, id: string): string[] {
  const around: string[] = [];
  const seen = new Set([id]);
  for (
    let place = placeOf(graph, id);
    place && !seen.has(place.flowId);
    place = placeOf(graph, place.flowId)
  ) {
    seen.add(place.flowId);
    around.unshift(place.flowId);
  }
  return around;
}

/**
 * Whether a step runs on its item's vendor and model: it sits in a For each
 * whose items each name a vendor and a model. The runtime runs it on them,
 * whatever the step's own model says.
 */
export function runsOnItemModel(graph: AgentGraph, id: string): boolean {
  const place = placeOf(graph, id);
  const owner = place && graph.nodes.find(n => n.nodeId === place.flowId);
  if (owner?.nodeType !== 'FOR_EACH') return false;
  const { items } = parseConfig(owner);
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      item =>
        !!item &&
        typeof item === 'object' &&
        'vendor' in (item as object) &&
        'model' in (item as object)
    )
  );
}

function editChains(
  graph: AgentGraph,
  flowId: string,
  edit: (chains: string[][]) => string[][]
): AgentGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(n =>
      n.nodeId === flowId
        ? withChains(n, edit(chainsOf(n).map(c => [...c])))
        : n
    ),
  };
}

function inChain(place: FlowPlace, graph: AgentGraph): string[] {
  const flow = graph.nodes.find(n => n.nodeId === place.flowId);
  return chainsOf(flow)[place.branch ?? 0] ?? [];
}

/** Adds a new step inside a flow step at `place`. */
export function insertIntoFlow(
  graph: AgentGraph,
  node: AgentGraphNode,
  place: FlowPlace
): AgentGraph {
  const nodes = graph.nodes.some(n => n.nodeId === node.nodeId)
    ? graph.nodes
    : [...graph.nodes, node];
  return editChains({ ...graph, nodes }, place.flowId, chains => {
    const c = place.branch ?? 0;
    while (chains.length <= c) chains.push([]);
    chains[c].splice(place.index, 0, node.nodeId);
    return chains;
  });
}

/** Takes a step out of its flow step's list; the node stays in the graph. */
function unlist(graph: AgentGraph, id: string): AgentGraph {
  const place = placeOf(graph, id);
  if (!place) return graph;
  return editChains(graph, place.flowId, chains =>
    chains.map(chain => chain.filter(s => s !== id))
  );
}

/** Removes a step: one inside a flow step leaves its list; a top-level one leaves the path. */
export function removeAnyStep(graph: AgentGraph, id: string): AgentGraph {
  if (!placeOf(graph, id)) return removeStep(graph, id);
  const unlisted = unlist(graph, id);
  return { ...unlisted, nodes: unlisted.nodes.filter(n => n.nodeId !== id) };
}

/** The top-level row next to a top-level step, when it is a flow step. */
function neighbourFlow(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): string | undefined {
  const order = buildSteps(graph).rows.flatMap(r =>
    r.kind === 'step' ? [r.nodeId] : ['']
  );
  const at = order.indexOf(id);
  const other = order[direction === 'up' ? at - 1 : at + 1];
  const node = graph.nodes.find(n => n.nodeId === other);
  return node && FLOW_NODE_TYPES.includes(node.nodeType) ? other : undefined;
}

/** Steps a flow step may hold. */
const FLOW_INNER_KINDS = [
  'GENERATION',
  'QUERY_ANALYZER',
  'QUERY_REWRITER',
  'RESULT_RANKER',
  'RESPONSE_GENERATOR',
  'MEMORY',
];

function canHold(graph: AgentGraph, id: string): boolean {
  const node = graph.nodes.find(n => n.nodeId === id);
  return (
    !!node &&
    FLOW_INNER_KINDS.includes(node.nodeType) &&
    parseConfig(node).output_key !== 'generated_response' &&
    !buildSteps(graph).toolsOf[id]?.length
  );
}

export function canMoveAnyStep(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): boolean {
  if (placeOf(graph, id)) return true;
  if (neighbourFlow(graph, id, direction) && canHold(graph, id)) return true;
  return canMoveStep(graph, id, direction);
}

/**
 * Moves a step one place. A top-level step moving onto a flow step goes
 * inside it (first going down, last going up); a step inside moves within
 * its list, and past either end it moves out, before or after the flow step.
 */
export function moveAnyStep(
  graph: AgentGraph,
  id: string,
  direction: 'up' | 'down'
): AgentGraph {
  const place = placeOf(graph, id);
  const node = graph.nodes.find(n => n.nodeId === id);
  if (!node) return graph;
  if (place) {
    const chain = inChain(place, graph);
    const to = place.index + (direction === 'up' ? -1 : 1);
    if (to >= 0 && to < chain.length) {
      return editChains(graph, place.flowId, chains => {
        const c = chains[place.branch ?? 0];
        [c[place.index], c[to]] = [c[to], c[place.index]];
        return chains;
      });
    }
    const out = unlist(graph, id);
    if (direction === 'down') {
      return insertStep(out, node, { at: 'after', nodeId: place.flowId });
    }
    const order = buildSteps(out).rows.flatMap(r =>
      r.kind === 'step' ? [r.nodeId] : []
    );
    const before = order[order.indexOf(place.flowId) - 1];
    return insertStep(
      out,
      node,
      before ? { at: 'after', nodeId: before } : { at: 'start' }
    );
  }
  const flowId = neighbourFlow(graph, id, direction);
  if (flowId && canHold(graph, id)) {
    const off = removeStep(graph, id);
    const flow = off.nodes.find(n => n.nodeId === flowId);
    const index = direction === 'down' ? 0 : (chainsOf(flow)[0] ?? []).length;
    return insertIntoFlow(off, node, {
      flowId,
      branch: flow?.nodeType === 'PARALLEL' ? 0 : undefined,
      index,
    });
  }
  return moveStep(graph, id, direction);
}

const KEY = /[^a-z0-9]+/g;

function uniqueKey(base: string, taken: Set<string>): string {
  const clean =
    base
      .toLowerCase()
      .replace(KEY, '_')
      .replace(/^_+|_+$/g, '') || 'result';
  let key = clean;
  for (let n = 2; taken.has(key); n += 1) key = `${clean}_${n}`;
  taken.add(key);
  return key;
}

/** A key for a step's output that no step writes yet: "result", "result_2"… */
export function freshKey(graph: AgentGraph, base: string): string {
  return uniqueKey(base, keysInUse(graph));
}

/** The names steps write their values under, and the run's own. */
export function keysInUse(graph: AgentGraph): Set<string> {
  const keys = new Set<string>(RESERVED_KEYS);
  graph.nodes.forEach(n => {
    const c = parseConfig(n);
    ['output_key', 'saves'].forEach(k => {
      if (typeof c[k] === 'string') keys.add(c[k] as string);
    });
    outputFieldsOf(c).forEach(f => keys.add(f.key));
    if (typeof c.blind === 'string') {
      keys.add(c.blind);
      keys.add(`${c.blind}_key`);
    }
  });
  return keys;
}

/**
 * A new flow step with what it needs to be valid: an LLM step inside (two
 * branches for Parallel), the key its results go to, and a Loop's exit route
 * and pass cap.
 */
export function newFlow(
  graph: AgentGraph,
  nodeType: string,
  name: string,
  innerName: string
): { graph: AgentGraph; flow: AgentGraphNode } {
  const taken = keysInUse(graph);
  const inner = (g: AgentGraph, label: string, key: string, template: string) =>
    newStep(
      g,
      'GENERATION',
      label,
      JSON.stringify({
        input_template: template,
        response_format: 'text',
        output_key: key,
      })
    );
  let next = graph;
  const add = (node: AgentGraphNode) => {
    next = { ...next, nodes: [...next.nodes, node] };
    return node;
  };
  if (nodeType === 'PARALLEL') {
    const a = add(
      inner(
        next,
        `${innerName} 1`,
        uniqueKey('branch_1', taken),
        '{original_query}'
      )
    );
    const b = add(
      inner(
        next,
        `${innerName} 2`,
        uniqueKey('branch_2', taken),
        '{original_query}'
      )
    );
    const flow = newStep(
      next,
      nodeType,
      name,
      JSON.stringify({
        branches: [[a.nodeId], [b.nodeId]],
        join: [parseConfig(a).output_key, parseConfig(b).output_key],
      })
    );
    return { graph: next, flow };
  }
  if (nodeType === 'FOR_EACH') {
    const step = add(
      inner(next, innerName, uniqueKey('result', taken), '{item}')
    );
    const flow = newStep(
      next,
      nodeType,
      name,
      JSON.stringify({
        steps: [step.nodeId],
        items: [],
        saves: uniqueKey('results', taken),
      })
    );
    return { graph: next, flow };
  }
  const step = add(
    inner(next, innerName, uniqueKey('verdict', taken), '{original_query}')
  );
  const flow = newStep(
    next,
    nodeType,
    name,
    JSON.stringify({
      steps: [step.nodeId],
      exit: {
        key: parseConfig(step).output_key,
        type: 'value',
        value: 'approved',
      },
      maxPasses: 3,
    })
  );
  return { graph: next, flow };
}

/** Keeps a Parallel step's join on the keys its branches write. */
export function withJoin(graph: AgentGraph, flowId: string): AgentGraph {
  const flow = graph.nodes.find(n => n.nodeId === flowId);
  if (!flow || flow.nodeType !== 'PARALLEL') return graph;
  const join = chainsOf(flow)
    .flat()
    .map(id => parseConfig(graph.nodes.find(n => n.nodeId === id)).output_key)
    .filter((k): k is string => typeof k === 'string' && !!k);
  const config = { ...parseConfig(flow), join };
  return {
    ...graph,
    nodes: graph.nodes.map(n =>
      n.nodeId === flowId ? { ...n, config: JSON.stringify(config) } : n
    ),
  };
}

/** Sets keys of a flow step's config (undefined removes one). */
export function setFlowConfig(
  graph: AgentGraph,
  flowId: string,
  patch: Record<string, unknown>
): AgentGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(n => {
      if (n.nodeId !== flowId) return n;
      const config = { ...parseConfig(n) };
      Object.entries(patch).forEach(([k, v]) => {
        if (v === undefined) delete config[k];
        else config[k] = v;
      });
      return { ...n, config: JSON.stringify(config) };
    }),
  };
}

/** Adds an empty Parallel branch with one LLM step. */
export function addBranch(
  graph: AgentGraph,
  flowId: string,
  innerName: string
): AgentGraph {
  const flow = graph.nodes.find(n => n.nodeId === flowId);
  if (!flow || flow.nodeType !== 'PARALLEL') return graph;
  const taken = keysInUse(graph);
  const branch = chainsOf(flow).length;
  const node = newStep(
    graph,
    'GENERATION',
    `${innerName} ${branch + 1}`,
    JSON.stringify({
      input_template: '{original_query}',
      response_format: 'text',
      output_key: uniqueKey(`branch_${branch + 1}`, taken),
    })
  );
  return withJoin(
    insertIntoFlow(graph, node, { flowId, branch, index: 0 }),
    flowId
  );
}

/** A For each step's results shuffled and without vendor names ("blind"), named after its
 *  results: "answers" → "answers_blind". The step also writes "<blind>_key". */
export function blindOn(graph: AgentGraph, flowId: string): AgentGraph {
  const node = graph.nodes.find(n => n.nodeId === flowId);
  if (!node) return graph;
  const saves = parseConfig(node).saves;
  const base = `${typeof saves === 'string' && saves ? saves : 'results'}_blind`;
  return setFlowConfig(graph, flowId, { blind: freshKey(graph, base) });
}

/**
 * Renames the value a step writes under `from` after `label` ("Draft answer"
 * → "draft_answer"), and every step that reads it. A blank label or one that
 * names the same key changes nothing.
 */
export function renameValue(
  graph: AgentGraph,
  from: string,
  label: string
): AgentGraph {
  if (!label.trim()) return graph;
  return renameKeyReferences(graph, from, renamedKey(graph, from, label));
}

/** The key `label` gives a value now named `from`, clear of every other name. */
export function renamedKey(
  graph: AgentGraph,
  from: string,
  label: string,
  alsoFree: string[] = []
): string {
  const free = [from, ...alsoFree];
  const taken = Array.from(keysInUse(graph)).filter(k => !free.includes(k));
  return keyFromLabel(label, taken);
}

/** Renames a For each step's blind results after `label` ("Answers blind" → "answers_blind")
 *  and the steps that read them, or its "_key". A blank label changes nothing. */
export function renameBlind(
  graph: AgentGraph,
  flowId: string,
  label: string
): AgentGraph {
  const node = graph.nodes.find(n => n.nodeId === flowId);
  const current = node && parseConfig(node).blind;
  if (typeof current !== 'string' || !label.trim()) return graph;
  const key = renamedKey(graph, current, label, [`${current}_key`]);
  if (key === current) return graph;
  return renameKeyReferences(
    renameKeyReferences(
      setFlowConfig(graph, flowId, { blind: key }),
      `${current}_key`,
      `${key}_key`
    ),
    current,
    key
  );
}

/** Points every step that reads `from` at `to`: its placeholders ({from}, {from.field}) and
 *  the config values that name it (an itemsFrom, an exit key). `only` limits it to some steps. */
export function renameKeyReferences(
  graph: AgentGraph,
  from: string,
  to: string,
  only: (nodeId: string) => boolean = () => true
): AgentGraph {
  if (from === to) return graph;
  const placeholder = new RegExp(
    `\\{${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[.}])`,
    'g'
  );
  const rewrite = (value: unknown): unknown => {
    if (typeof value === 'string')
      return value === from ? to : value.replace(placeholder, `{${to}`);
    if (Array.isArray(value)) return value.map(rewrite);
    if (value && typeof value === 'object')
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, rewrite(v)])
      );
    return value;
  };
  return {
    ...graph,
    nodes: graph.nodes.map(n => {
      if (!only(n.nodeId)) return n;
      const config = parseConfig(n);
      const next = JSON.stringify(rewrite(config));
      return next === JSON.stringify(config) ? n : { ...n, config: next };
    }),
  };
}
