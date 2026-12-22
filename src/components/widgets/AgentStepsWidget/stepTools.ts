import {
  AgentGraph,
  ConditionalEdgeSpec,
  EdgesJson,
  END_NODE_ID,
  TOOL_EXECUTOR_NODE_TYPE,
} from '../GraphEditorWidget/types';
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import { buildSteps, flowStepIds, newStep, parseConfig } from './stepsModel';
import { ToolId } from './workingRules';

export interface StepTool {
  id: ToolId;
  label: string;
  /** On the collapsed list's chips. */
  chip: string;
  /** In "Uses …" and "Turn on … in Tools". */
  name: string;
  /** The runtime tool names the switch turns on together. */
  names: string[];
  meaning: string;
}

/** "Tools it may call", in order. */
export const STEP_TOOLS: StepTool[] = [
  {
    id: 'knowledge',
    label: 'Knowledge search',
    chip: 'Knowledge',
    name: 'Knowledge search',
    names: ['search_knowledge_base'],
    meaning: 'Searches your collections for anything related to the prompt.',
  },
  {
    id: 'web',
    label: 'Web search',
    chip: 'Web search',
    name: 'Web search',
    names: ['web_search'],
    meaning:
      'Looks up current public information and cites it with [n] markers.',
  },
  {
    id: 'pdf',
    label: 'PDF',
    chip: 'PDF',
    name: 'PDF',
    names: ['generate_pdf'],
    meaning: 'Makes a PDF the person can download.',
  },
  {
    id: 'todos',
    label: 'Todos',
    chip: 'Todos',
    name: 'Todos',
    names: ['write_todos'],
    meaning: 'Keeps a plan for tasks with several steps.',
  },
  {
    id: 'files',
    label: 'Scratch files',
    chip: 'Files',
    name: 'Files',
    names: ['fs_write', 'fs_read', 'fs_list'],
    meaning: 'Private notes and large results, kept for this run only.',
  },
  {
    id: 'helpers',
    label: 'Helpers',
    chip: 'Helpers',
    name: 'Helpers',
    names: ['spawn_agent'],
    meaning:
      'Hands a self-contained subtask to a helper that works on its own and reports back. Helpers can’t call helpers.',
  },
  {
    id: 'memories',
    label: 'Memories',
    chip: 'Memories',
    name: 'Memories',
    names: ['search_memories'],
    meaning:
      'Looks up what it has learned about the person. Only when they allow memory.',
  },
  {
    id: 'turns',
    label: 'Earlier turns',
    chip: 'Earlier turns',
    name: 'Earlier turns',
    names: ['read_conversation_turn'],
    meaning: 'Reads an earlier message of a long conversation word for word.',
  },
  {
    id: 'similarity',
    label: 'Similarity',
    chip: 'Similarity',
    name: 'Similarity',
    names: ['similarity'],
    meaning:
      'Groups texts that say the same thing: it embeds them and compares each pair by cosine similarity.',
  },
  {
    id: 'askUser',
    label: 'Ask the person',
    chip: 'Ask',
    name: 'Ask the person',
    names: ['ask_user'],
    meaning:
      'Stops to ask the person a question only they can answer, then goes on with the reply.',
  },
];

/** A tool of the account's own, listed in a step's Tools tab after the built-in ones. */
export interface OwnToolOption {
  /** The runtime name written to `tools`: an HTTP tool's row name, or `<connector>_<tool>` for MCP. */
  name: string;
  /** The name shown. */
  label: string;
  description?: string;
  /** Where it comes from; MCP tools group under their connector. */
  source?: { kind: 'http' | 'mcp'; name: string };
}

/** Every runtime name a built-in switch turns on. */
export const BUILT_IN_TOOL_NAMES: string[] = STEP_TOOLS.flatMap(t => t.names);

/** Own tools as the Tools tab groups them: HTTP tools first, then each MCP connector's. */
export function ownToolGroups(
  ownTools: OwnToolOption[]
): { connector?: string; tools: OwnToolOption[] }[] {
  const groups: { connector?: string; tools: OwnToolOption[] }[] = [];
  const http = ownTools.filter(t => t.source?.kind !== 'mcp');
  if (http.length > 0) groups.push({ tools: http });
  ownTools.forEach(t => {
    if (t.source?.kind !== 'mcp') return;
    const group = groups.find(g => g.connector === t.source?.name);
    if (group) group.tools.push(t);
    else groups.push({ connector: t.source.name, tools: [t] });
  });
  return groups;
}

/** The names on the list that are neither built in nor one of the account's own tools. */
export function unavailableToolNames(
  names: string[],
  ownTools: OwnToolOption[]
): string[] {
  return names.filter(
    n => !BUILT_IN_TOOL_NAMES.includes(n) && !ownTools.some(t => t.name === n)
  );
}

/**
 * What a Tools step with no `tools` list runs: the built-ins the runtime
 * enables by default (the others must be named).
 */
const UNLISTED_TOOLS_STEP_RUNS = [
  'generate_pdf',
  'web_search',
  'search_knowledge_base',
];

export const DEFAULT_SEARCHES_PER_TURN = 3;

/** The runtime's own, when the step sets none. */
export const DEFAULT_SIMILARITY_THRESHOLD = 0.85;

/** The step writes the answer: its output goes back to the chat. */
export function isAnsweringStep(graph: AgentGraph, id: string): boolean {
  const node = graph.nodes.find(n => n.nodeId === id);
  return parseConfig(node).output_key === 'generated_response';
}

function stringList(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : undefined;
}

/** The flow step (Parallel, For each, Loop) holding the step, if any. */
function ownerOf(graph: AgentGraph, id: string) {
  return graph.nodes.find(n => flowStepIds(n).includes(id));
}

function edgesOf(graph: AgentGraph): EdgesJson {
  const parsed = parseEdgesJson(graph.edges);
  return {
    edges: parsed.edges.map(e => ({ ...e })),
    conditional_edges: parsed.conditional_edges.map(c => ({
      ...c,
      routes: { ...c.routes },
    })),
  };
}

function setConfig(
  graph: AgentGraph,
  id: string,
  patch: Record<string, unknown>
): AgentGraph {
  return {
    ...graph,
    nodes: graph.nodes.map(n => {
      if (n.nodeId !== id) return n;
      const config = { ...parseConfig(n) };
      Object.entries(patch).forEach(([key, value]) => {
        if (value === undefined) delete config[key];
        else config[key] = value;
      });
      return { ...n, config: JSON.stringify(config) };
    }),
  };
}

/** The Tools steps the step's tool loop runs, when no other step uses them. */
function ownLoop(graph: AgentGraph, id: string): string[] {
  const loop = buildSteps(graph).toolsOf[id] ?? [];
  const edges = parseEdgesJson(graph.edges);
  return loop.filter(
    t =>
      !edges.conditional_edges.some(
        c => c.from !== id && c.routes.builtin === t
      )
  );
}

export type StepToolsSource =
  /** The step's own `tools` list. */
  | { kind: 'own' }
  /** The answering step without a list runs what its loop's Tools steps run. */
  | { kind: 'loop'; toolsSteps: string[] }
  /** The step can't call tools where it is; `reason` says why. */
  | { kind: 'blocked'; reason: 'routes' | 'parallel' };

/** Where the step's tool switches read and write. */
export function stepToolsSource(
  graph: AgentGraph,
  id: string
): StepToolsSource {
  const owner = ownerOf(graph, id);
  if (owner) {
    return owner.nodeType === 'PARALLEL'
      ? { kind: 'blocked', reason: 'parallel' }
      : { kind: 'own' };
  }
  const node = graph.nodes.find(n => n.nodeId === id);
  const listed = stringList(parseConfig(node).tools) !== undefined;
  const loop = ownLoop(graph, id);
  if (!listed && isAnsweringStep(graph, id) && loop.length > 0) {
    return { kind: 'loop', toolsSteps: loop };
  }
  const hasLoop = (buildSteps(graph).toolsOf[id] ?? []).length > 0;
  const routes = parseEdgesJson(graph.edges).conditional_edges.some(
    c => c.from === id && c.condition_type !== 'tool_route'
  );
  return routes && !hasLoop
    ? { kind: 'blocked', reason: 'routes' }
    : { kind: 'own' };
}

/** The runtime tool names the step may call. */
export function stepToolNames(graph: AgentGraph, id: string): string[] {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return [];
  if (source.kind === 'own') {
    const node = graph.nodes.find(n => n.nodeId === id);
    return stringList(parseConfig(node).tools) ?? [];
  }
  const names: string[] = [];
  source.toolsSteps.forEach(t => {
    const listed = stringList(
      parseConfig(graph.nodes.find(n => n.nodeId === t)).tools
    );
    (listed ?? UNLISTED_TOOLS_STEP_RUNS).forEach(name => {
      if (!names.includes(name)) names.push(name);
    });
  });
  return names;
}

export function isToolOn(names: string[], tool: StepTool): boolean {
  return tool.names.some(n => names.includes(n));
}

/** Why a step can't call a tool where it is. */
export type ToolUnavailable =
  /** It routes by a value: no tool here (stepToolsSource's 'routes'). */
  | 'routes'
  /** It sits in a Parallel branch: no tool here. */
  | 'parallel'
  /** It sits in a For each or Loop step, which can't use helpers yet. */
  | 'innerHelpers'
  /** It sits in a For each or Loop step: a reply would run every branch again. */
  | 'innerAskUser';

/**
 * Why the step can't turn this tool on where it is, or null when it can. Every
 * step lists every tool; these are the ones its switch can't turn on.
 */
export function toolUnavailable(
  graph: AgentGraph,
  id: string,
  tool: StepTool
): ToolUnavailable | null {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return source.reason;
  if (ownerOf(graph, id)) {
    if (tool.id === 'helpers') return 'innerHelpers';
    if (tool.id === 'askUser') return 'innerAskUser';
  }
  return null;
}

/** Gives a top-level step a tool loop: a Tools step its `builtin` route runs, then back. */
function wireToolLoop(graph: AgentGraph, id: string): AgentGraph {
  const edges = edgesOf(graph);
  const plain = edges.edges.find(e => e.from === id);
  const next = plain?.to ?? END_NODE_ID;
  const names = graph.nodes.map(n => n.name);
  let name = 'Tools';
  for (let n = 2; names.includes(name); n += 1) name = `Tools ${n}`;
  // An empty list: the loop runs the step's own tools and turns on no others.
  const tools = newStep(
    graph,
    TOOL_EXECUTOR_NODE_TYPE,
    name,
    JSON.stringify({ tools: [] })
  );
  const route: ConditionalEdgeSpec = {
    from: id,
    condition_key: 'tool_calls',
    condition_type: 'tool_route',
    routes: {
      builtin: tools.nodeId,
      // Tools the caller runs end the turn when the answer is being written.
      caller: isAnsweringStep(graph, id) ? END_NODE_ID : next,
      none: next,
    },
  };
  edges.edges = [
    ...edges.edges.filter(e => e.from !== id),
    { from: tools.nodeId, to: id },
  ];
  edges.conditional_edges = [...edges.conditional_edges, route];
  return {
    ...graph,
    nodes: [...graph.nodes, tools],
    edges: JSON.stringify(edges),
  };
}

/** Takes the step's own tool loop away: the step goes straight on. */
function unwireToolLoop(graph: AgentGraph, id: string): AgentGraph {
  const loop = ownLoop(graph, id);
  if (loop.length === 0) return graph;
  const edges = edgesOf(graph);
  const route = edges.conditional_edges.find(
    c => c.from === id && c.condition_type === 'tool_route'
  );
  const next = route?.routes.none || END_NODE_ID;
  edges.conditional_edges = edges.conditional_edges.filter(c => c !== route);
  edges.edges = [
    ...edges.edges.filter(e => !loop.includes(e.from) && !loop.includes(e.to)),
    { from: id, to: next },
  ];
  return {
    ...graph,
    nodes: graph.nodes.filter(n => !loop.includes(n.nodeId)),
    edges: JSON.stringify(edges),
  };
}

/**
 * Sets the runtime tool names the step may call. A step with its own list
 * (any step but the answering one, and every step inside a For each or Loop)
 * keeps them there, and a top-level one gets a tool loop with its first tool
 * and loses it with its last. The answering step without a list keeps them
 * on its loop's Tools step.
 */
export function setStepToolNames(
  graph: AgentGraph,
  id: string,
  names: string[]
): AgentGraph {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return graph;
  // A tool the step can't call any more asks nothing.
  const asked = askBeforeNames(graph, id).filter(n => names.includes(n));
  const askBefore = asked.length > 0 ? asked : undefined;
  if (source.kind === 'loop') {
    return source.toolsSteps.reduce(
      (g, t) => setConfig(g, t, { tools: names, ask_before: askBefore }),
      graph
    );
  }
  // An empty list, not none: without one the answering step would call
  // whatever the graph's other Tools steps run.
  const next = setConfig(graph, id, { tools: names, ask_before: askBefore });
  if (ownerOf(graph, id)) return next;
  const hasLoop = (buildSteps(next).toolsOf[id] ?? []).length > 0;
  if (names.length > 0 && !hasLoop) return wireToolLoop(next, id);
  if (names.length === 0 && hasLoop) return unwireToolLoop(next, id);
  return next;
}

/** The runtime tool names the step asks the person about before each call. */
export function askBeforeNames(graph: AgentGraph, id: string): string[] {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return [];
  const listOf = (stepId: string) =>
    stringList(
      parseConfig(graph.nodes.find(n => n.nodeId === stepId)).ask_before
    ) ?? [];
  if (source.kind === 'own') return listOf(id);
  const names: string[] = [];
  source.toolsSteps.forEach(t =>
    listOf(t).forEach(name => {
      if (!names.includes(name)) names.push(name);
    })
  );
  return names;
}

/**
 * Whether the tool's calls can wait for the person's approval here: Ask the
 * person already asks, and a step inside a flow step can't pause.
 */
export function canAskBefore(
  graph: AgentGraph,
  id: string,
  tool: StepTool
): boolean {
  return tool.id !== 'askUser' && stepCanAsk(graph, id);
}

/** Whether the step's tool calls can wait for the person's approval at all (own tools ask here). */
export function stepCanAsk(graph: AgentGraph, id: string): boolean {
  return !ownerOf(graph, id) && stepToolsSource(graph, id).kind !== 'blocked';
}

export function isAskedBefore(names: string[], tool: StepTool): boolean {
  return tool.names.some(n => names.includes(n));
}

/** Turns a tool's "Ask before using" on or off, where the step's tool list lives. */
export function setAskBefore(
  graph: AgentGraph,
  id: string,
  tool: StepTool,
  on: boolean
): AgentGraph {
  return setAskBeforeNames(graph, id, tool.names, on);
}

/** Turns "Ask before using" on or off for these runtime names together. */
export function setAskBeforeNames(
  graph: AgentGraph,
  id: string,
  toolNames: string[],
  on: boolean
): AgentGraph {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return graph;
  const kept = askBeforeNames(graph, id).filter(n => !toolNames.includes(n));
  const names = on ? [...kept, ...toolNames] : kept;
  const askBefore = names.length > 0 ? names : undefined;
  if (source.kind === 'loop') {
    return source.toolsSteps.reduce(
      (g, t) => setConfig(g, t, { ask_before: askBefore }),
      graph
    );
  }
  return setConfig(graph, id, { ask_before: askBefore });
}

/** Turns one switch on or off, keeping every other name in the list. */
export function setStepTool(
  graph: AgentGraph,
  id: string,
  tool: StepTool,
  on: boolean
): AgentGraph {
  return setToolNames(graph, id, tool.names, on);
}

/** Turns these runtime names on or off together, keeping every other name in the list. */
export function setToolNames(
  graph: AgentGraph,
  id: string,
  toolNames: string[],
  on: boolean
): AgentGraph {
  const names = stepToolNames(graph, id).filter(n => !toolNames.includes(n));
  return setStepToolNames(graph, id, on ? [...names, ...toolNames] : names);
}

/** Web searches per turn (per branch inside a For each): the step's own budget, or its loop's. */
export function searchesPerTurn(graph: AgentGraph, id: string): number {
  const source = stepToolsSource(graph, id);
  const holder =
    source.kind === 'loop'
      ? graph.nodes.find(n => n.nodeId === source.toolsSteps[0])
      : graph.nodes.find(n => n.nodeId === id);
  const config = parseConfig(holder);
  const value = Number(
    source.kind === 'loop' ? config.max_web_searches : config.maxWebSearches
  );
  return Number.isFinite(value) && value > 0
    ? value
    : DEFAULT_SEARCHES_PER_TURN;
}

export function setSearchesPerTurn(
  graph: AgentGraph,
  id: string,
  count: number
): AgentGraph {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return graph;
  if (source.kind === 'loop') {
    return source.toolsSteps.reduce(
      (g, t) => setConfig(g, t, { max_web_searches: count }),
      graph
    );
  }
  return setConfig(graph, id, { maxWebSearches: count });
}

/** The cosine similarity at which Similarity counts two texts as the same: the step's own, or its loop's. */
export function similarityThreshold(graph: AgentGraph, id: string): number {
  const source = stepToolsSource(graph, id);
  const holder =
    source.kind === 'loop'
      ? graph.nodes.find(n => n.nodeId === source.toolsSteps[0])
      : graph.nodes.find(n => n.nodeId === id);
  const config = parseConfig(holder);
  const value =
    source.kind === 'loop'
      ? config.similarity_threshold
      : config.similarityThreshold;
  return typeof value === 'number' && value >= 0 && value <= 1
    ? value
    : DEFAULT_SIMILARITY_THRESHOLD;
}

export function setSimilarityThreshold(
  graph: AgentGraph,
  id: string,
  threshold: number
): AgentGraph {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return graph;
  if (source.kind === 'loop') {
    return source.toolsSteps.reduce(
      (g, t) => setConfig(g, t, { similarity_threshold: threshold }),
      graph
    );
  }
  return setConfig(graph, id, { similarityThreshold: threshold });
}

/**
 * A limit on the step's tool calls: kept on its loop's Tools step for the
 * answering step without a list (`loop`), else on the step (`own`), as the
 * searches per turn are.
 */
export type ToolLimit = 'searchCap' | 'resultChars';

export const TOOL_LIMITS: Record<
  ToolLimit,
  { loop: string; own: string; min: number; max: number; fallback: number }
> = {
  /** The most web searches a turn may run, the extra ones later rounds get included. */
  searchCap: {
    loop: 'max_web_searches_hard',
    own: 'maxWebSearchesHard',
    min: 1,
    max: 20,
    fallback: 5,
  },
  /** The longest tool result the model reads whole; a longer one is kept as a file. */
  resultChars: {
    loop: 'max_tool_result_chars',
    own: 'maxToolResultChars',
    min: 500,
    max: 200000,
    fallback: 8000,
  },
};

/** The step's own value for the limit, or undefined when it sets none (the runtime's applies). */
export function toolLimit(
  graph: AgentGraph,
  id: string,
  limit: ToolLimit
): number | undefined {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return undefined;
  const holder =
    source.kind === 'loop'
      ? graph.nodes.find(n => n.nodeId === source.toolsSteps[0])
      : graph.nodes.find(n => n.nodeId === id);
  const { loop, own } = TOOL_LIMITS[limit];
  const value = parseConfig(holder)[source.kind === 'loop' ? loop : own];
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

/** Sets the limit where the step's tool list lives; undefined removes it. */
export function setToolLimit(
  graph: AgentGraph,
  id: string,
  limit: ToolLimit,
  value: number | undefined
): AgentGraph {
  const source = stepToolsSource(graph, id);
  if (source.kind === 'blocked') return graph;
  const { loop, own, min, max } = TOOL_LIMITS[limit];
  if (
    value !== undefined &&
    (!Number.isInteger(value) || value < min || value > max)
  ) {
    return graph;
  }
  if (source.kind === 'loop') {
    return source.toolsSteps.reduce(
      (g, t) => setConfig(g, t, { [loop]: value }),
      graph
    );
  }
  return setConfig(graph, id, { [own]: value });
}

/** The step runs inside a For each or Loop step: budgets are per branch. */
export function isInFlow(graph: AgentGraph, id: string): boolean {
  return Boolean(ownerOf(graph, id));
}

/** The step calls tools in a loop (its own, or the hidden one inside a flow step). */
export function callsTools(graph: AgentGraph, id: string): boolean {
  return stepToolNames(graph, id).length > 0;
}

/** The working rules of the step: its `harness_prompt`. */
export function harnessPromptOf(graph: AgentGraph, id: string): string {
  const prompt = parseConfig(
    graph.nodes.find(n => n.nodeId === id)
  ).harness_prompt;
  return typeof prompt === 'string' ? prompt : '';
}

export function setHarnessPrompt(
  graph: AgentGraph,
  id: string,
  prompt: string
): AgentGraph {
  return setConfig(graph, id, { harness_prompt: prompt || undefined });
}
