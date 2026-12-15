import type { ReactNode } from 'react';
import type {
  ActivityEvent,
  ActivityRoute,
} from '../ActivityPanel/activity.models';
import {
  ActivityBranchRow,
  ActivityRoundTag,
  ActivityStepStatus,
  ActivityToolFamily,
  ActivityView,
  reduceActivity,
} from '../ActivityPanel/activity.reduce';

/**
 * Rounds of a step's tool loop, as one box on its card: "1–5 of 8 ·
 * Knowledge · 9 calls · 31 results". Rounds in a row that did the same and
 * carry no tag share a box.
 */
export interface RoundSpan {
  first: number;
  last: number;
  /** What the rounds did: a tool family, the answer, or still thinking. */
  kind: ActivityToolFamily | 'answer' | 'thinking';
  calls: number;
  results: number;
  /** The answer's cited sources (answer only). */
  cited?: number;
  tags: ActivityRoundTag[];
  status: ActivityStepStatus;
}

/** How one step of the agent did in a test run. */
export interface StepRun {
  status: ActivityStepStatus;
  /** The live run is paused in this step, waiting for the person. */
  waiting?: boolean;
  /** From its first start to its last end; null while it runs. */
  durationMs: number | null;
  /** A step that called tools: the rounds it ran and its cap. */
  rounds?: { used: number; max: number | null };
  /** A For each step: one row per branch. */
  branches?: ActivityBranchRow[];
  /** A step that routes by a value: the value and where the run went. */
  route?: ActivityRoute;
  /** The step wrote the answer. */
  answered?: boolean;
  /**
   * The step's response: its fields as JSON, or its text. `chars` is the
   * whole length when the log has only the start of it.
   */
  output?: { text: string; chars?: number };
  /** The step's tool loop, round by round, when it ran two or more. */
  roundSpans?: RoundSpan[];
}

/** A test run shown on the Steps view. */
export interface AgentRun {
  /** The run's activity log, in stream order. */
  events: ActivityEvent[];
  isLive: boolean;
  /** The answer the run wrote, rendered, shown under the step that wrote it. */
  answer?: ReactNode;
}

export interface StepRuns {
  steps: Record<string, StepRun>;
  status: 'live' | 'done' | 'stopped' | 'failed';
  sources: { found: number; cited: number | null };
}

/**
 * Where a log node shows on the Steps view: a step's tool loop is part of
 * the step ("<flow>__tools__<step>" inside a flow step, or the step's own
 * TOOL_EXECUTOR), and a For each branch's steps are part of the For each.
 */
function ownerOf(
  node: string,
  forEach: string | undefined,
  toolsOwner: Record<string, string>
): string {
  if (forEach) return forEach;
  const inner = node.split('__tools__')[1];
  if (inner) return inner;
  return toolsOwner[node] ?? node;
}

/**
 * The run's log → each step's status, time, rounds, branches and route, keyed
 * by node id. `toolsOf` maps an LLM step to its tool loop nodes, as the
 * Steps view folds them.
 */
export function stepRunsOf(
  run: AgentRun,
  toolsOf: Record<string, string[]>
): StepRuns {
  const toolsOwner: Record<string, string> = {};
  Object.entries(toolsOf).forEach(([step, tools]) =>
    tools.forEach(tool => {
      toolsOwner[tool] = step;
    })
  );
  const view = reduceActivity(run.events, { isLive: run.isLive });
  const open: ActivityStepStatus =
    view.status === 'live'
      ? 'running'
      : view.status === 'failed'
        ? 'failed'
        : 'stopped';

  const spans = new Map<
    string,
    { start: number | null; end: number | null; open: Set<string> }
  >();
  const steps: Record<string, StepRun> = {};
  let answeredBy: string | undefined;
  run.events.forEach(event => {
    if (event.type === 'step.route') {
      const step = (steps[event.node] = steps[event.node] ?? {
        status: 'done',
        durationMs: null,
      });
      step.route = { key: '', value: event.path, to: event.to };
      return;
    }
    if (event.type !== 'step.start' && event.type !== 'step.end') return;
    const owner = ownerOf(event.node, event.forEach, toolsOwner);
    const span = spans.get(owner) ?? {
      start: null,
      end: null,
      open: new Set(),
    };
    spans.set(owner, span);
    if (event.type === 'step.start') {
      span.open.add(event.id);
      if (event.at != null && (span.start == null || event.at < span.start))
        span.start = event.at;
      return;
    }
    span.open.delete(event.id);
    if (event.at != null) {
      span.end = Math.max(span.end ?? 0, event.at);
      const began = event.at - (event.duration_ms ?? 0);
      if (span.start == null || began < span.start) span.start = began;
    }
    const step = (steps[owner] = steps[owner] ?? {
      status: 'done',
      durationMs: null,
    });
    // A step the run paused in (an Approval, a Human check, Ask the person)
    // waits while the run is live, and is stopped once the run ended there;
    // its next end after an answer says done.
    const waiting = !!event.interrupted && view.status === 'live';
    step.status = waiting ? 'running' : event.interrupted ? 'stopped' : 'done';
    step.waiting = waiting || undefined;
    if (event.kind === 'llm' && event.round != null && !event.forEach) {
      step.rounds = {
        used: Math.max(step.rounds?.used ?? 0, event.round),
        max: event.maxRounds ?? step.rounds?.max ?? null,
      };
    }
    if (event.route) step.route = event.route;
    const excerpt = event.developer?.response_excerpt;
    if (excerpt && !event.forEach)
      step.output = { text: excerpt, chars: event.developer?.response_chars };
    if (
      event.kind === 'llm' &&
      !event.forEach &&
      (event.outcome === 'answer' || event.outcome === 'structured')
    )
      answeredBy = owner;
  });

  spans.forEach((span, owner) => {
    const step = (steps[owner] = steps[owner] ?? {
      status: open,
      durationMs: null,
    });
    step.status = span.open.size > 0 ? open : step.status;
    step.durationMs =
      step.status === 'running' || span.start == null || span.end == null
        ? null
        : span.end - span.start;
  });
  view.beats.forEach(beat => {
    if (beat.type !== 'branches') return;
    steps[beat.node] = {
      ...steps[beat.node],
      status: beat.status,
      durationMs: beat.status === 'running' ? null : beat.durationMs,
      branches: beat.rows,
    };
  });
  if (answeredBy && steps[answeredBy]) steps[answeredBy].answered = true;

  const loop = Object.values(steps).find(
    step => !step.branches && (step.rounds?.used ?? 0) >= 2
  );
  if (loop) {
    const spans = roundSpansOf(
      reduceActivity(run.events, { isLive: run.isLive, rounds: true })
    );
    if (spans.length > 0) loop.roundSpans = spans;
  }

  return { steps, status: view.status, sources: view.sources };
}

/** The loop's rounds as boxes; see RoundSpan. */
function roundSpansOf(view: ActivityView): RoundSpan[] {
  if (!view.rounds) return [];
  const spans: RoundSpan[] = [];
  view.rounds.marks.forEach(mark => {
    const beats = view.beats.filter(b => b.inRound === mark.round);
    const tools = beats.flatMap(b => (b.type === 'tools' ? [b] : []));
    const answer = beats.find(b => b.type === 'answer');
    const kind: RoundSpan['kind'] = answer
      ? 'answer'
      : tools.length > 0
        ? tools[tools.length - 1].family
        : 'thinking';
    const status = beats.some(b => b.status === 'running')
      ? 'running'
      : (beats[beats.length - 1]?.status ?? 'done');
    const calls = tools.reduce((n, b) => n + b.calls.length, 0);
    const results =
      answer?.type === 'answer'
        ? view.sources.found
        : tools.reduce((n, b) => n + b.found, 0);
    const cited =
      answer?.type === 'answer' ? (view.sources.cited ?? undefined) : undefined;
    const last = spans[spans.length - 1];
    if (
      last &&
      last.kind === kind &&
      kind !== 'answer' &&
      last.tags.length === 0 &&
      mark.tags.length === 0 &&
      last.status === 'done' &&
      status === 'done'
    ) {
      last.last = mark.round;
      last.calls += calls;
      last.results += results;
      return;
    }
    spans.push({
      first: mark.round,
      last: mark.round,
      kind,
      calls,
      results,
      cited,
      tags: mark.tags,
      status,
    });
  });
  return spans;
}
