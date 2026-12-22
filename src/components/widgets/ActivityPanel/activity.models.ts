import { WebSource } from '../ConversationWidget/conversation.models';

/**
 * The agent activity log (contract v2): the retrieval server's `activity`
 * events for one turn, in stream order. Streamed live as `ac` frames and
 * persisted with the message; this is everything the thinking panel shows.
 * The shapes mirror retrieval-server/activity/schema.py; the JSON files in
 * ./fixtures are copies of that contract's golden logs.
 */
export const ACTIVITY_VERSION = 2;

export type ActivityStepKind =
  'memory' | 'llm' | 'tools' | 'input' | 'coding' | 'approval';

/** How an Approval step ended: the person's decision, or no reply in time. */
export type ActivityApprovalOutcome =
  'approved' | 'changes' | 'rejected' | 'no_reply';

/** A call to a tool flagged "Ask before using": what the person answered. */
export interface ActivityToolAsked {
  decision: 'approve' | 'changes' | 'reject' | 'no_reply';
  note?: string;
}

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
  /** The call waited for the person's answer first; only an approved one ran. */
  asked?: ActivityToolAsked;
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

/** A step the agent can run, as turn.start lists them in the order the graph reaches them. */
export interface ActivityPlannedStep {
  node: string;
  name: string;
  kind: ActivityStepKind;
}

export interface TurnStartEvent extends ActivityEventBase {
  type: 'turn.start';
  /** The steps the run may reach, so a live panel can show those still to come. */
  steps?: ActivityPlannedStep[];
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

/**
 * One field of a step's declared output (the node's output contract in the
 * agent maker): its key, its label, its type, and for a choice its choices,
 * for a list its item fields.
 */
export interface ActivityOutputField {
  key: string;
  label?: string;
  type?: 'text' | 'number' | 'list' | 'choice';
  choices?: string[];
  fields?: ActivityOutputField[];
}

/** Where a step loop or a For each ran this step: its pass and the cap. */
export interface ActivityLoopPlace {
  loop?: string;
  pass?: number;
  passes?: number | null;
}

export interface StepStartEvent
  extends ActivityEventBase, ActivityStepPlace, ActivityLoopPlace {
  type: 'step.start';
  id: string;
  kind: ActivityStepKind;
  node: string;
  name: string;
  /** The node's type as the agent maker stores it ("QUERY_ANALYZER", "MEMORY", …). */
  node_type?: string;
  /** The node's declared output fields. */
  fields?: ActivityOutputField[];
  /** The state key the step writes its response to. */
  saves?: string;
  /** coding: the CLI, the workspace it ran in, and the model it was told to use. */
  agent?: string;
  workspace?: string;
  model?: string;
}

/**
 * What a coding agent did, as the Mac app's runner reported it
 * (retrieval-server activity/schema.py CODING_EVENT_FIELDS): a message, a
 * command (started, finished with its exit code, or refused), a file read or
 * edited, another tool (an MCP call is `mcp__<server>__<tool>`), an error,
 * its usage, or its final answer.
 */
export interface ActivityCodingEvent {
  /** The runner numbers its events from 1; the server's own (a phase) sit at 0 and below. */
  seq: number;
  at?: string;
  type:
    | 'message'
    | 'command'
    | 'file_read'
    | 'file_edit'
    | 'tool'
    | 'question'
    | 'phase'
    | 'error'
    | 'usage'
    | 'final'
    | string;
  text?: string;
  command?: string;
  exitCode?: number;
  durationMs?: number;
  path?: string;
  tool?: string;
  /** A command's or tool's outcome; a question's "asked" or "answered". */
  status?: string;
  /** A question's answer, once it has one. */
  answer?: string;
  /** Where the job is before the CLI runs: claimed by the Mac, or started after approval. */
  phase?: 'claimed' | 'started' | string;
}

/** A batch of a running coding step's events, in sequence order. */
export interface StepCodingEvent extends ActivityEventBase {
  type: 'step.coding';
  id: string;
  node: string;
  events: ActivityCodingEvent[];
}

/** A file a coding agent changed, with its lines added and removed. */
export interface ActivityFileChange {
  path: string;
  added: number;
  removed: number;
}

/** Where one part of a step's prompt came from. */
export interface ActivityPromptInput {
  key: string;
  from: 'question' | 'item' | 'step' | 'memory' | 'history';
  /** The step that wrote it, when `from` is "step". */
  node?: string;
  name?: string;
}

/**
 * An llm step's model call started: the prompt it sent (its first 1500
 * characters), its whole length, and where each part of it came from. Only
 * the first round of a loop step carries one; later rounds send the same
 * prompt plus the earlier rounds' results.
 */
export interface StepPromptEvent extends ActivityEventBase {
  type: 'step.prompt';
  id: string;
  /** Author only. */
  prompt?: string;
  /** Author only. */
  chars?: number;
  inputs?: ActivityPromptInput[];
  /** Earlier conversation messages sent before the prompt. */
  history?: number;
}

/** What a running llm step has written so far (its first 1500 characters); live only. */
export interface StepTextEvent extends ActivityEventBase {
  type: 'step.text';
  id: string;
  text: string;
  chars?: number;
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
  /** llm; approval (its decision) */
  outcome?: ActivityLlmOutcome | ActivityApprovalOutcome;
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
  /** llm, a step that calls tools; approval: its 1-based round and the round cap. */
  round?: number;
  maxRounds?: number | null;
  /** approval: what the person was asked, whose response they read, and their note. */
  question?: string;
  shown?: string;
  note?: string;
  /** approval, after Ask for changes: the step that rewrites. */
  sent_back?: string;
  /** llm, a step that routes by a value. */
  route?: ActivityRoute;
  error?: string;
  /** A failure's message code and values, which the apps translate. */
  error_code?: string;
  error_params?: Record<string, string>;
  /** coding: how its CLI ended and what it changed. */
  agent?: string;
  exit_status?: number | null;
  files_changed?: ActivityFileChange[];
  /** All the files changed, when files_changed holds only the first ones. */
  files_changed_count?: number;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    costUsd?: number;
  };
  diff_truncated?: boolean;
  /** The final answer's start, and its whole length when that's longer. */
  response?: string;
  response_chars?: number;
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
  /** The name of the step the path goes to, or "End". */
  to_name?: string;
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
  | StepPromptEvent
  | StepTextEvent
  | StepProgressEvent
  | StepCallingEvent
  | StepWritingEvent
  | StepCallEvent
  | StepEndEvent
  | StepBranchEvent
  | StepSourcesEvent
  | StepRouteEvent
  | StepCodingEvent
  | TurnEndEvent;
