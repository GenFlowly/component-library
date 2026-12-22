import {
  ActivityCodingEvent,
  ActivityEvent,
  ActivityFileChange,
  ActivityApprovalOutcome,
  ActivityLlmOutcome,
  ActivityPlannedStep,
  ActivityOutputField,
  ActivityPromptInput,
  ActivityStepKind,
  ActivityToolCall,
  ActivityToolRequest,
  StepEndEvent,
  StepStartEvent,
  TodoItem,
} from './activity.models';
import {
  ActivityCallView,
  ActivityStepStatus,
  ActivityView,
  isActivityEvent,
} from './activity.reduce';

/**
 * activity log → the thinking panel's steps: one row per run of a step the
 * agent maker shows (an LLM, Memory or Human input step), in run order, and
 * the run's time as a series of segments. Flow steps (For each, Parallel,
 * Loop, Route) never get a row: a step a For each ran per item is one row per
 * item, a Loop pass is in the step's title, a route folds into the step
 * before it, and a Tools step's calls belong to the round that asked for them.
 * Pure, like reduceActivity: everything comes from the log.
 */

/** The lanes of the status bar: what one stretch of the run's time was spent on. */
export type ThinkingLane =
  | 'memory'
  | 'reasoning'
  | 'search'
  | 'knowledge'
  | 'subagent'
  | 'files'
  | 'documents'
  | 'todos'
  | 'similarity'
  | 'turns'
  | 'human'
  | 'coding'
  | 'other'
  | 'failed';

/** Which lane a tool's calls count in. A tool missing here is "other". */
export const TOOL_LANES: Record<string, ThinkingLane> = {
  web_search: 'search',
  search_knowledge_base: 'knowledge',
  spawn_agent: 'subagent',
  fs_read: 'files',
  fs_write: 'files',
  fs_list: 'files',
  generate_pdf: 'documents',
  document: 'documents',
  write_todos: 'todos',
  similarity: 'similarity',
  read_conversation_turn: 'turns',
  ask_user: 'human',
  search_memories: 'memory',
};

export function laneOfTool(name: string): ThinkingLane {
  return TOOL_LANES[name] ?? 'other';
}

export interface ThinkingCall {
  /** The Tools step that ran it (its Evidence group). */
  stepId: string;
  view: ActivityCallView;
  /** The call as the log holds it: its arguments and, for its author, its details. */
  raw?: ActivityToolCall;
  lane: ThinkingLane;
}

export interface ThinkingPrompt {
  /** The prompt's first characters, as the log holds them. */
  text: string;
  /** Its whole length, when the log holds only the start. */
  chars?: number;
  inputs: ActivityPromptInput[];
  /** Earlier conversation messages sent before it. */
  history: number;
}

export interface ThinkingRound {
  stepId: string;
  /** 1-based round of a step that called tools; absent for a single call. */
  round?: number;
  maxRounds?: number | null;
  status: ActivityStepStatus;
  durationMs: number | null;
  outcome?: ActivityLlmOutcome;
  /** What the model said before it called its tools. */
  reasoning?: string;
  requests: ActivityToolRequest[];
  calls: ThinkingCall[];
  budget?: { used: number; max: number };
  todos?: TodoItem[];
  prompt?: ThinkingPrompt;
  /** The response's first characters as the log holds them (author only). */
  response?: { text: string; chars?: number };
  /** What a running round has written so far. */
  liveText?: { text: string; chars?: number };
  /** It is writing text that is not a tool call. */
  writing: boolean;
  error?: string;
  /** The run paused here for a person's reply. */
  interrupted?: boolean;
}

/** How a coding agent's step ended, in the words the panel shows. */
export type ThinkingCodingEnding =
  'running' | 'finished' | 'failed' | 'stopped' | 'disconnected' | 'time_limit';

/** The failure codes of a coding step that are endings of their own. */
const CODING_ENDINGS: Record<string, ThinkingCodingEnding> = {
  CODING_AGENT_STOPPED: 'stopped',
  CODING_AGENT_DISCONNECTED: 'disconnected',
  CODING_AGENT_TIME_LIMIT: 'time_limit',
};

/** Where a coding step's job is before its CLI runs: waiting for a Mac, for the person's approval there, or running. */
export type ThinkingCodingPhase = 'queued' | 'claimed' | 'started';

/** What a coding agent did in its step: its events in order, and how it ended. */
export interface ThinkingCoding {
  agent?: string;
  workspace?: string;
  model?: string;
  events: ActivityCodingEvent[];
  ending: ThinkingCodingEnding;
  phase: ThinkingCodingPhase;
  /** The question the agent is asking the person now. */
  asking?: string;
  /** The final answer, or its start (with its whole length in answerChars). */
  answer?: string;
  answerChars?: number;
  filesChanged: ActivityFileChange[];
  filesChangedCount?: number;
  usage?: StepEndEvent['usage'];
  exitStatus?: number | null;
  error?: string;
  errorCode?: string;
  errorParams?: Record<string, string>;
}

export interface ThinkingRow {
  /** The id of the row's first step. */
  id: string;
  node: string;
  kind: Exclude<ActivityStepKind, 'tools'>;
  nodeType?: string;
  name: string;
  /** The For each item this step ran for. */
  itemLabel?: string;
  /** The Loop pass this step ran in. */
  pass?: { n: number; of: number | null };
  status: ActivityStepStatus;
  startAt: number | null;
  durationMs: number | null;
  rounds: ThinkingRound[];
  fields?: ActivityOutputField[];
  saves?: string;
  /** Later steps whose prompt used what this one wrote. */
  readers: { node: string; name: string }[];
  /** Where the run went next, when this step (or the Route step after it) chose. */
  route?: { key?: string; value: string; to: string };
  memory?: {
    counts: { core: number; recalled: number };
    texts?: { core: string[]; recalled: string[] };
  };
  coding?: ThinkingCoding;
  /** An Approval step, once the person answered (or didn't in time). */
  approval?: ThinkingApproval;
}

export interface ThinkingApproval {
  outcome: ActivityApprovalOutcome;
  round: number;
  maxRounds: number | null;
  question: string;
  /** The name of the step whose response the person read. */
  shown: string;
  note?: string;
  /** After Ask for changes: the step that rewrites. */
  sentBack?: string;
}

function approvalOf(
  end: StepEndEvent | undefined
): ThinkingApproval | undefined {
  if (!end || end.kind !== 'approval' || end.interrupted || !end.outcome)
    return undefined;
  return {
    outcome: end.outcome as ActivityApprovalOutcome,
    round: end.round ?? 1,
    maxRounds: end.maxRounds ?? null,
    question: end.question ?? '',
    shown: end.shown ?? '',
    note: end.note,
    sentBack: end.sent_back,
  };
}

export interface ThinkingSegment {
  lane: ThinkingLane;
  /** What ran: a step's or a tool's name. */
  name: string;
  startMs: number;
  endMs: number;
  running: boolean;
  /** For a tool call: its query, task or file. */
  detail?: string;
  resultCount?: number | null;
}

export interface ThinkingTimeline {
  totalMs: number;
  segments: ThinkingSegment[];
  /** Lanes in the order they first appear, each with its wall-clock time. */
  legend: { lane: ThinkingLane; ms: number; running: boolean }[];
}

export interface ThinkingRun {
  rows: ThinkingRow[];
  timeline: ThinkingTimeline | null;
  /** Steps the agent may still run, in graph order (live only). */
  pending: ActivityPlannedStep[];
}

interface StepFacts {
  id: string;
  kind: ActivityStepKind;
  node: string;
  name: string;
  start?: StepStartEvent;
  end?: StepEndEvent;
  startAt: number | null;
  writing: boolean;
  calls: Map<string, ActivityToolCall>;
  prompt?: ThinkingPrompt;
  liveText?: { text: string; chars?: number };
  /** A coding step's events, by sequence number (a batch may be sent twice). */
  coding: Map<number, ActivityCodingEvent>;
}

/** Steps a For each, Parallel or Loop ran together share a row group. */
function placeKey(step: StepFacts): string {
  const e = step.start ?? step.end;
  if (!e) return '';
  if (e.forEach) return `f:${e.forEach}#${e.branch ?? ''}`;
  if (e.parallel) return `p:${e.parallel}#${e.branch ?? ''}`;
  const loop = (step.start as StepStartEvent | undefined)?.loop;
  if (loop) return `l:${loop}#${(step.start as StepStartEvent).pass ?? ''}`;
  return '';
}

function statusOf(
  step: StepFacts,
  turnOver: boolean,
  stopped: boolean
): ActivityStepStatus {
  const end = step.end;
  if (end) {
    if (end.error && end.error_code === 'CODING_AGENT_STOPPED')
      return 'stopped';
    if (end.error) return 'failed';
    if (end.interrupted) return stopped ? 'stopped' : 'done';
    return 'done';
  }
  if (!turnOver) return 'running';
  return stopped ? 'stopped' : 'failed';
}

function spanMs(
  step: StepFacts,
  nowMs: number | undefined,
  lastAt: number
): { start: number; end: number } | null {
  if (step.startAt == null) return null;
  const end =
    step.end?.at ??
    (step.end?.duration_ms != null
      ? step.startAt + step.end.duration_ms
      : (nowMs ?? lastAt));
  return { start: step.startAt, end: Math.max(step.startAt, end) };
}

function durationOf(
  step: StepFacts,
  nowMs: number | undefined,
  lastAt: number
): number | null {
  if (step.end?.duration_ms != null) return step.end.duration_ms;
  const span = spanMs(step, nowMs, lastAt);
  return span ? span.end - span.start : null;
}

/** The call views of a Tools step, from the reducer, keyed by sequence. */
function callViewsByStep(view: ActivityView): Map<string, ActivityCallView[]> {
  const out = new Map<string, ActivityCallView[]>();
  for (const group of view.evidence) out.set(group.stepId, group.calls);
  return out;
}

function rawCalls(step: StepFacts): ActivityToolCall[] {
  if (step.end?.calls) return step.end.calls;
  return Array.from(step.calls.values());
}

function callDetail(call: ThinkingCall): string | undefined {
  const args = call.raw?.args ?? {};
  for (const key of ['query', 'path', 'title', 'purpose']) {
    const value = args[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return call.view.query;
}

export interface ThinkingOptions {
  /** The reply is still streaming; once it isn't, the run is over even without a turn.end. */
  isLive?: boolean;
  /**
   * Milliseconds since the turn started: now while live, or where the clock
   * stood when the reply stopped being live.
   */
  nowMs?: number;
  /** The message's stop reason; "cancelled" means the person stopped it. */
  stopReason?: string | null;
}

/** The run's step rows and its time series, from its activity log. */
export function thinkingRun(
  events: ActivityEvent[] | null | undefined,
  view: ActivityView,
  options: ThinkingOptions = {}
): ThinkingRun {
  const log = (events ?? []).filter(isActivityEvent);
  const steps: StepFacts[] = [];
  const byId = new Map<string, StepFacts>();
  const routes: {
    at: number;
    afterStep: number;
    route: ThinkingRow['route'];
  }[] = [];
  let turnOver = false;
  let lastAt = 0;
  let planned: ActivityPlannedStep[] = [];

  const factsFor = (
    id: string,
    kind: ActivityStepKind,
    node: string,
    name: string,
    at: number | null
  ): StepFacts => {
    let step = byId.get(id);
    if (!step) {
      step = {
        id,
        kind,
        node,
        name,
        startAt: at,
        writing: false,
        calls: new Map(),
        coding: new Map(),
      };
      byId.set(id, step);
      steps.push(step);
    }
    return step;
  };

  for (const event of log) {
    if (typeof event.at === 'number') lastAt = Math.max(lastAt, event.at);
    switch (event.type) {
      case 'step.start':
        factsFor(event.id, event.kind, event.node, event.name, event.at).start =
          event;
        break;
      case 'step.prompt': {
        const step = byId.get(event.id);
        if (step) {
          step.prompt = {
            text: event.prompt ?? '',
            chars: event.chars,
            inputs: event.inputs ?? [],
            history: event.history ?? 0,
          };
        }
        break;
      }
      case 'step.text': {
        const step = byId.get(event.id);
        if (step) step.liveText = { text: event.text, chars: event.chars };
        break;
      }
      case 'step.progress':
      case 'step.writing': {
        const step = byId.get(event.id);
        if (step) step.writing = true;
        break;
      }
      case 'step.calling': {
        const step = byId.get(event.id);
        if (step) step.writing = false;
        break;
      }
      case 'step.call': {
        const step = byId.get(event.id);
        if (step) {
          const call = event.call;
          step.calls.set(call.id ?? `${call.seq ?? step.calls.size + 1}`, call);
        }
        break;
      }
      case 'step.end':
        factsFor(event.id, event.kind, event.node, event.name, null).end =
          event;
        break;
      case 'step.coding': {
        const step = byId.get(event.id);
        if (step)
          for (const e of event.events ?? [])
            if (typeof e?.seq === 'number') step.coding.set(e.seq, e);
        break;
      }
      case 'step.route':
        routes.push({
          at: event.at ?? lastAt,
          afterStep: steps.length,
          route: { value: event.path, to: event.to_name ?? event.to },
        });
        break;
      case 'turn.start':
        planned = event.steps ?? [];
        break;
      case 'turn.end':
        turnOver = true;
        break;
      default:
        break;
    }
  }

  // Steps still open run to the clock: now while live, or when the reply
  // stopped. A turn that logged its end needs no clock.
  const nowMs =
    turnOver || options.nowMs == null
      ? undefined
      : Math.max(options.nowMs, lastAt);
  if (options.isLive === false) turnOver = true;
  const stopped = options.stopReason === 'cancelled';
  const viewsByStep = callViewsByStep(view);
  const rows: ThinkingRow[] = [];
  /** The open row a step of a place group continues, by node + place. */
  const openRows = new Map<string, ThinkingRow>();
  /** The row each step went into, by step index. */
  const rowOfStep: (ThinkingRow | undefined)[] = [];

  steps.forEach((step, index) => {
    if (step.kind === 'tools') {
      const owner =
        [...rows]
          .reverse()
          .find(
            row =>
              row.kind === 'llm' &&
              placeKey(byId.get(row.id)!) === placeKey(step) &&
              row.rounds.some(
                r => r.outcome === 'tool_calls' && r.calls.length === 0
              )
          ) ?? [...rows].reverse().find(row => row.kind === 'llm');
      rowOfStep[index] = owner;
      if (!owner) return;
      const views = viewsByStep.get(step.id) ?? [];
      const raws = rawCalls(step);
      const round =
        owner.rounds.find(
          r => r.outcome === 'tool_calls' && r.calls.length === 0
        ) ?? owner.rounds[owner.rounds.length - 1];
      round.calls = views.map((v, i) => {
        const raw = raws.find(c => c.seq != null && c.seq === v.seq) ?? raws[i];
        return {
          stepId: step.id,
          view: v,
          raw,
          lane: v.status === 'failed' ? 'failed' : laneOfTool(v.name),
        };
      });
      // The model's round is over but its calls still run: the step runs.
      if (!step.end && !turnOver) owner.status = 'running';
      if (!step.end && turnOver && stopped && owner.status === 'done')
        owner.status = 'stopped';
      const span = spanMs(step, nowMs, lastAt);
      if (span && owner.startAt != null)
        owner.durationMs = Math.max(
          owner.durationMs ?? 0,
          span.end - owner.startAt
        );
      if (step.end?.budget) round.budget = step.end.budget;
      if (step.end?.todos) round.todos = step.end.todos;
      if (step.end?.interrupted) round.interrupted = true;
      return;
    }

    const status = statusOf(step, turnOver, stopped);
    const end = step.end;
    const round: ThinkingRound = {
      stepId: step.id,
      round: end?.round,
      maxRounds: end?.maxRounds,
      status,
      durationMs: durationOf(step, nowMs, lastAt),
      outcome:
        step.kind === 'approval'
          ? undefined
          : (end?.outcome as ActivityLlmOutcome | undefined),
      reasoning: end?.reasoning,
      requests: end?.tool_calls ?? [],
      calls: [],
      prompt:
        step.prompt ??
        (end?.developer?.prompt_excerpt
          ? {
              text: end.developer.prompt_excerpt,
              inputs: [],
              history: 0,
            }
          : undefined),
      response: end?.developer?.response_excerpt
        ? {
            text: end.developer.response_excerpt,
            chars: end.developer.response_chars,
          }
        : undefined,
      liveText: end ? undefined : step.liveText,
      writing: step.writing,
      error: end?.error,
      interrupted: end?.interrupted,
    };

    const key = `${step.node}|${placeKey(step)}`;
    const open = openRows.get(key);
    const previous = open?.rounds[open.rounds.length - 1];
    // A tool loop's next round, or a step resuming after the person replied.
    const continues =
      !!previous &&
      ((step.kind === 'llm' && previous.outcome === 'tool_calls') ||
        (open?.kind === step.kind && !!previous.interrupted));
    if (open && continues) {
      open.rounds.push(round);
      open.status = round.status;
      open.durationMs =
        open.startAt != null && step.startAt != null
          ? (spanMs(step, nowMs, lastAt)?.end ?? step.startAt) - open.startAt
          : (open.durationMs ?? 0) + (round.durationMs ?? 0);
      if (end?.route)
        open.route = {
          key: end.route.key,
          value: end.route.value,
          to: end.route.to,
        };
      open.approval = approvalOf(end) ?? open.approval;
      rowOfStep[index] = open;
      return;
    }

    const start = step.start;
    const place = start ?? end;
    const row: ThinkingRow = {
      id: step.id,
      node: step.node,
      kind: step.kind as ThinkingRow['kind'],
      nodeType: start?.node_type,
      name: step.name,
      itemLabel:
        place?.forEach || place?.parallel
          ? readableLabel(place?.label)
          : undefined,
      pass:
        start?.loop && start.pass != null
          ? { n: start.pass, of: start.passes ?? null }
          : undefined,
      status,
      startAt: step.startAt,
      durationMs: round.durationMs,
      rounds: [round],
      fields: start?.fields,
      saves: start?.saves,
      readers: [],
      route: end?.route
        ? { key: end.route.key, value: end.route.value, to: end.route.to }
        : undefined,
      memory:
        step.kind === 'memory'
          ? {
              counts: end?.counts ?? { core: 0, recalled: 0 },
              texts: end?.memories,
            }
          : undefined,
      coding: step.kind === 'coding' ? codingOf(step, status) : undefined,
      approval: approvalOf(end),
    };
    rows.push(row);
    rowOfStep[index] = row;
    if (step.kind === 'llm' || step.end?.interrupted) openRows.set(key, row);
  });

  // A Route step's choice belongs to the step that ran just before it.
  for (const { afterStep, route } of routes) {
    for (let i = afterStep - 1; i >= 0; i -= 1) {
      const row = rowOfStep[i];
      if (row) {
        if (!row.route) row.route = route;
        else if (route) row.route = { ...row.route, to: route.to };
        break;
      }
    }
  }

  // Who read what each step wrote: the steps whose prompt named it as a source.
  const byNode = new Map<string, ThinkingRow[]>();
  for (const row of rows) {
    byNode.set(row.node, [...(byNode.get(row.node) ?? []), row]);
  }
  rows.forEach((row, i) => {
    const inputs = row.rounds[0]?.prompt?.inputs ?? [];
    for (const input of inputs) {
      if (input.from !== 'step' || !input.node) continue;
      const writers = (byNode.get(input.node) ?? []).filter(
        w => rows.indexOf(w) < i
      );
      for (const writer of writers) {
        if (!writer.readers.some(r => r.node === row.node)) {
          writer.readers.push({ node: row.node, name: row.name });
        }
      }
    }
  });

  const started = new Set(steps.map(s => s.node));
  const pending = turnOver
    ? []
    : planned.filter(p => !started.has(p.node) && p.kind !== 'tools');

  return {
    rows,
    pending,
    timeline: timelineOf(steps, rows, rowOfStep, viewsByStep, {
      nowMs,
      lastAt,
      turnOver,
      stopped,
    }),
  };
}

/** A coding step's events in order, and how it ended. */
function codingOf(step: StepFacts, status: ActivityStepStatus): ThinkingCoding {
  const start = step.start;
  const end = step.end;
  const events = Array.from(step.coding.values()).sort((a, b) => a.seq - b.seq);
  const final = [...events].reverse().find(e => e.type === 'final');
  const phase: ThinkingCodingPhase = events.some(
    e => e.seq >= 1 || (e.type === 'phase' && e.phase === 'started')
  )
    ? 'started'
    : events.some(e => e.type === 'phase' && e.phase === 'claimed')
      ? 'claimed'
      : 'queued';
  const lastQuestion = [...events].reverse().find(e => e.type === 'question');
  const asking =
    lastQuestion?.status === 'asked' ? lastQuestion.text : undefined;
  const ending: ThinkingCodingEnding = end?.error
    ? (CODING_ENDINGS[end.error_code ?? ''] ?? 'failed')
    : end
      ? 'finished'
      : status === 'running'
        ? 'running'
        : status === 'stopped'
          ? 'stopped'
          : 'failed';
  return {
    agent: start?.agent ?? end?.agent,
    workspace: start?.workspace,
    model: start?.model,
    events,
    ending,
    phase,
    ...(asking && { asking }),
    answer: end?.response ?? final?.text,
    answerChars: end?.response_chars,
    filesChanged: end?.files_changed ?? [],
    filesChangedCount: end?.files_changed_count,
    usage: end?.usage,
    exitStatus: end?.exit_status,
    error: end?.error,
    errorCode: end?.error_code,
    errorParams: end?.error_params,
  };
}

/** Steps of one lane that overlap in time draw as one segment. */
function mergeSegments(segments: ThinkingSegment[]): ThinkingSegment[] {
  const sorted = [...segments].sort((a, b) => a.startMs - b.startMs);
  const out: ThinkingSegment[] = [];
  for (const segment of sorted) {
    const last = [...out].reverse().find(s => s.lane === segment.lane);
    if (last && segment.startMs < last.endMs) {
      last.endMs = Math.max(last.endMs, segment.endMs);
      last.running = last.running || segment.running;
      if (last.name !== segment.name)
        last.name = `${last.name} + ${segment.name}`;
      continue;
    }
    out.push({ ...segment });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

function unionMs(segments: ThinkingSegment[]): number {
  const sorted = [...segments].sort((a, b) => a.startMs - b.startMs);
  let total = 0;
  let start = -1;
  let end = -1;
  for (const s of sorted) {
    if (s.startMs > end) {
      if (end > start) total += end - start;
      start = s.startMs;
      end = s.endMs;
    } else {
      end = Math.max(end, s.endMs);
    }
  }
  if (end > start) total += end - start;
  return total;
}

function timelineOf(
  steps: StepFacts[],
  rows: ThinkingRow[],
  rowOfStep: (ThinkingRow | undefined)[],
  viewsByStep: Map<string, ActivityCallView[]>,
  clock: { nowMs?: number; lastAt: number; turnOver: boolean; stopped: boolean }
): ThinkingTimeline | null {
  const segments: ThinkingSegment[] = [];
  steps.forEach((step, index) => {
    const span = spanMs(step, clock.nowMs, clock.lastAt);
    if (!span) return;
    const running = !step.end && !clock.turnOver;
    const failed = !!step.end?.error;
    if (step.kind === 'tools') {
      const views = viewsByStep.get(step.id) ?? [];
      const raws = rawCalls(step);
      const shown = views.filter(
        v => v.status !== 'skipped' && v.status !== 'denied'
      );
      if (!shown.length) return;
      const weights = shown.map(v => Math.max(v.durationMs ?? 0, 60));
      const total = weights.reduce((a, b) => a + b, 0);
      const width = Math.max(span.end - span.start, 60);
      let at = span.start;
      shown.forEach((v, i) => {
        const w = (width * weights[i]) / total;
        const raw = raws.find(c => c.seq != null && c.seq === v.seq);
        const call: ThinkingCall = {
          stepId: step.id,
          view: v,
          raw,
          lane: v.status === 'failed' ? 'failed' : laneOfTool(v.name),
        };
        segments.push({
          lane: call.lane,
          name: v.name,
          startMs: at,
          endMs: at + w,
          running: v.status === 'running',
          detail: callDetail(call),
          resultCount: v.resultCount,
        });
        at += w;
      });
      return;
    }
    const lane: ThinkingLane = failed
      ? 'failed'
      : step.kind === 'memory'
        ? 'memory'
        : step.kind === 'input' || step.kind === 'approval'
          ? 'human'
          : step.kind === 'coding'
            ? 'coding'
            : 'reasoning';
    const row = rowOfStep[index];
    segments.push({
      lane,
      name: row?.itemLabel ? `${step.name} · ${row.itemLabel}` : step.name,
      startMs: span.start,
      endMs: span.end,
      running,
    });
  });
  if (!segments.length) return null;
  const merged = mergeSegments(segments);
  const totalMs = Math.max(
    clock.lastAt,
    clock.nowMs ?? 0,
    ...merged.map(s => s.endMs)
  );
  const order: ThinkingLane[] = [];
  for (const s of merged) if (!order.includes(s.lane)) order.push(s.lane);
  return {
    totalMs,
    segments: merged,
    legend: order.map(lane => {
      const of = merged.filter(s => s.lane === lane);
      return { lane, ms: unionMs(of), running: of.some(s => s.running) };
    }),
  };
}

/** A step's response, parsed into the fields its node declares; null for text. */
/** The ids a run stamps on list items (c + 10 hex): no use to a reader. */
export function withoutIds(text: string): string {
  return text
    .replace(/\s*\(\s*c[0-9a-f]{10}(?:\s*,\s*c[0-9a-f]{10})*\s*\)/g, '')
    .replace(/\bc[0-9a-f]{10}\b/g, '')
    .replace(/(?:\s*[,;]\s*){2,}/g, ', ')
    .replace(/^[\s,;]+|[\s,;]+$/g, '')
    .trim();
}

export type PromptPart =
  { kind: 'text'; text: string } | { kind: 'data'; name?: string };

const looksLikeData = (line: string) => {
  const trimmed = line.trim();
  return (
    /^[[{]/.test(trimmed) && (trimmed.length > 40 || /[\]}]$/.test(trimmed))
  );
};

/**
 * A prompt as its prose with each block of JSON it carries folded into one
 * line naming the step it came from: in order, when the prompt holds one
 * block per earlier step it reads, else the one step it reads, else none.
 */
export function promptParts(
  text: string,
  inputs: ActivityPromptInput[] = []
): PromptPart[] {
  const parts: PromptPart[] = [];
  let prose: string[] = [];
  let inData = false;
  let blocks = 0;
  for (const line of text.split('\n')) {
    if (inData && line.trim() !== '') continue;
    inData = false;
    if (looksLikeData(line)) {
      while (prose.length && !prose[prose.length - 1].trim()) prose.pop();
      if (prose.length && /:\s*$/.test(prose[prose.length - 1])) prose.pop();
      if (prose.join('').trim())
        parts.push({ kind: 'text', text: prose.join('\n') });
      prose = [];
      parts.push({ kind: 'data' });
      blocks += 1;
      inData = true;
      continue;
    }
    prose.push(line);
  }
  if (prose.join('').trim())
    parts.push({ kind: 'text', text: prose.join('\n') });
  const steps = inputs.filter(i => i.from === 'step' && i.name);
  const names = Array.from(new Set(steps.map(i => i.name as string)));
  let block = 0;
  return parts.map(part => {
    if (part.kind !== 'data')
      return { ...part, text: part.text.replace(/^\n+|\n+$/g, '') };
    const name =
      steps.length === blocks
        ? steps[block]?.name
        : names.length === 1
          ? names[0]
          : undefined;
    block += 1;
    return { kind: 'data', name };
  });
}

/** A branch label that is its item's JSON (older runs): the item's first text. */
function readableLabel(label: string | undefined): string | undefined {
  if (!label || !label.startsWith('{')) return label;
  const first = /"(?:[^"\\]|\\.)*"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(label);
  return first ? first[1].replace(/\\"/g, '"') : label;
}

/**
 * JSON cut off mid-stream, closed so it parses: an open string and the open
 * objects and lists are closed, a key still waiting for its value dropped.
 */
export function closePartialJson(text: string): unknown {
  let inString = false;
  let escaped = false;
  const open: string[] = [];
  for (const ch of text) {
    if (escaped) escaped = false;
    else if (inString) {
      if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') open.push('}');
    else if (ch === '[') open.push(']');
    else if (ch === '}' || ch === ']') open.pop();
  }
  let body = escaped ? text.slice(0, -1) : text;
  if (inString) body += '"';
  const closers = open.reverse().join('');
  const attempts = [
    body,
    body.replace(/,\s*$/, ''),
    body
      .replace(/:\s*[^\s"{[\]},][^,{}[\]"]*$/, ':')
      .replace(/,?\s*"(?:[^"\\]|\\.)*"\s*:?\s*$/, ''),
    body.replace(/,?\s*"(?:[^"\\]|\\.)*"\s*:?\s*$/, ''),
  ];
  for (const attempt of attempts) {
    try {
      return JSON.parse(attempt + closers);
    } catch {
      // the next, shorter attempt
    }
  }
  return null;
}

/**
 * A step's response as its fields when it wrote JSON; null for prose. With
 * `partial`, a response still streaming (or stopped) parses up to its cut.
 */
export function responseFields(
  text: string | undefined,
  fields: ActivityOutputField[] | undefined,
  partial = false
): Record<string, unknown> | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return null;
  let value: unknown = null;
  try {
    value = JSON.parse(trimmed);
  } catch {
    value = partial ? closePartialJson(trimmed) : null;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (partial && fields?.length && !fields.some(f => f.key in record))
    return null;
  return record;
}
