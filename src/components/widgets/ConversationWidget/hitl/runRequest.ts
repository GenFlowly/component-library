import type { TFunction } from 'i18next';

/**
 * What a paused run asks the person (the stream's `awaiting_input`), as
 * `graph/approvals.py` builds it. Every request names the id its answer must
 * carry; `fixtures/` holds one of each.
 */
export interface ApprovalRequest {
  type: 'approval';
  request_id: string;
  node: string;
  name: string;
  question: string;
  shown_node: string;
  shown_name: string;
  /** The shown step's response, exactly as it wrote it. */
  content: string;
  round: number;
  max_rounds: number;
  /** False on the last round, or with no step to send back to. */
  can_change: boolean;
  run_id?: string;
}

export interface ToolApprovalRequest {
  type: 'tool_approval';
  request_id: string;
  node: string;
  name: string;
  call_id: string;
  tool: string;
  label: string;
  /** The model's arguments, exactly as the call would run with them. */
  args: Record<string, unknown>;
  index: number;
  count: number;
  can_change: boolean;
  run_id?: string;
}

/** One answer a coding agent's question offers. */
export interface ReplyOption {
  label: string;
  description?: string;
}

/**
 * The model's ask_user question, an old Human check step, or a coding agent's
 * question from the Mac (coding_question, with options to pick from): answered
 * with a picked option or typed text.
 */
export interface ReplyRequest {
  type: 'ask_user' | 'human_input' | 'coding_question';
  request_id?: string;
  node?: string;
  prompt?: string;
  call_id?: string;
  run_id?: string;
  /** A short name for the question, shown above it. */
  header?: string;
  options?: ReplyOption[];
  /** Several options can be picked; the reply lists them. */
  multiSelect?: boolean;
  /** The coding agent's tool that asked (AskUserQuestion, or a tool it wants to use). */
  tool?: string;
}

export type RunRequest = ApprovalRequest | ToolApprovalRequest | ReplyRequest;

export type RunDecision = 'approve' | 'changes' | 'reject';

/** The body of `POST /runs/{id}/resume`. */
export type RunAnswer =
  | { request_id?: string; decision: RunDecision; note?: string }
  | { request_id?: string; reply: string; selections?: string[] };

/** The longest note the server takes; a longer one counts as Reject. */
export const NOTE_MAX_CHARS = 2000;

export function isDecisionRequest(
  request: RunRequest
): request is ApprovalRequest | ToolApprovalRequest {
  return request.type === 'approval' || request.type === 'tool_approval';
}

/** Reads the stream's request; anything else is a reply request with its prompt. */
export function runRequestOf(value: unknown): RunRequest {
  const v = (value && typeof value === 'object' ? value : {}) as Record<
    string,
    unknown
  >;
  if (v.type === 'approval' || v.type === 'tool_approval')
    return v as unknown as RunRequest;
  const options = Array.isArray(v.options)
    ? v.options
        .filter(
          (o): o is { label: string; description?: unknown } =>
            !!o &&
            typeof o === 'object' &&
            typeof (o as ReplyOption).label === 'string'
        )
        .map(o => ({
          label: o.label,
          ...(typeof o.description === 'string' && o.description
            ? { description: o.description }
            : {}),
        }))
    : [];
  return {
    type:
      v.type === 'ask_user' || v.type === 'coding_question'
        ? v.type
        : 'human_input',
    request_id: typeof v.request_id === 'string' ? v.request_id : undefined,
    node: typeof v.node === 'string' ? v.node : undefined,
    prompt: typeof v.prompt === 'string' ? v.prompt : undefined,
    call_id: typeof v.call_id === 'string' ? v.call_id : undefined,
    run_id: typeof v.run_id === 'string' ? v.run_id : undefined,
    ...(typeof v.header === 'string' && v.header ? { header: v.header } : {}),
    ...(options.length ? { options } : {}),
    ...(v.multiSelect === true ? { multiSelect: true } : {}),
    ...(typeof v.tool === 'string' && v.tool ? { tool: v.tool } : {}),
  };
}

/** A decision, naming the request it answers. */
export function decisionAnswer(
  request: RunRequest,
  decision: RunDecision,
  note?: string
): RunAnswer {
  const trimmed = note?.trim();
  return {
    request_id: request.request_id,
    decision,
    ...(decision === 'changes' && trimmed ? { note: trimmed } : {}),
  };
}

/** A reply: typed text, or the picked options (listed, and joined as the reply). */
export function replyAnswer(
  request: RunRequest,
  reply: string,
  selections?: string[]
): RunAnswer {
  return {
    request_id: request.request_id,
    reply,
    ...(selections?.length ? { selections } : {}),
  };
}

/** The options a reply request offers, when it has any. */
export function requestOptions(request: RunRequest): ReplyOption[] {
  return isDecisionRequest(request) ? [] : (request.options ?? []);
}

/** "Send this email?", "Use Web search?", or the question asked. */
export function requestQuestion(t: TFunction, request: RunRequest): string {
  if (request.type === 'approval') return request.question;
  if (request.type === 'tool_approval')
    return t('conversation.approval.useTool', { tool: request.label });
  return request.prompt || t('conversation.approval.replyNeeded');
}

/** "Round 1 of 3", "Call 1 of 2"; nothing for a reply request. */
export function requestMeta(t: TFunction, request: RunRequest): string {
  if (request.type === 'approval')
    return t('conversation.approval.roundOf', {
      round: request.round,
      max: request.max_rounds,
    });
  if (request.type === 'tool_approval')
    return t('conversation.approval.callOf', {
      index: request.index,
      count: request.count,
    });
  return '';
}

const ARG_LABELS: Record<string, string> = {
  query: 'conversation.approval.args.query',
  include_domains: 'conversation.approval.args.includeDomains',
  exclude_domains: 'conversation.approval.args.excludeDomains',
  days: 'conversation.approval.args.days',
  topic: 'conversation.approval.args.topic',
  search_depth: 'conversation.approval.args.depth',
  purpose: 'conversation.approval.args.purpose',
};

/** Long text arguments, set as prose rather than a value. */
export const PROSE_ARGS = ['query', 'purpose', 'question', 'task', 'content'];

/** Known arguments first, in the order a search reads; the reason last. */
function argRank(key: string): number {
  if (key === 'purpose') return 1000;
  const known = Object.keys(ARG_LABELS).indexOf(key);
  return known >= 0 ? known : 500;
}

function humanize(key: string): string {
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function argValue(t: TFunction, key: string, value: unknown): string {
  if (Array.isArray(value))
    return value
      .map(v => (v && typeof v === 'object' ? JSON.stringify(v) : String(v)))
      .join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value);
  if (key === 'days' && typeof value === 'number')
    return t('conversation.approval.args.daysValue', { count: value });
  const text = String(value);
  return key === 'topic' || key === 'search_depth' ? humanize(text) : text;
}

/** A tool call's arguments as the person reads them: a label and a value each, the reason last. */
export function toolArgRows(
  t: TFunction,
  args: Record<string, unknown>
): { key: string; label: string; value: string }[] {
  return Object.entries(args)
    .filter(
      ([, v]) =>
        v !== null &&
        v !== undefined &&
        v !== '' &&
        !(Array.isArray(v) && v.length === 0)
    )
    .sort(([a], [b]) => argRank(a) - argRank(b))
    .map(([key, value]) => ({
      key,
      label: ARG_LABELS[key] ? t(ARG_LABELS[key]) : humanize(key),
      value: argValue(t, key, value),
    }));
}
