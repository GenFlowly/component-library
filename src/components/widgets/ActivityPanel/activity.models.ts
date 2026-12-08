import { WebSource } from '../ConversationWidget/conversation.models';

/**
 * The agent activity log (contract v2): the retrieval server's `activity`
 * events for one turn, in stream order. Streamed live as `ac` frames and
 * persisted with the message; this is everything the thinking panel shows.
 * The shapes mirror retrieval-server/activity/schema.py; the JSON files in
 * ./fixtures are copies of that contract's golden logs.
 */
export const ACTIVITY_VERSION = 2;

export type ActivityStepKind = 'memory' | 'llm' | 'tools' | 'input';

/**
 * Why an llm step ended: it asked for tools, it wrote the answer (plain or
 * structured), it produced state for later nodes, or it returned nothing.
 */
export type ActivityLlmOutcome =
  'tool_calls' | 'answer' | 'structured' | 'output' | 'empty';

/**
 * How the tool executor treated a call under the per-turn web-search budget:
 * ran it, ran it with a consolidation note, skipped it, or denied it past the
 * hard cap.
 */
export type ActivityCallMode = 'run' | 'note' | 'skip' | 'exhausted';

/** A citable source with the site icon and publish date when the tool had them. */
export interface ActivitySource extends WebSource {
  favicon?: string;
  /** As the provider sent it (RFC 1123 or ISO); a calendar date, shown in UTC. */
  published_date?: string;
}

/** A tool call as the model requested it. */
export interface ActivityToolRequest {
  id: string;
  name: string;
  args?: Record<string, unknown>;
}

/** One executed tool call: what ran, how the budget treated it, what came back. */
export interface ActivityToolCall {
  id?: string;
  /** 1-based position in the model's call order. */
  seq?: number;
  name: string;
  args?: Record<string, unknown>;
  mode: ActivityCallMode;
  duration_ms?: number | null;
  /** Sources the call returned; null when it failed or does not return sources. */
  result_count?: number | null;
  /** The start of the tool's own result text (a provider error, "no results", …). */
  result_excerpt?: string | null;
  sources?: ActivitySource[];
  artifacts?: unknown[];
  error?: string | null;
  /** Author-only extras, e.g. a subagent's own trace. */
  details?: Record<string, unknown>;
}

/** One item of the agent's plan (the write_todos tool). */
export interface TodoItem {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}

interface ActivityEventBase {
  v: number;
  /** Milliseconds since the turn started; null for history converted from the old format. */
  at: number | null;
}

export interface TurnStartEvent extends ActivityEventBase {
  type: 'turn.start';
}

/** Where a step ran when a flow step ran it: a For each or a Parallel branch. */
export interface ActivityStepPlace {
  /** The For each step whose branch ran this step. */
  forEach?: string;
  /** The Parallel step whose branch ran this step. */
  parallel?: string;
  /** 1-based branch index. */
  branch?: number;
  /** The For each item's label, e.g. "OpenAI · gpt-5.4-nano". */
  label?: string;
}

/** The value a step routed by, and the step (or "End") the run went on to. */
export interface ActivityRoute {
  key: string;
  value: string;
  to: string;
}

export interface StepStartEvent extends ActivityEventBase, ActivityStepPlace {
  type: 'step.start';
  id: string;
  kind: ActivityStepKind;
  node: string;
  name: string;
}

/** A streaming llm step wrote its first text (a tool-call preamble or the answer). */
export interface StepProgressEvent extends ActivityEventBase {
  type: 'step.progress';
  id: string;
  first_token_ms: number;
}

/** A streaming llm step began writing a tool call: its text so far was a preamble. */
export interface StepCallingEvent extends ActivityEventBase {
  type: 'step.calling';
  id: string;
}

/**
 * A streaming llm step has written more text than a tool-call preamble runs
 * to, and no tool call: it is writing the answer, unless a `step.calling`
 * still follows.
 */
export interface StepWritingEvent extends ActivityEventBase {
  type: 'step.writing';
  id: string;
}

/** One call of a running tools step finished; its sources arrive with the step's end. */
export interface StepCallEvent extends ActivityEventBase {
  type: 'step.call';
  id: string;
  call: ActivityToolCall;
}

export interface StepEndEvent extends ActivityEventBase, ActivityStepPlace {
  type: 'step.end';
  id: string;
  kind: ActivityStepKind;
  node: string;
  name: string;
  duration_ms?: number;
  /** The run paused for human input while this step was open. */
  interrupted?: boolean;
  /** memory */
  counts?: { core: number; recalled: number };
  /** memory; present only for the turn's author */
  memories?: { core: string[]; recalled: string[] };
  /** llm */
  outcome?: ActivityLlmOutcome;
  first_token_ms?: number;
  reasoning?: string;
  tool_calls?: ActivityToolRequest[];
  summary?: string;
  /**
   * llm; present only for the turn's author. `response_chars` is the
   * output's whole length when `response_excerpt` is cut.
   */
  developer?: {
    prompt_excerpt?: string;
    response_excerpt?: string;
    response_chars?: number;
  };
  /** llm, a step that calls tools: its 1-based round and the round cap. */
  round?: number;
  maxRounds?: number | null;
  /** llm, a step that routes by a value. */
  route?: ActivityRoute;
  error?: string;
  /** tools */
  calls?: ActivityToolCall[];
  budget?: { used: number; max: number };
  todos?: TodoItem[];
}

/** One finished branch of a For each step. */
export interface StepBranchEvent extends ActivityEventBase {
  type: 'step.branch';
  /** The For each step. */
  node: string;
  name: string;
  /** 1-based branch index. */
  branch: number;
  label: string;
  status: 'ok' | 'failed';
  duration_ms: number;
  error?: string;
}

/**
 * Once every branch is done, a For each step numbers each branch's sources
 * after the earlier branches'. `renumber` maps the indices one branch's
 * steps reported to the run's.
 */
export interface StepSourcesEvent extends ActivityEventBase {
  type: 'step.sources';
  node: string;
  name: string;
  branch: number;
  renumber: Record<string, number>;
}

/**
 * A Route step chose its path: `path` is the path's id (`__default__` for
 * Otherwise) and `to` the step it goes to. The step itself has no step.start
 * or step.end: it makes no call.
 */
export interface StepRouteEvent extends ActivityEventBase {
  type: 'step.route';
  node: string;
  name: string;
  path: string;
  to: string;
}

export interface TurnEndEvent extends ActivityEventBase {
  type: 'turn.end';
  duration_ms?: number;
  outcome: 'completed' | 'error';
  /** Source indices the final answer cites; present when the turn found any sources. */
  cited?: number[];
}

export type ActivityEvent =
  | TurnStartEvent
  | StepStartEvent
  | StepProgressEvent
  | StepCallingEvent
  | StepWritingEvent
  | StepCallEvent
  | StepEndEvent
  | StepBranchEvent
  | StepSourcesEvent
  | StepRouteEvent
  | TurnEndEvent;
