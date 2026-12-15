import {
  ACTIVITY_VERSION,
  ActivityCallMode,
  ActivityEvent,
  ActivityLlmOutcome,
  ActivityRoute,
  ActivitySource,
  ActivityStepKind,
  ActivityToolCall,
  ActivityToolRequest,
  StepBranchEvent,
  StepEndEvent,
  TodoItem,
} from './activity.models';
import { domainOf } from './activity.format';

/**
 * activity log → what the panel shows. Pure: the same events (and the same
 * clock) always give the same view, so live streaming, a reloaded
 * conversation and the tests all go through this one function.
 */

export type ActivityTurnStatus = 'live' | 'done' | 'stopped' | 'failed';
export type ActivityStepStatus = 'running' | 'done' | 'stopped' | 'failed';
export type ActivityPhaseId =
  'setup' | 'memory' | 'plan' | 'search' | 'coding' | 'reason' | 'answer';

export interface ActivityPhase {
  id: ActivityPhaseId;
  ms: number;
  /** The phase the agent is in right now (live only). */
  running: boolean;
}

export interface ActivitySourceView extends ActivitySource {
  domain: string;
  /** null while the turn runs: citations are only known once the answer exists. */
  cited: boolean | null;
  stepId: string;
  callSeq: number;
  query?: string;
}

export type ActivityCallStatus =
  'running' | 'done' | 'skipped' | 'denied' | 'failed' | 'stopped';

export interface ActivityCallView {
  key: string;
  seq: number;
  name: string;
  /** The search query, a subagent's task, or another tool's main argument. */
  query?: string;
  /** Why the agent made this call, in its own words. */
  purpose?: string;
  status: ActivityCallStatus;
  mode?: ActivityCallMode;
  durationMs?: number;
  resultCount?: number | null;
  excerpt?: string;
  error?: string;
  sources: ActivitySourceView[];
  hasDetails: boolean;
  /** The person was asked first and didn't approve it: it never ran. */
  declined?: boolean;
}

export type ActivityToolFamily =
  'search' | 'knowledge' | 'subagent' | 'plan' | 'files' | 'other';

interface BeatBase {
  id: string;
  status: ActivityStepStatus;
  durationMs: number | null;
  /** The round of the turn's tool loop this beat belongs to (see ActivityView.rounds). */
  inRound?: number;
}

/** One branch of a For each step: its item, how it ended and how long it ran. */
export interface ActivityBranchRow {
  branch: number;
  label: string;
  status: ActivityStepStatus;
  durationMs: number | null;
  error?: string;
}

export type ActivityRoundTag = 'betterQuery' | 'wrapUp' | 'lastRound';

/** What a round's divider says: "Round 6 of 8 · told to wrap up". */
export interface ActivityRoundMark {
  round: number;
  tags: ActivityRoundTag[];
  /** The round wrote the answer. */
  answer: boolean;
}

export type ActivityBeat =
  | (BeatBase & {
      type: 'memory';
      counts: { core: number; recalled: number };
      texts?: { core: string[]; recalled: string[] };
    })
  | (BeatBase & {
      type: 'plan';
      /** 1-based count of tool-calling rounds so far. */
      round: number;
      reasoning?: string;
      requests: ActivityToolRequest[];
      family: ActivityToolFamily;
    })
  | (BeatBase & {
      type: 'tools';
      family: ActivityToolFamily;
      calls: ActivityCallView[];
      found: number;
      cited: number | null;
      budget?: { used: number; max: number };
      todos?: TodoItem[];
    })
  | (BeatBase & { type: 'read'; sourcesRead: number })
  | (BeatBase & {
      type: 'answer';
      outcome: ActivityLlmOutcome;
      citedSources: ActivitySourceView[];
    })
  | (BeatBase & { type: 'thinking'; writing: boolean; name: string })
  | (BeatBase & {
      type: 'output';
      name: string;
      summary?: string;
      route?: ActivityRoute;
    })
  | (BeatBase & {
      type: 'branches';
      /** The For each step. */
      node: string;
      name: string;
      rows: ActivityBranchRow[];
    })
  | (BeatBase & { type: 'empty'; name: string })
  | (BeatBase & { type: 'input'; interrupted: boolean });

export interface ActivityEvidenceGroup {
  stepId: string;
  /** Position of this step among the story's beats, for cross-links. */
  beatId: string;
  family: ActivityToolFamily;
  status: ActivityStepStatus;
  durationMs: number | null;
  calls: ActivityCallView[];
  sources: ActivitySourceView[];
  failedCalls: ActivityCallView[];
  found: number;
  cited: number | null;
}

export interface ActivityDeveloperEntry {
  stepId: string;
  name: string;
  prompt?: string;
  response?: string;
}

export type ActivityCurrent =
  | { kind: 'memory' }
  | { kind: 'thinking' }
  | { kind: 'writing' }
  | { kind: 'search'; query?: string }
  | { kind: 'tool'; name: string }
  | { kind: 'input' };

export interface ActivityView {
  status: ActivityTurnStatus;
  /** True when the log has no events worth showing. */
  isEmpty: boolean;
  /** False when the receipt would only show blanks and zeros (history converted
   * without timings, a plain answer with no tools or memories). */
  hasReceipt: boolean;
  /** Milliseconds the turn took (or has taken so far); null when unknown. */
  totalMs: number | null;
  phases: ActivityPhase[];
  searches: { used: number; max: number | null };
  sources: { found: number; cited: number | null };
  memories: { core: number; recalled: number };
  memoryTexts?: { core: string[]; recalled: string[] };
  beats: ActivityBeat[];
  evidence: ActivityEvidenceGroup[];
  /** Cited from the model's own knowledge: counted with the sources, found by no step. */
  knowledge: ActivitySourceView[];
  developer: ActivityDeveloperEntry[];
  current?: ActivityCurrent;
  /** The live run is paused, waiting for the person's answer. */
  waiting: boolean;
  /** The answer is streaming, so the agent is done thinking (live only). */
  answering: boolean;
  /**
   * The turn's tool loop, round by round: when asked for (ReduceOptions.rounds)
   * and one step ran every model call of the turn in two or more rounds.
   */
  rounds?: {
    used: number;
    max: number | null;
    /** The loop reached its cap, so its last round ran without tools. */
    hitCap: boolean;
    marks: ActivityRoundMark[];
  };
  /** Branches the turn's For each steps ran. */
  branches: number;
}

export interface ReduceOptions {
  isLive: boolean;
  /**
   * Milliseconds since the turn started, on the server's clock: now while
   * live, or where the clock stood when the reply stopped being live. A turn
   * that never logged its end ends there.
   */
  nowMs?: number;
  /** The message's stop reason; "cancelled" means the user stopped it. */
  stopReason?: string | null;
  /** Cited source indices for logs whose turn.end carries none (older records). */
  citedFallback?: number[] | null;
  /**
   * Sources the answer cites from the model's own knowledge. No step found
   * them, so they come from the message's source list, not the log.
   */
  knowledgeSources?: ActivitySource[] | null;
  /** Group the turn's tool loop into rounds (the agent editor's Try it). */
  rounds?: boolean;
}

/**
 * Rounds before the last that tell the model to wrap up, as the retrieval
 * server's llm node does (_WRAP_UP_ROUNDS): with a cap of 8, from round 6.
 */
const WRAP_UP_ROUNDS = 2;

interface StepRecord {
  id: string;
  kind: ActivityStepKind;
  node: string;
  name: string;
  startAt: number | null;
  firstTokenMs?: number;
  /** The step began writing a tool call (`step.calling`). */
  calling?: boolean;
  /** The step wrote more than a preamble's worth of text (`step.writing`). */
  writing?: boolean;
  end?: StepEndEvent;
  liveCalls: Map<string, ActivityToolCall>;
  /** The For each or Parallel step that ran this one, and in which branch. */
  forEach?: string;
  parallel?: string;
  branch?: number;
  label?: string;
}

const KNOWN_TYPES = new Set([
  'turn.start',
  'step.start',
  'step.prompt',
  'step.text',
  'step.progress',
  'step.calling',
  'step.writing',
  'step.call',
  'step.end',
  'step.branch',
  'step.sources',
  'step.route',
  'step.coding',
  'turn.end',
]);

const SEARCH_TOOLS = new Set(['web_search']);
const ASK_USER_TOOL = 'ask_user';
const KNOWLEDGE_TOOLS = new Set(['search_knowledge_base']);
const SUBAGENT_TOOLS = new Set(['spawn_agent']);
const PLAN_TOOLS = new Set(['write_todos']);
const FILE_TOOLS = new Set(['fs_read', 'fs_write', 'fs_list']);
/** The step id knowledge sources carry: no step of the log found them. */
const KNOWLEDGE_STEP = 'knowledge';

export function toolFamily(names: string[]): ActivityToolFamily {
  if (names.length === 0) return 'other';
  const all = (set: Set<string>) => names.every(n => set.has(n));
  if (all(SEARCH_TOOLS)) return 'search';
  if (all(KNOWLEDGE_TOOLS)) return 'knowledge';
  if (all(SUBAGENT_TOOLS)) return 'subagent';
  if (all(PLAN_TOOLS)) return 'plan';
  if (all(FILE_TOOLS)) return 'files';
  return 'other';
}

/** Append one streamed event, ignoring anything that is not a v2 activity event. */
export function appendActivity(
  events: ActivityEvent[] | null | undefined,
  event: unknown
): ActivityEvent[] {
  const list = events ?? [];
  return isActivityEvent(event) ? [...list, event] : list;
}

export function isActivityEvent(event: unknown): event is ActivityEvent {
  if (!event || typeof event !== 'object') return false;
  const e = event as { v?: unknown; type?: unknown };
  return (
    e.v === ACTIVITY_VERSION &&
    typeof e.type === 'string' &&
    KNOWN_TYPES.has(e.type)
  );
}

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** The argument that says what a call is about: a query, a task, a path. */
function mainArgument(args?: Record<string, unknown>): string | undefined {
  if (!args) return undefined;
  return (
    str(args.query) ??
    str(args.prompt) ??
    str(args.path) ??
    str(args.title) ??
    str(args.filename)
  );
}

function callStatus(
  call: ActivityToolCall,
  stepStatus: ActivityStepStatus
): ActivityCallStatus {
  if (call.error) return 'failed';
  if (call.mode === 'skip') return 'skipped';
  if (call.mode === 'exhausted') return 'denied';
  return stepStatus === 'running' || stepStatus === 'done'
    ? 'done'
    : stepStatus;
}

/** The run is paused on the person: its last step ended interrupted, and none is open. */
export function isWaitingOnPerson(events: ActivityEvent[]): boolean {
  const open = new Set<string>();
  let lastInterrupted = false;
  for (const e of events) {
    if (e.type === 'step.start') {
      open.add(e.id);
      lastInterrupted = false;
    } else if (e.type === 'step.end') {
      open.delete(e.id);
      lastInterrupted = !!e.interrupted;
    }
  }
  return lastInterrupted && open.size === 0;
}

export function reduceActivity(
  events: ActivityEvent[] | null | undefined,
  options: ReduceOptions
): ActivityView {
  const log = (events ?? []).filter(isActivityEvent);
  const steps: StepRecord[] = [];
  const byId = new Map<string, StepRecord>();
  let turnEnd: Extract<ActivityEvent, { type: 'turn.end' }> | undefined;
  const branchEnds: StepBranchEvent[] = [];
  /** "<For each>#<branch>" -> the run's index for each index the branch reported. */
  const renumbers = new Map<string, Record<string, number>>();
  let lastAt = 0;

  const stepFor = (
    id: string,
    kind: ActivityStepKind,
    node: string,
    name: string,
    at: number | null
  ): StepRecord => {
    let step = byId.get(id);
    if (!step) {
      step = { id, kind, node, name, startAt: at, liveCalls: new Map() };
      byId.set(id, step);
      steps.push(step);
    }
    return step;
  };
  const place = (
    step: StepRecord,
    event: Extract<ActivityEvent, { type: 'step.start' | 'step.end' }>
  ) => {
    step.forEach = step.forEach ?? event.forEach;
    step.parallel = step.parallel ?? event.parallel;
    step.branch = step.branch ?? event.branch;
    step.label = step.label ?? event.label;
  };

  for (const event of log) {
    if (typeof event.at === 'number') lastAt = Math.max(lastAt, event.at);
    switch (event.type) {
      case 'step.start':
        place(
          stepFor(event.id, event.kind, event.node, event.name, event.at),
          event
        );
        break;
      case 'step.progress': {
        const step = byId.get(event.id);
        if (step) step.firstTokenMs = event.first_token_ms;
        break;
      }
      case 'step.calling': {
        const step = byId.get(event.id);
        if (step) step.calling = true;
        break;
      }
      case 'step.writing': {
        const step = byId.get(event.id);
        if (step) step.writing = true;
        break;
      }
      case 'step.call': {
        const step = byId.get(event.id);
        if (step && event.call) {
          const key =
            event.call.id || `seq-${event.call.seq ?? step.liveCalls.size + 1}`;
          step.liveCalls.set(key, event.call);
        }
        break;
      }
      case 'step.end': {
        const startAt =
          typeof event.at === 'number' && typeof event.duration_ms === 'number'
            ? event.at - event.duration_ms
            : null;
        const step = stepFor(
          event.id,
          event.kind,
          event.node,
          event.name,
          startAt
        );
        step.end = event;
        place(step, event);
        if (event.first_token_ms != null)
          step.firstTokenMs = event.first_token_ms;
        break;
      }
      case 'step.branch':
        branchEnds.push(event);
        break;
      case 'step.sources':
        renumbers.set(`${event.node}#${event.branch}`, event.renumber ?? {});
        break;
      case 'turn.end':
        turnEnd = event;
        break;
      default:
        break;
    }
  }

  let status: ActivityTurnStatus;
  if (turnEnd) status = turnEnd.outcome === 'error' ? 'failed' : 'done';
  else if (options.isLive) status = 'live';
  else status = 'stopped';

  const clockMs = Math.max(options.nowMs ?? lastAt, lastAt);
  const nowMs = status === 'live' ? clockMs : undefined;
  const totalMs = turnEnd
    ? (turnEnd.duration_ms ?? (lastAt || null))
    : status === 'live'
      ? clockMs
      : clockMs || null;

  const openStatus: ActivityStepStatus =
    status === 'live' ? 'running' : status === 'failed' ? 'failed' : 'stopped';
  const stepStatus = (step: StepRecord): ActivityStepStatus =>
    step.end ? (step.end.interrupted ? 'stopped' : 'done') : openStatus;
  const stepDuration = (step: StepRecord): number | null => {
    if (step.end?.duration_ms != null) return step.end.duration_ms;
    if (step.startAt == null) return null;
    const until = status === 'live' ? nowMs! : (totalMs ?? lastAt);
    return Math.max(0, until - step.startAt);
  };

  // Interim source lists hold every result, so citations come from turn.end;
  // only a finished turn's own source list may stand in for older records.
  const citedIndices: Set<number> | null = turnEnd?.cited
    ? new Set(turnEnd.cited)
    : status === 'done' && options.citedFallback
      ? new Set(options.citedFallback)
      : null;
  const isCited = (index: number): boolean | null =>
    citedIndices ? citedIndices.has(index) : null;

  // Pair each tools step with the requests of the llm step that asked for it.
  // Branches run side by side, so each pairs within its own branch.
  const requestsFor = new Map<string, ActivityToolRequest[]>();
  const pending = new Map<string, ActivityToolRequest[]>();
  const branchKey = (step: StepRecord) =>
    `${step.forEach ?? step.parallel ?? ''}#${step.branch ?? ''}`;
  for (const step of steps) {
    if (step.kind === 'llm' && step.end?.outcome === 'tool_calls') {
      pending.set(branchKey(step), step.end.tool_calls ?? []);
    } else if (step.kind === 'tools') {
      requestsFor.set(step.id, pending.get(branchKey(step)) ?? []);
      pending.delete(branchKey(step));
    }
  }

  const callsOf = (step: StepRecord): ActivityCallView[] => {
    const status = stepStatus(step);
    const renumber = step.forEach
      ? renumbers.get(`${step.forEach}#${step.branch}`)
      : undefined;
    const indexOf = (index: number) => renumber?.[String(index)] ?? index;
    const requests = requestsFor.get(step.id) ?? [];
    const purposeOf = (id?: string) =>
      str(requests.find(r => r.id === id)?.args?.purpose);
    if (step.end) {
      return (step.end.calls ?? []).map((call, i) => {
        const seq = call.seq ?? i + 1;
        const query = mainArgument(call.args);
        return {
          key: call.id || `seq-${seq}`,
          seq,
          name: call.name,
          query,
          purpose: str(call.args?.purpose) ?? purposeOf(call.id),
          status: callStatus(call, status),
          mode: call.mode,
          durationMs: call.duration_ms ?? undefined,
          resultCount: call.result_count,
          excerpt: str(call.result_excerpt),
          error: str(call.error),
          sources: (call.sources ?? []).map(source => ({
            ...source,
            index: indexOf(source.index),
            domain: domainOf(source.url),
            cited: isCited(indexOf(source.index)),
            stepId: step.id,
            callSeq: seq,
            query,
          })),
          hasDetails: !!call.details && Object.keys(call.details).length > 0,
          declined: !!call.asked && call.asked.decision !== 'approve',
        };
      });
    }
    // Running (or cut off): the requested calls, ticked off as they finish.
    return requests.map((request, i) => {
      const live =
        step.liveCalls.get(request.id) ?? step.liveCalls.get(`seq-${i + 1}`);
      const seq = live?.seq ?? i + 1;
      const base: ActivityCallView = {
        key: request.id || `seq-${seq}`,
        seq,
        name: request.name,
        query: mainArgument(request.args),
        purpose: str(request.args?.purpose),
        status: status === 'running' ? 'running' : status,
        sources: [],
        hasDetails: false,
      };
      if (!live) return base;
      return {
        ...base,
        status: callStatus(live, 'done'),
        mode: live.mode,
        durationMs: live.duration_ms ?? undefined,
        resultCount: live.result_count,
        error: str(live.error),
      };
    });
  };

  const finalAnswer = [...steps]
    .reverse()
    .find(
      s =>
        s.kind === 'llm' &&
        !s.forEach &&
        (s.end?.outcome === 'answer' || s.end?.outcome === 'structured')
    );

  // The tool loop shown round by round: one step made every model call.
  const topLlm = steps.filter(
    s => s.kind === 'llm' && !s.forEach && !s.parallel
  );
  const loopNode =
    options.rounds &&
    topLlm.length > 0 &&
    topLlm.every(s => s.node === topLlm[0].node) &&
    topLlm.some(
      s =>
        s.end?.round != null &&
        (s.end.round >= 2 || s.end.outcome === 'tool_calls')
    )
      ? topLlm[0].node
      : undefined;
  const roundOfStep = new Map<string, number>();
  let maxRounds: number | null = null;
  if (loopNode) {
    let last = 0;
    let pendingRound: number | null = null;
    for (const step of steps) {
      if (step.forEach || step.parallel) continue;
      if (step.kind === 'llm' && step.node === loopNode) {
        last = step.end?.round ?? last + 1;
        if (step.end?.maxRounds != null) maxRounds = step.end.maxRounds;
        roundOfStep.set(step.id, last);
        pendingRound = step.end?.outcome === 'tool_calls' ? last : null;
      } else if (step.kind === 'tools' && pendingRound != null) {
        roundOfStep.set(step.id, pendingRound);
        pendingRound = null;
      }
    }
  }

  // ----- beats, evidence, totals ---------------------------------------------
  const beats: ActivityBeat[] = [];
  const evidence: ActivityEvidenceGroup[] = [];
  const developer: ActivityDeveloperEntry[] = [];
  const foundSources = new Map<number, ActivitySourceView>();
  let memories = { core: 0, recalled: 0 };
  let memoryTexts: { core: string[]; recalled: string[] } | undefined;
  let searchesUsed = 0;
  let searchMax: number | null = null;
  let toolRounds = 0;
  let sawTools = false;
  /** Each For each step's one beat, in place of its branches' steps. */
  const flows = new Map<string, Extract<ActivityBeat, { type: 'branches' }>>();

  // A step that sent its prompt as step.prompt leaves it out of step.end.
  const promptsById = new Map<string, string>();
  for (const event of log)
    if (event.type === 'step.prompt' && event.prompt)
      promptsById.set(event.id, event.prompt);

  for (const step of steps) {
    const st = stepStatus(step);
    const durationMs = stepDuration(step);
    const end = step.end;
    const prompt = end?.developer?.prompt_excerpt ?? promptsById.get(step.id);
    if (end && (prompt || end.developer?.response_excerpt)) {
      developer.push({
        stepId: step.id,
        name: step.name,
        prompt,
        response: end.developer?.response_excerpt,
      });
    }
    if (step.forEach && !flows.has(step.forEach)) {
      const beat = {
        type: 'branches' as const,
        id: step.forEach,
        status: st,
        durationMs: null,
        node: step.forEach,
        name: step.name,
        rows: [],
      };
      flows.set(step.forEach, beat);
      beats.push(beat);
    }
    if (step.forEach && step.kind !== 'tools') continue;
    // A coding agent's work shows in the thinking panel's own row, not as a beat.
    if (step.kind === 'coding') continue;

    if (step.kind === 'memory') {
      const counts = end?.counts ?? { core: 0, recalled: 0 };
      memories = {
        core: memories.core + counts.core,
        recalled: memories.recalled + counts.recalled,
      };
      if (end?.memories) {
        memoryTexts = {
          core: [...(memoryTexts?.core ?? []), ...end.memories.core],
          recalled: [
            ...(memoryTexts?.recalled ?? []),
            ...end.memories.recalled,
          ],
        };
      }
      beats.push({
        type: 'memory',
        id: step.id,
        status: st,
        durationMs,
        counts,
        texts: end?.memories,
      });
      continue;
    }

    if (step.kind === 'input' || step.kind === 'approval') {
      beats.push({
        type: 'input',
        id: step.id,
        status: st,
        durationMs,
        interrupted: !!end?.interrupted,
      });
      continue;
    }

    if (step.kind === 'tools') {
      sawTools = true;
      const calls = callsOf(step);
      // A round that paused to ask the person (ask_user) ran nothing yet:
      // it reads like a Human check, and the resumed round runs the calls.
      if (
        end?.interrupted &&
        calls.length === 0 &&
        (requestsFor.get(step.id) ?? []).some(r => r.name === ASK_USER_TOOL)
      ) {
        beats.push({
          type: 'input',
          id: step.id,
          status: st,
          durationMs,
          interrupted: true,
        });
        continue;
      }
      for (const call of calls) {
        // The backend's budget counts every search it dispatched; skipped,
        // denied and declined calls never reached the provider.
        if (
          SEARCH_TOOLS.has(call.name) &&
          call.status !== 'skipped' &&
          call.status !== 'denied' &&
          !call.declined
        ) {
          searchesUsed += 1;
        }
        for (const source of call.sources) {
          if (!foundSources.has(source.index))
            foundSources.set(source.index, source);
        }
      }
      if (end?.budget) searchMax = end.budget.max;
      const sources = calls.flatMap(c => c.sources);
      const citedCount = citedIndices
        ? sources.filter(s => s.cited).length
        : null;
      const family = toolFamily(calls.map(c => c.name));
      evidence.push({
        stepId: step.id,
        beatId: step.forEach ?? step.id,
        family,
        status: st,
        durationMs,
        calls,
        sources,
        failedCalls: calls.filter(
          c =>
            c.status === 'failed' ||
            c.status === 'skipped' ||
            c.status === 'denied'
        ),
        found: sources.length,
        cited: citedCount,
      });
      if (step.forEach) continue;
      beats.push({
        type: 'tools',
        id: step.id,
        status: st,
        durationMs,
        family,
        calls,
        found: sources.length,
        cited: citedCount,
        budget: end?.budget,
        todos: end?.todos,
      });
      continue;
    }

    // llm
    if (!end) {
      beats.push({
        type: 'thinking',
        id: step.id,
        status: st,
        durationMs,
        writing: step.firstTokenMs != null,
        name: step.name,
      });
      continue;
    }
    if (end.outcome === 'tool_calls') {
      toolRounds += 1;
      const requests = end.tool_calls ?? [];
      beats.push({
        type: 'plan',
        id: step.id,
        status: st,
        durationMs,
        round: toolRounds,
        reasoning: str(end.reasoning),
        requests,
        family: toolFamily(requests.map(r => r.name)),
      });
      continue;
    }
    if (step === finalAnswer) {
      const first = step.firstTokenMs;
      const split =
        sawTools && first != null && durationMs != null && first < durationMs;
      if (split) {
        beats.push({
          type: 'read',
          id: `${step.id}#read`,
          status: st,
          durationMs: first!,
          sourcesRead: foundSources.size,
        });
      }
      beats.push({
        type: 'answer',
        id: step.id,
        status: st,
        durationMs: split ? durationMs! - first! : durationMs,
        outcome: end.outcome as ActivityLlmOutcome,
        citedSources: [],
      });
      continue;
    }
    if (end.outcome === 'output') {
      beats.push({
        type: 'output',
        id: step.id,
        status: st,
        durationMs,
        name: step.name,
        summary: end.route ? undefined : str(end.summary),
        route: end.route,
      });
      continue;
    }
    if (end.outcome === 'answer' || end.outcome === 'structured') {
      beats.push({
        type: 'output',
        id: step.id,
        status: st,
        durationMs,
        name: step.name,
        route: end.route,
      });
      continue;
    }
    beats.push({
      type: 'empty',
      id: step.id,
      status: st,
      durationMs,
      name: step.name,
    });
  }

  const until = status === 'live' ? nowMs! : (totalMs ?? lastAt);
  let branchCount = 0;
  flows.forEach((beat, node) => {
    const inner = steps.filter(s => s.forEach === node);
    const ends = branchEnds.filter(e => e.node === node);
    const rows = new Map<
      number,
      ActivityBranchRow & { start: number | null; endAt?: number | null }
    >();
    inner.forEach(s => {
      const n = s.branch ?? 0;
      const row = rows.get(n) ?? {
        branch: n,
        label: s.label ?? '',
        status: openStatus,
        durationMs: null,
        start: s.startAt,
      };
      if (s.startAt != null && (row.start == null || s.startAt < row.start))
        row.start = s.startAt;
      row.label = row.label || s.label || '';
      rows.set(n, row);
    });
    ends.forEach(e => {
      const row = rows.get(e.branch) ?? {
        branch: e.branch,
        label: e.label,
        status: openStatus,
        durationMs: null,
        start: e.at != null ? e.at - e.duration_ms : null,
      };
      row.label = e.label || row.label;
      row.status = e.status === 'ok' ? 'done' : 'failed';
      row.durationMs = e.duration_ms;
      row.error = str(e.error);
      row.endAt = e.at;
      rows.set(e.branch, row);
    });
    const list = Array.from(rows.values()).sort((a, b) => a.branch - b.branch);
    list.forEach(row => {
      if (row.endAt === undefined && row.start != null)
        row.durationMs = Math.max(0, until - row.start);
    });
    const allEnded = list.length > 0 && list.every(r => r.endAt !== undefined);
    const lastInner = Math.max(...inner.map(s => steps.indexOf(s)));
    const later = steps.slice(lastInner + 1).some(s => !s.forEach);
    beat.name = ends[0]?.name ?? beat.name;
    beat.status =
      allEnded && (status !== 'live' || later)
        ? list.every(r => r.status === 'failed')
          ? 'failed'
          : 'done'
        : openStatus;
    const starts = list.flatMap(r => (r.start != null ? [r.start] : []));
    const endAts = list.flatMap(r => (r.endAt != null ? [r.endAt] : []));
    const finish =
      beat.status === 'running' || endAts.length === 0
        ? until
        : Math.max(...endAts);
    beat.durationMs =
      starts.length > 0 ? Math.max(0, finish - Math.min(...starts)) : null;
    beat.rows = list.map(({ start: _s, endAt: _e, ...row }) => row);
    branchCount += list.length;
  });

  let rounds: ActivityView['rounds'];
  if (loopNode) {
    beats.forEach(beat => {
      const round = roundOfStep.get(beat.id.replace(/#read$/, ''));
      if (round != null) beat.inRound = round;
    });
    const numbers = Array.from(new Set(beats.flatMap(b => b.inRound ?? [])));
    const used = Math.max(0, ...numbers);
    const queriesOf = (round: number) =>
      beats.flatMap(b =>
        b.type === 'tools' && b.inRound === round
          ? b.calls.flatMap(c =>
              c.query && (b.family === 'search' || b.family === 'knowledge')
                ? [{ name: c.name, query: c.query }]
                : []
            )
          : []
      );
    const firstWrapUp = numbers.find(
      r => maxRounds != null && r >= maxRounds - WRAP_UP_ROUNDS && r < maxRounds
    );
    const answerRound = finalAnswer
      ? roundOfStep.get(finalAnswer.id)
      : undefined;
    rounds = {
      used,
      max: maxRounds,
      hitCap: maxRounds != null && used >= maxRounds,
      marks: numbers.map(round => {
        const tags: ActivityRoundTag[] = [];
        const earlier = numbers
          .filter(r => r < round)
          .flatMap(r => queriesOf(r));
        const before = queriesOf(round - 1);
        if (
          queriesOf(round).some(
            q =>
              before.some(p => p.name === q.name) &&
              !earlier.some(p => p.name === q.name && p.query === q.query)
          )
        )
          tags.push('betterQuery');
        if (round === firstWrapUp) tags.push('wrapUp');
        if (maxRounds != null && round >= maxRounds) tags.push('lastRound');
        return { round, tags, answer: round === answerRound };
      }),
    };
  }

  const cited = citedIndices
    ? Array.from(foundSources.values()).filter(s => citedIndices.has(s.index))
    : null;
  const knowledge: ActivitySourceView[] =
    status === 'live'
      ? []
      : (options.knowledgeSources ?? []).map(source => ({
          ...source,
          domain: '',
          cited: true,
          stepId: KNOWLEDGE_STEP,
          callSeq: 0,
        }));
  const citedCount =
    cited || knowledge.length > 0
      ? (cited?.length ?? 0) + knowledge.length
      : null;
  for (const beat of beats) {
    if (beat.type === 'answer' && citedCount != null) {
      beat.citedSources = [...(cited ?? []), ...knowledge].sort(
        (a, b) => a.index - b.index
      );
    }
  }

  return {
    status,
    isEmpty: steps.length === 0,
    hasReceipt:
      status === 'live' ||
      totalMs != null ||
      searchesUsed > 0 ||
      foundSources.size > 0 ||
      knowledge.length > 0 ||
      memories.core + memories.recalled > 0,
    totalMs,
    phases: phasesOf(steps, {
      status,
      totalMs,
      stepStatus,
      stepDuration,
      finalAnswer,
    }),
    searches: { used: searchesUsed, max: searchMax },
    sources: {
      found: foundSources.size + knowledge.length,
      cited: citedCount,
    },
    memories,
    memoryTexts,
    beats,
    evidence,
    knowledge,
    developer,
    current:
      status === 'live' ? currentOf(steps, stepStatus, callsOf) : undefined,
    waiting: status === 'live' && isWaitingOnPerson(log),
    answering: status === 'live' && isAnswering(steps, finalAnswer),
    rounds,
    branches: branchCount,
  };
}

/**
 * The newest step is the answer: an llm step past a preamble's worth of text
 * with no tool call (`step.writing`, never `step.calling`), or the answer step
 * that just ended.
 */
function isAnswering(steps: StepRecord[], finalAnswer?: StepRecord): boolean {
  const latest = steps[steps.length - 1];
  if (!latest || latest.kind !== 'llm') return false;
  if (latest.end) return latest === finalAnswer;
  return !!latest.writing && !latest.calling;
}

const PHASE_ORDER: ActivityPhaseId[] = [
  'setup',
  'memory',
  'plan',
  'search',
  'coding',
  'reason',
  'answer',
];

function phasesOf(
  steps: StepRecord[],
  ctx: {
    status: ActivityTurnStatus;
    totalMs: number | null;
    stepStatus: (s: StepRecord) => ActivityStepStatus;
    stepDuration: (s: StepRecord) => number | null;
    finalAnswer?: StepRecord;
  }
): ActivityPhase[] {
  const ms: Record<ActivityPhaseId, number> = {
    setup: 0,
    coding: 0,
    memory: 0,
    plan: 0,
    search: 0,
    reason: 0,
    answer: 0,
  };
  let running: ActivityPhaseId | undefined;
  let sawTools = false;
  let counted = 0;

  for (const step of steps) {
    const duration = ctx.stepDuration(step) ?? 0;
    const live = ctx.stepStatus(step) === 'running';
    counted += duration;
    if (step.kind === 'memory') {
      ms.memory += duration;
      if (live) running = 'memory';
    } else if (step.kind === 'tools') {
      sawTools = true;
      ms.search += duration;
      if (live) running = 'search';
    } else if (step.kind === 'input' || step.kind === 'approval') {
      ms.setup += duration;
    } else if (step.kind === 'coding') {
      ms.coding += duration;
      if (live) running = 'coding';
    } else {
      const outcome = step.end?.outcome;
      const first = step.firstTokenMs;
      if (step === ctx.finalAnswer && first != null && first <= duration) {
        ms.reason += first;
        ms.answer += duration - first;
      } else if (live && first != null && first <= duration) {
        ms[sawTools ? 'reason' : 'plan'] += first;
        ms.answer += duration - first;
        running = 'answer';
      } else if (step === ctx.finalAnswer) {
        ms.answer += duration;
      } else if (outcome === 'tool_calls' || (live && !sawTools)) {
        ms[sawTools ? 'reason' : 'plan'] += duration;
        if (live) running = sawTools ? 'reason' : 'plan';
      } else {
        ms.reason += duration;
        if (live) running = 'reason';
      }
    }
  }
  if (ctx.totalMs != null && ctx.totalMs > counted) {
    ms.setup += ctx.totalMs - counted;
  }
  // Live with no step open: the agent is between steps or not started yet.
  if (ctx.status === 'live' && !running) running = 'setup';
  return PHASE_ORDER.filter(id => ms[id] > 0 || running === id).map(id => ({
    id,
    ms: ms[id],
    running: running === id,
  }));
}

function currentOf(
  steps: StepRecord[],
  stepStatus: (s: StepRecord) => ActivityStepStatus,
  callsOf: (s: StepRecord) => ActivityCallView[]
): ActivityCurrent | undefined {
  const open = [...steps].reverse().find(s => stepStatus(s) === 'running');
  if (!open) return undefined;
  if (open.kind === 'memory') return { kind: 'memory' };
  if (open.kind === 'input' || open.kind === 'approval')
    return { kind: 'input' };
  if (open.kind === 'coding') return { kind: 'tool', name: open.name };
  if (open.kind === 'tools') {
    const calls = callsOf(open);
    const next = calls.find(c => c.status === 'running') ?? calls[0];
    if (next && SEARCH_TOOLS.has(next.name))
      return { kind: 'search', query: next.query };
    return { kind: 'tool', name: next?.name ?? open.name };
  }
  return open.firstTokenMs != null ? { kind: 'writing' } : { kind: 'thinking' };
}
