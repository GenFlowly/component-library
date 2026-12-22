import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Check, X } from 'lucide-react';
import Chevron from '../../common/SidebarListPanel/Chevron';
import {
  CODING_AGENTS,
  DEFAULT_NODE_TYPE_INFOS,
} from '../GraphEditorWidget/nodeTypeInfo';
import { ActivityCodingEvent, ActivityPromptInput } from './activity.models';
import { ActivityRoundMark, ActivityView } from './activity.reduce';
import { formatDuration } from './activity.format';
import {
  ThinkingCoding,
  ThinkingRound,
  ThinkingRow,
  ThinkingRun,
  promptParts,
  withoutIds,
  responseFields,
} from './thinking';
import ToolCard from './ToolCard';
import StepFields from './StepFields';
import PanelMarkdown from './PanelMarkdown';
import { SiteIcon } from './SourceRow';
import {
  isTrainingSource,
  sourceDisplayTitle,
} from '../ConversationWidget/conversation.models';
import SourceLink, {
  useSourceKindText,
} from '../ConversationWidget/SourceLink';
import styles from './Thinking.module.scss';

/** A step's whole texts, kept with the message and fetched on demand (its author only). */
export interface StepTexts {
  system?: string;
  prompt?: string;
  response?: string;
}

export type StepTextsById = Record<string, StepTexts>;

/** Which text the reader opens: a step's prompt or its response. */
export type ReaderPart = 'prompt' | 'response';

const KIND_COLORS: Record<ThinkingRow['kind'], string> = {
  llm: 'var(--color-accent-violet)',
  memory: 'var(--color-accent-amber)',
  input: 'var(--color-accent-teal)',
  approval: 'var(--color-accent-teal)',
  coding: 'var(--color-accent-fuchsia)',
};

/** The agent maker's color for a step's node type. */
export function nodeColor(row: {
  kind: ThinkingRow['kind'];
  nodeType?: string;
}) {
  const info = row.nodeType
    ? DEFAULT_NODE_TYPE_INFOS.find(i => i.nodeType === row.nodeType)
    : undefined;
  return info?.color ?? KIND_COLORS[row.kind];
}

/** A coding CLI's name, as the editor shows it. */
export function codingAgentName(agent?: string): string | undefined {
  if (!agent) return undefined;
  return CODING_AGENTS.find(a => a.value === agent)?.label ?? agent;
}

export function rowTitle(t: TFunction, row: ThinkingRow): string {
  const agent = codingAgentName(row.coding?.agent);
  if (row.kind === 'coding' && agent) {
    return row.coding?.workspace
      ? t('conversation.activity.coding.title', {
          agent,
          workspace: row.coding.workspace,
        })
      : agent;
  }
  const parts = [row.name];
  if (row.approval && row.approval.round > 1)
    parts.push(
      t('conversation.activity.steps.round', { round: row.approval.round })
    );
  if (row.itemLabel) parts.push(row.itemLabel);
  if (row.pass)
    parts.push(
      row.pass.of != null
        ? t('conversation.activity.steps.pass', {
            n: row.pass.n,
            of: row.pass.of,
          })
        : t('conversation.activity.steps.passNoMax', { n: row.pass.n })
    );
  return parts.join(' · ');
}

/** The final round: what the step ended with. */
export function lastRound(row: ThinkingRow): ThinkingRound {
  return row.rounds[row.rounds.length - 1];
}

/** The step's response text: the whole of it when fetched, else what the log holds. */
export function responseText(row: ThinkingRow, texts?: StepTextsById) {
  const last = lastRound(row);
  return (
    texts?.[last.stepId]?.response ??
    last.response?.text ??
    (last.status === 'running' ? last.liveText?.text : undefined) ??
    (last.status !== 'done' ? last.liveText?.text : undefined)
  );
}

/** The step's prompt text: the whole of it when fetched, else what the log holds. */
export function promptText(row: ThinkingRow, texts?: StepTextsById) {
  const first = row.rounds[0];
  return texts?.[first.stepId]?.prompt ?? first.prompt?.text;
}

function toolNames(row: ThinkingRow): string[] {
  const names: string[] = [];
  for (const round of row.rounds) {
    for (const call of round.calls)
      if (!names.includes(call.view.name)) names.push(call.view.name);
    for (const r of round.requests)
      if (!round.calls.length && !names.includes(r.name)) names.push(r.name);
  }
  return names;
}

/** One line under the step's title, in the Steps view's words. */
export function rowSummary(
  t: TFunction,
  row: ThinkingRow,
  texts?: StepTextsById
): string {
  const last = lastRound(row);
  const parts: string[] = [];
  if (row.kind === 'memory') {
    const counts = row.memory?.counts ?? { core: 0, recalled: 0 };
    parts.push(
      t('conversation.activity.steps.memoryKnows', { count: counts.core })
    );
    parts.push(
      counts.recalled
        ? t('conversation.activity.steps.memoryRecalled', {
            count: counts.recalled,
          })
        : t('conversation.activity.steps.memoryNone')
    );
    return parts.join(' · ');
  }
  if (row.kind === 'input') {
    return row.status === 'running'
      ? t('conversation.activity.steps.waiting')
      : t('conversation.activity.steps.asked');
  }
  if (row.kind === 'approval') {
    if (row.approval)
      return t(
        `conversation.activity.approval.outcome.${row.approval.outcome}`
      );
    return row.status === 'stopped'
      ? t('conversation.activity.steps.youStopped')
      : t('conversation.activity.approval.waiting');
  }
  if (row.kind === 'coding' && row.coding) return codingSummary(t, row.coding);
  if (row.status === 'running' && last.status !== 'running') {
    const running = last.calls.filter(c => c.view.status === 'running');
    if (row.rounds.length > 1 && last.round != null)
      parts.push(
        t('conversation.activity.steps.roundOf', {
          round: last.round,
          max: last.maxRounds ?? '?',
        })
      );
    parts.push(
      t('conversation.activity.steps.runningTools', {
        tools: Array.from(
          new Set((running.length ? running : last.calls).map(c => c.view.name))
        ).join(', '),
      })
    );
    return parts.join(' · ');
  }
  if (last.status === 'running') {
    if (row.rounds.length > 1 && last.round != null)
      parts.push(
        t('conversation.activity.steps.roundOf', {
          round: last.round,
          max: last.maxRounds ?? '?',
        })
      );
    parts.push(
      last.writing || last.liveText
        ? t('conversation.activity.steps.writing')
        : t('conversation.activity.steps.thinking')
    );
    return parts.join(' · ');
  }
  if (last.status === 'failed') return t('conversation.activity.steps.failed');
  if (last.status === 'stopped')
    return last.writing || last.liveText
      ? t('conversation.activity.steps.stoppedWriting')
      : t('conversation.activity.steps.stopped');
  const tools = toolNames(row);
  if (row.rounds.length > 1 || tools.length) {
    const used = last.round ?? row.rounds.length;
    parts.push(
      last.maxRounds != null
        ? t('conversation.activity.steps.roundsOf', {
            count: used,
            max: last.maxRounds,
          })
        : t('conversation.activity.steps.rounds', { count: used })
    );
    if (tools.length) parts.push(tools.join(', '));
  }
  const value = responseFields(responseText(row, texts), row.fields, true);
  const choice = row.fields?.find(
    f =>
      f.type === 'choice' &&
      value &&
      f.key in value &&
      (!f.choices?.length || f.choices.includes(String(value[f.key])))
  );
  const list = row.fields?.find(
    f => f.type === 'list' && value && Array.isArray(value[f.key])
  );
  if (choice && value) {
    parts.push(`${choice.key} = ${String(value[choice.key])}`);
  } else if (list && value && !parts.length) {
    parts.push(
      `${(value[list.key] as unknown[]).length} ${(list.label || list.key).toLowerCase()}`
    );
  } else if (!parts.length) {
    const said = responseText(row, texts)?.trim();
    parts.push(
      said && !value && said.length <= 60 && !said.includes('\n')
        ? said
        : row.saves && row.saves !== 'generated_response'
          ? t('conversation.activity.steps.savedAs', { key: row.saves })
          : last.outcome === 'answer' || last.outcome === 'structured'
            ? t('conversation.activity.steps.wroteResponse')
            : last.outcome === 'empty'
              ? t('conversation.activity.steps.noResponse')
              : t('conversation.activity.steps.wroteOutput')
    );
  }
  let line = parts.join(' · ');
  if (row.route?.to) line += ` → ${row.route.to}`;
  return line;
}

/** The last part of a path: enough to name a file in a summary line. */
function fileName(path?: string): string {
  return (path ?? '').split('/').filter(Boolean).pop() ?? '';
}

/** A coding step's line: what it's doing now, or how it ended. */
export function codingSummary(t: TFunction, coding: ThinkingCoding): string {
  switch (coding.ending) {
    case 'running': {
      if (coding.asking)
        return t('conversation.activity.coding.asking', {
          question: coding.asking,
        });
      if (coding.phase === 'queued')
        return t('conversation.activity.coding.waitingForMac');
      if (coding.phase === 'claimed')
        return t('conversation.activity.coding.waitingForApproval');
      const last = [...coding.events]
        .reverse()
        .find(
          e => e.type !== 'usage' && e.type !== 'final' && e.type !== 'phase'
        );
      if (last?.type === 'command' && last.status === 'started')
        return t('conversation.activity.coding.running', {
          command: last.command,
        });
      if (last?.type === 'file_edit')
        return t('conversation.activity.coding.editing', {
          file: fileName(last.path),
        });
      if (last?.type === 'file_read')
        return t('conversation.activity.coding.reading', {
          file: fileName(last.path),
        });
      return t('conversation.activity.coding.working');
    }
    case 'stopped':
      return t('conversation.activity.steps.stopped');
    case 'disconnected':
      return t('conversation.activity.coding.disconnected');
    case 'time_limit':
      return t('conversation.activity.coding.timeLimit');
    case 'failed':
      return codingError(t, coding);
    default: {
      const files = coding.filesChangedCount ?? coding.filesChanged.length;
      if (!files) return t('conversation.activity.coding.changedNothing');
      const added = coding.filesChanged.reduce((n, f) => n + f.added, 0);
      const removed = coding.filesChanged.reduce((n, f) => n + f.removed, 0);
      return t('conversation.activity.coding.changed', {
        count: files,
        added,
        removed,
      });
    }
  }
}

/** A failed coding step's message, in the app's words when it has them. */
function codingError(t: TFunction, coding: ThinkingCoding): string {
  const fallback = coding.error ?? t('conversation.activity.steps.failed');
  return coding.errorCode
    ? t(`serverMessages.${coding.errorCode}`, {
        ...coding.errorParams,
        defaultValue: fallback,
      })
    : fallback;
}

/**
 * Who a CLI's usage is billed to: the person's own sign-in or API key, never
 * us. OpenCode runs only its free models, so no one is billed.
 */
function billedTo(t: TFunction, agent?: string): string {
  if (agent === 'claude-code')
    return t('conversation.activity.coding.billedClaude');
  if (agent === 'codex') return t('conversation.activity.coding.billedCodex');
  if (agent === 'opencode')
    return t('conversation.activity.coding.billedOpenCode');
  return t('conversation.activity.coding.billedOwn');
}

/** An MCP call's tool name reads mcp__<server>__<tool>. */
function mcpParts(tool?: string): { server: string; tool: string } | null {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool ?? '');
  return match ? { server: match[1], tool: match[2] } : null;
}

/** One thing a coding agent did, as a line of the step's detail. */
function CodingEventLine({ event }: { event: ActivityCodingEvent }) {
  const { t } = useTranslation();
  switch (event.type) {
    case 'message':
      return event.text?.trim() ? (
        <li className={styles.codingMessage} data-testid="coding-message">
          <PanelMarkdown text={event.text} />
        </li>
      ) : null;
    case 'command': {
      // A finished command may carry only its exit code.
      const failed =
        event.status === 'refused' ||
        (event.status !== 'started' && (event.exitCode ?? 0) !== 0);
      const chip =
        event.status === 'started'
          ? t('conversation.activity.coding.commandRunning')
          : event.status === 'refused'
            ? t('conversation.activity.coding.notAllowed')
            : t('conversation.activity.coding.exit', {
                code: event.exitCode ?? 0,
              });
      return (
        <li
          className={styles.codingLine}
          data-testid="coding-command"
          data-failed={failed || undefined}
        >
          <div className={styles.codingHead}>
            <span className={styles.codingCommand}>$ {event.command}</span>{' '}
            <span
              className={`${styles.codingChip} ${failed ? styles.codingChipFailed : ''}`}
            >
              {chip}
            </span>
          </div>
          {event.status !== 'started' && event.text?.trim() && (
            <pre className={styles.codingOutput}>{event.text.trim()}</pre>
          )}
        </li>
      );
    }
    case 'file_read':
    case 'file_edit':
      return (
        <li
          className={styles.codingLine}
          data-testid={
            event.type === 'file_edit' ? 'coding-edit' : 'coding-read'
          }
        >
          <div className={styles.codingHead}>
            <span className={styles.codingVerb}>
              {event.type === 'file_edit'
                ? t('conversation.activity.coding.edited')
                : t('conversation.activity.coding.read')}
            </span>{' '}
            <span className={styles.codingPath}>{event.path}</span>
          </div>
        </li>
      );
    case 'tool': {
      const mcp = mcpParts(event.tool);
      const failed = event.status === 'failed' || event.status === 'refused';
      return (
        <li
          className={styles.codingLine}
          data-testid={mcp ? 'coding-mcp' : 'coding-tool'}
          data-failed={failed || undefined}
        >
          <div className={styles.codingHead}>
            <span className={styles.codingVerb}>
              {mcp
                ? t('conversation.activity.coding.mcp', {
                    server: mcp.server,
                    tool: mcp.tool,
                  })
                : event.tool}
            </span>
            {failed && ' '}
            {failed && (
              <span
                className={`${styles.codingChip} ${styles.codingChipFailed}`}
              >
                {event.status === 'refused'
                  ? t('conversation.activity.coding.notAllowed')
                  : t('conversation.activity.steps.failed')}
              </span>
            )}
          </div>
          {event.text?.trim() && (
            <pre className={styles.codingOutput}>{event.text.trim()}</pre>
          )}
        </li>
      );
    }
    case 'question':
      return event.text ? (
        <li className={styles.codingLine} data-testid="coding-question">
          <div className={styles.codingHead}>
            <span className={styles.codingVerb}>
              {t('conversation.activity.coding.asked', {
                question: event.text,
              })}
            </span>
          </div>
          {event.status === 'answered' && event.answer?.trim() && (
            <div className={styles.codingHead}>
              <span className={styles.codingPath}>
                {t('conversation.activity.coding.answered', {
                  answer: event.answer,
                })}
              </span>
            </div>
          )}
        </li>
      ) : null;
    case 'error':
      return event.text ? (
        <li className={styles.error} data-testid="coding-error-event">
          {event.text}
        </li>
      ) : null;
    default:
      return null;
  }
}

/** A coding step opened: what the agent did, its answer, the files it changed and its usage. */
function CodingDetail({ coding }: { coding: ThinkingCoding }) {
  const { t } = useTranslation();
  // The CLI says its answer as a last message, then reports it: it shows once, as the answer.
  const answer = coding.answer?.trim();
  const did = coding.events.filter(
    e =>
      e.type !== 'usage' &&
      e.type !== 'final' &&
      !(e.type === 'message' && answer && e.text?.trim() === answer)
  );
  // A command's start is shown until its finish arrives.
  const finished = new Set(
    did
      .filter(e => e.type === 'command' && e.status !== 'started')
      .map(e => e.command)
  );
  const lines = did.filter(
    (e, i) =>
      !(
        e.type === 'command' &&
        e.status === 'started' &&
        finished.has(e.command) &&
        did
          .slice(i + 1)
          .some(
            later =>
              later.type === 'command' &&
              later.status !== 'started' &&
              later.command === e.command
          )
      )
  );
  const usage = coding.usage;
  const tokensIn =
    (usage?.inputTokens ?? 0) +
    (usage?.cacheReadTokens ?? 0) +
    (usage?.cacheWriteTokens ?? 0);
  return (
    <div className={styles.detail} data-testid="coding-detail">
      {lines.length > 0 && (
        <div className={styles.section}>
          <div className={styles.label}>
            {t('conversation.activity.coding.did')}
          </div>
          <ul className={styles.codingList}>
            {lines.map(event => (
              <CodingEventLine key={event.seq} event={event} />
            ))}
          </ul>
        </div>
      )}
      {coding.ending !== 'finished' && coding.ending !== 'running' && (
        <div
          className={coding.ending === 'stopped' ? styles.muted : styles.error}
          data-testid="coding-ending"
        >
          {coding.ending === 'stopped'
            ? t('conversation.activity.coding.stoppedNote')
            : codingError(t, coding)}
        </div>
      )}
      {coding.answer?.trim() && (
        <div className={styles.section} data-testid="coding-answer">
          <div className={styles.label}>
            {t('conversation.activity.coding.answer')}
          </div>
          <PanelMarkdown text={coding.answer} />
        </div>
      )}
      {coding.filesChanged.length > 0 && (
        <div className={styles.section} data-testid="coding-files">
          <div className={styles.label}>
            {t('conversation.activity.coding.files')}
          </div>
          <ul className={styles.codingList}>
            {coding.filesChanged.map(file => (
              <li key={file.path} className={styles.codingHead}>
                <span className={styles.codingPath}>{file.path}</span>{' '}
                <span className={styles.codingAdded}>+{file.added}</span>{' '}
                <span className={styles.codingRemoved}>−{file.removed}</span>
              </li>
            ))}
          </ul>
          {coding.filesChangedCount != null &&
            coding.filesChangedCount > coding.filesChanged.length && (
              <span className={styles.muted}>
                {t('conversation.activity.coding.moreFiles', {
                  count: coding.filesChangedCount - coding.filesChanged.length,
                })}
              </span>
            )}
        </div>
      )}
      {usage && (
        <div className={styles.section} data-testid="coding-usage">
          <div className={styles.label}>
            {t('conversation.activity.coding.usage')}
          </div>
          <span className={styles.meta}>
            {t('conversation.activity.coding.tokens', {
              input: tokensIn.toLocaleString(),
              output: (usage.outputTokens ?? 0).toLocaleString(),
            })}
            {usage.costUsd != null &&
              ` · $${usage.costUsd < 0.01 ? usage.costUsd.toFixed(4) : usage.costUsd.toFixed(2)}`}
          </span>
          <span className={styles.muted}>{billedTo(t, coding.agent)}</span>
        </div>
      )}
    </div>
  );
}

function inputChip(t: TFunction, input: ActivityPromptInput): string {
  switch (input.from) {
    case 'question':
      return t('conversation.activity.steps.chipQuestion');
    case 'item':
      return t('conversation.activity.steps.chipItem');
    case 'memory':
      return t('conversation.activity.steps.chipMemory');
    case 'history':
      return t('conversation.activity.steps.chipHistory');
    default:
      return t('conversation.activity.steps.chipFrom', {
        name: input.name ?? input.node ?? input.key,
      });
  }
}

function StatusDot({ row }: { row: { status: ThinkingRow['status'] } }) {
  if (row.status === 'running')
    return (
      <span className={styles.dot} aria-hidden="true">
        <span className={styles.pulse} />
      </span>
    );
  if (row.status === 'failed')
    return (
      <span className={`${styles.dot} ${styles.dotFailed}`} aria-hidden="true">
        <X size={11} strokeWidth={3} />
      </span>
    );
  if (row.status === 'stopped')
    return (
      <span
        className={`${styles.dot} ${styles.dotStopped}`}
        aria-hidden="true"
      />
    );
  return (
    <span className={styles.dot} aria-hidden="true">
      <Check size={11} strokeWidth={3} />
    </span>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard?.writeText(text);
  } catch {
    /* clipboard refused: nothing to show */
  }
}

function PromptSection({
  row,
  texts,
  onReader,
}: {
  row: ThinkingRow;
  texts?: StepTextsById;
  onReader: () => void;
}) {
  const { t } = useTranslation();
  const [system, setSystem] = useState(false);
  const first = row.rounds[0];
  const text = promptText(row, texts);
  const prompt = first.prompt;
  if (!text && !prompt) return null;
  const chips = [...(prompt?.inputs ?? [])];
  const whole = texts?.[first.stepId];
  const parts = text ? promptParts(text, prompt?.inputs) : [];
  const prose = parts
    .flatMap(p => (p.kind === 'text' ? [p.text] : []))
    .join('\n')
    .split('\n')
    .map(withoutIds)
    .filter(Boolean)
    .join('\n');
  const data = Array.from(
    new Set(parts.flatMap(p => (p.kind === 'data' ? [p.name] : [])))
  );
  const cut =
    (prompt?.chars != null && text != null && prompt.chars > text.length) ||
    parts.some(p => p.kind === 'data') ||
    (text?.split('\n').length ?? 0) > 3 ||
    (text?.length ?? 0) > 220;
  return (
    <div className={styles.section} data-testid="step-prompt">
      <div className={styles.label}>
        {t('conversation.activity.evidence.prompt')}
        {chips.map(input => (
          <span
            key={`${input.from}:${input.node ?? input.key}`}
            className={styles.chip}
          >
            {inputChip(t, input)}
          </span>
        ))}
        {(prompt?.history ?? 0) > 0 && (
          <span className={styles.chip}>
            {t('conversation.activity.steps.chipHistory')}
          </span>
        )}
      </div>
      {prose && (
        <p className={`${styles.prose} ${styles.proseClamp}`}>{prose}</p>
      )}
      {(data.length > 0 || cut) && (
        <p className={styles.promptMore}>
          {data.length > 0 &&
            t('conversation.activity.steps.plus', {
              what: data
                .map(name =>
                  name
                    ? t('conversation.activity.steps.dataFrom', { name })
                    : t('conversation.activity.steps.data')
                )
                .join(', '),
            })}
          {cut && (
            <button type="button" className={styles.link} onClick={onReader}>
              {t('conversation.activity.steps.showAll')}
            </button>
          )}
        </p>
      )}
      {whole?.system && (
        <>
          <button
            type="button"
            className={styles.fold}
            aria-expanded={system}
            onClick={() => setSystem(s => !s)}
          >
            <Chevron expanded={system} />
            {t('conversation.activity.steps.instructions')}
          </button>
          {system && (
            <p className={`${styles.prose} ${styles.proseLong}`}>
              {whole.system}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function ResponseSection({
  row,
  texts,
  answering,
  onReader,
}: {
  row: ThinkingRow;
  texts?: StepTextsById;
  answering: boolean;
  onReader: () => void;
}) {
  const { t } = useTranslation();
  const last = lastRound(row);
  const text = responseText(row, texts);
  const running = last.status === 'running';
  const whole = texts?.[last.stepId]?.response != null;
  const value = running
    ? responseFields(last.liveText?.text, row.fields, true)
    : responseFields(text, row.fields, !whole || last.status !== 'done');
  // The log keeps an excerpt: a value parsed from it is only the start.
  const cut =
    !running &&
    !whole &&
    !!text &&
    !!value &&
    ((last.response?.chars ?? 0) > text.length ||
      responseFields(text, row.fields) === null);
  const answered =
    last.outcome === 'answer' ||
    last.outcome === 'structured' ||
    (last.status === 'stopped' && last.writing && !row.fields?.length);
  const chips: { key: string; label: string; to?: boolean }[] = [];
  for (const reader of row.readers)
    chips.push({
      key: `to:${reader.node}`,
      label: t('conversation.activity.steps.chipTo', { name: reader.name }),
      to: true,
    });
  if (answered && !row.readers.length)
    chips.push({
      key: 'answer',
      label: t('conversation.activity.steps.chipTheResponse'),
      to: true,
    });
  if (row.saves && row.saves !== 'generated_response')
    chips.push({
      key: 'saves',
      label: t('conversation.activity.steps.chipSaved', { key: row.saves }),
      to: true,
    });

  let content: React.ReactNode = null;
  if (last.error) {
    content = <div className={styles.error}>{last.error}</div>;
  } else if (running && !value) {
    content = (
      <p className={styles.prose}>
        {last.liveText?.text}
        <span className={styles.cursor} aria-hidden="true" />
      </p>
    );
  } else if (value) {
    content = (
      <>
        <StepFields
          value={value}
          fields={row.fields ?? []}
          limit={3}
          onMore={onReader}
          moreLabel={hidden =>
            t('conversation.activity.steps.showMore', { count: hidden })
          }
        />
        {cut && (
          <button type="button" className={styles.link} onClick={onReader}>
            {t('conversation.activity.steps.showAll')}
          </button>
        )}
      </>
    );
  } else if (text) {
    content = (
      <>
        <div className={styles.proseLong}>
          <PanelMarkdown text={text} />
        </div>
        {(text.length > 900 || (last.response?.chars ?? 0) > text.length) && (
          <button type="button" className={styles.link} onClick={onReader}>
            {t('conversation.activity.steps.showAll')}
          </button>
        )}
      </>
    );
  } else if (answered) {
    content = (
      <p className={styles.muted}>
        {answering
          ? t('conversation.activity.steps.writingBelow')
          : t('conversation.activity.steps.responseBelow')}
      </p>
    );
  } else if (last.outcome === 'empty') {
    content = (
      <p className={styles.muted}>
        {t('conversation.activity.steps.noResponse')}
      </p>
    );
  }
  if (!content) return null;
  return (
    <div className={styles.section} data-testid="step-response">
      <div className={styles.label}>
        {t('conversation.activity.evidence.response')}
        {last.status === 'stopped' && (
          <span
            className={styles.muted}
            style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}
          >
            {t('conversation.activity.steps.youStopped')}
          </span>
        )}
        {running && (
          <span
            className={styles.muted}
            style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}
          >
            {t('conversation.activity.steps.writing')}
          </span>
        )}
        {chips.map(chip => (
          <span
            key={chip.key}
            className={`${styles.chip} ${chip.to ? styles.chipTo : ''}`}
          >
            {chip.label}
          </span>
        ))}
        {text && !running && (
          <button
            type="button"
            className={styles.labelAction}
            onClick={() => copy(text)}
          >
            {t('conversation.activity.steps.copy')}
          </button>
        )}
      </div>
      {content}
    </div>
  );
}

const ROUND_TAGS = ['betterQuery', 'wrapUp', 'lastRound'] as const;

function RoundBlock({
  row,
  round,
  index,
  marks,
  onShowEvidence,
  evidenceCount,
}: {
  row: ThinkingRow;
  round: ThinkingRound;
  index: number;
  /** The turn's tool loop, round by round, when one step ran every model call. */
  marks?: Map<number, ActivityRoundMark>;
  onShowEvidence?: (stepId: string) => void;
  evidenceCount: (stepId: string) => number;
}) {
  const { t } = useTranslation();
  const n = round.round ?? index + 1;
  const mark = marks?.get(n);
  const what =
    round.status === 'running'
      ? round.writing
        ? t('conversation.activity.steps.writing')
        : t('conversation.activity.steps.thinking')
      : round.outcome === 'tool_calls'
        ? t('conversation.activity.steps.roundAsked', {
            tools: Array.from(new Set(round.requests.map(r => r.name))).join(
              ', '
            ),
          })
        : round.outcome === 'answer'
          ? t('conversation.activity.steps.wroteResponse')
          : t('conversation.activity.steps.wroteOutput');
  const searches = round.calls.filter(c => c.view.name === 'web_search');
  return (
    <>
      <div className={styles.round} data-testid="activity-round" data-round={n}>
        <span className={styles.roundLabel}>
          {(round.maxRounds ?? row.rounds.find(r => r.maxRounds)?.maxRounds) !=
          null
            ? t('conversation.activity.round.label', {
                round: n,
                max:
                  round.maxRounds ??
                  row.rounds.find(r => r.maxRounds)?.maxRounds,
              })
            : t('conversation.activity.round.labelNoMax', { round: n })}
        </span>
        <span className={styles.roundWhat}>{what}</span>
        {ROUND_TAGS.filter(tag => mark?.tags.includes(tag)).map(tag => (
          <span
            key={tag}
            className={styles.chip}
            data-testid={`activity-round-tag-${tag}`}
          >
            {t(`conversation.activity.round.${tag}`)}
          </span>
        ))}
        <span className={styles.rule} />
        <span className={styles.time}>{formatDuration(round.durationMs)}</span>
      </div>
      {index > 0 && !round.prompt && (
        <p className={styles.muted}>
          {t('conversation.activity.steps.samePrompt', { round: n - 1 })}
        </p>
      )}
      {round.reasoning && <p className={styles.quote}>“{round.reasoning}”</p>}
      {round.calls.map((call, i) => (
        <ToolCard
          key={call.view.key}
          call={call}
          onShowEvidence={
            onShowEvidence && call.view.sources.length
              ? () => onShowEvidence(call.stepId)
              : undefined
          }
          evidenceCount={
            i === round.calls.length - 1 ? evidenceCount(call.stepId) : 0
          }
        />
      ))}
      {round.budget && searches.length > 0 && (
        <p className={styles.muted}>
          {t('conversation.activity.beat.budget', round.budget)}
        </p>
      )}
      {round.interrupted && !round.calls.length && (
        <>
          {round.requests
            .filter(
              r => r.name === 'ask_user' && typeof r.args?.question === 'string'
            )
            .map(r => (
              <p key={r.id} className={styles.prose}>
                {String(r.args?.question)}
              </p>
            ))}
          <p className={styles.muted}>
            {t('conversation.activity.steps.waiting')}
          </p>
        </>
      )}
      {round.error && index < row.rounds.length - 1 && (
        <div className={styles.error}>{round.error}</div>
      )}
    </>
  );
}

function MemoryDetail({ row }: { row: ThinkingRow }) {
  const { t } = useTranslation();
  const texts = row.memory?.texts;
  if (!texts) {
    return (
      <p className={styles.muted} data-testid="activity-memory-redacted">
        {t('conversation.activity.beat.memoryRedacted')}
      </p>
    );
  }
  const groups = [
    {
      label: t('conversation.activity.evidence.recalledLabel'),
      items: texts.recalled,
    },
    { label: t('conversation.activity.evidence.coreLabel'), items: texts.core },
  ].filter(g => g.items.length);
  if (!groups.length)
    return (
      <p className={styles.muted}>
        {t('conversation.activity.beat.memoryNone')}
      </p>
    );
  return (
    <div
      className={styles.detail}
      style={{ paddingTop: 0 }}
      data-testid="activity-memory-texts"
    >
      {groups.map(group => (
        <div key={group.label} className={styles.section}>
          <div className={styles.label}>{group.label}</div>
          <ul className={styles.items} style={{ listStyle: 'disc' }}>
            {group.items.map((item, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <li key={i}>{item}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** What an Approval step asked, whose response it showed, and the person's answer. */
function ApprovalDetail({ row }: { row: ThinkingRow }) {
  const { t } = useTranslation();
  const approval = row.approval;
  if (!approval)
    return (
      <p className={styles.muted} data-testid="activity-approval-waiting">
        {t('conversation.activity.approval.waitingDetail')}
      </p>
    );
  const showed =
    approval.round > 1
      ? t('conversation.activity.approval.showedRound', {
          name: approval.shown,
          round: approval.round,
        })
      : t('conversation.activity.approval.showed', { name: approval.shown });
  return (
    <div
      className={styles.detail}
      style={{ paddingTop: 0 }}
      data-testid="activity-approval-detail"
    >
      <div className={styles.section}>
        <div className={styles.label}>
          {t('conversation.activity.approval.asked')}
        </div>
        <p className={styles.prose}>{approval.question}</p>
        {approval.shown && <p className={styles.muted}>{showed}</p>}
      </div>
      <div className={styles.section}>
        <div className={styles.label}>
          {t('conversation.activity.approval.yourAnswer')}
        </div>
        <p className={styles.prose}>
          {t(`conversation.activity.approval.answer.${approval.outcome}`)}
        </p>
        {approval.note && (
          <p className={styles.prose} data-testid="activity-approval-note">
            “{approval.note}”
          </p>
        )}
        {approval.outcome === 'changes' && approval.sentBack && (
          <p className={styles.muted}>
            {t('conversation.activity.approval.sentBack', {
              name: approval.sentBack,
            })}
          </p>
        )}
        {approval.outcome === 'approved' && (
          <p className={styles.muted}>
            {t('conversation.activity.approval.passedOn')}
          </p>
        )}
      </div>
    </div>
  );
}

function StepRow({
  row,
  isLast,
  texts,
  answering,
  open,
  onToggle,
  onReader,
  onShowEvidence,
  evidenceCount,
  elementId,
  focused,
  marks,
}: {
  marks?: Map<number, ActivityRoundMark>;
  row: ThinkingRow;
  isLast: boolean;
  texts?: StepTextsById;
  answering: boolean;
  open: boolean;
  onToggle: () => void;
  onReader: (part: ReaderPart) => void;
  onShowEvidence?: (stepId: string) => void;
  evidenceCount: (stepId: string) => number;
  elementId: string;
  focused: boolean;
}) {
  const { t } = useTranslation();
  const last = lastRound(row);
  const looped =
    row.rounds.length > 1 ||
    row.rounds.some(r => r.calls.length || r.outcome === 'tool_calls');
  const time = formatDuration(row.durationMs);
  return (
    <li
      className={`${styles.step} ${open ? styles.stepOpen : ''}`}
      style={{ '--node-color': nodeColor(row) } as React.CSSProperties}
      id={elementId}
      data-testid="thinking-step"
      data-kind={row.kind}
      data-status={row.status}
      data-focused={focused || undefined}
    >
      <div className={styles.rail}>
        <StatusDot row={row} />
        {!isLast && <div className={styles.line} />}
      </div>
      <div className={styles.body}>
        <button
          type="button"
          className={styles.head}
          onClick={onToggle}
          aria-expanded={open}
          data-testid="thinking-step-toggle"
        >
          <span className={styles.title}>
            {rowTitle(t, row)}{' '}
            <span className={styles.summary}>
              · {rowSummary(t, row, texts)}
            </span>
          </span>
          {row.status === 'failed' && (
            <span className={`${styles.statusWord} ${styles.statusFailed}`}>
              {t('conversation.activity.status.failed')}
            </span>
          )}
          {time && (
            <span
              className={`${styles.time} ${row.status === 'running' ? styles.timeLive : ''}`}
            >
              {time}
            </span>
          )}
          <span className={styles.chevron}>
            <Chevron expanded={open} />
          </span>
        </button>
        {open && (
          <div className={styles.detail} data-testid="thinking-step-detail">
            {row.kind === 'memory' ? (
              <MemoryDetail row={row} />
            ) : row.kind === 'approval' ? (
              <ApprovalDetail row={row} />
            ) : row.kind === 'coding' && row.coding ? (
              <CodingDetail coding={row.coding} />
            ) : (
              <>
                <PromptSection
                  row={row}
                  texts={texts}
                  onReader={() => onReader('prompt')}
                />
                {looped &&
                  row.rounds.map((round, i) => (
                    <RoundBlock
                      key={round.stepId}
                      row={row}
                      round={round}
                      index={i}
                      marks={marks}
                      onShowEvidence={onShowEvidence}
                      evidenceCount={evidenceCount}
                    />
                  ))}
                {last.outcome !== 'tool_calls' || last.status !== 'done' ? (
                  <ResponseSection
                    row={row}
                    texts={texts}
                    answering={answering}
                    onReader={() => onReader('response')}
                  />
                ) : null}
              </>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function AnsweredRow({
  view,
  attachments,
  open,
  onToggle,
}: {
  view: ActivityView;
  /** Files the run made and attached to the reply. */
  attachments: number;
  open: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const kindText = useSourceKindText();
  const answer = view.beats.find(b => b.type === 'answer') as
    Extract<ActivityView['beats'][number], { type: 'answer' }> | undefined;
  const cited = answer?.citedSources ?? [];
  const summary =
    view.sources.found > 0
      ? t('conversation.activity.steps.cites', {
          cited: view.sources.cited ?? cited.length,
          count: view.sources.found,
        })
      : cited.length
        ? t('conversation.activity.steps.citesTraining', {
            count: cited.length,
          })
        : attachments
          ? ''
          : t('conversation.activity.steps.noSources');
  const parts = [
    summary,
    attachments
      ? t('conversation.activity.steps.attachments', { count: attachments })
      : '',
  ].filter(Boolean);
  return (
    <li
      className={`${styles.step} ${open ? styles.stepOpen : ''}`}
      style={{ '--node-color': 'var(--color-success)' } as React.CSSProperties}
      data-testid="thinking-answered"
    >
      <div className={styles.rail}>
        <StatusDot row={{ status: 'done' }} />
      </div>
      <div className={styles.body}>
        <button
          type="button"
          className={styles.head}
          onClick={onToggle}
          aria-expanded={open}
        >
          <span className={styles.title}>
            {t('conversation.activity.steps.answered')}{' '}
            <span className={styles.summary}>· {parts.join(' · ')}</span>
          </span>
          <span className={styles.chevron}>
            <Chevron expanded={open} />
          </span>
        </button>
        {open && (
          <div className={styles.detail}>
            {cited.length > 0 ? (
              <div
                className={styles.sources}
                data-testid="thinking-answered-sources"
              >
                {cited.map(source => {
                  const kind = kindText(source);
                  return isTrainingSource(source) ? (
                    <span
                      key={source.index}
                      className={styles.sourceChip}
                      title={source.title}
                    >
                      [{source.index}] {sourceDisplayTitle(source, kind?.label)}
                    </span>
                  ) : (
                    // A page shows its site; a source without one (a note,
                    // a past conversation) its title, or what it is.
                    <SourceLink
                      key={source.index}
                      source={source}
                      className={styles.sourceChip}
                      title={source.title}
                    >
                      <SiteIcon
                        url={source.url}
                        favicon={source.favicon}
                        origin={source.origin}
                        sourceRef={source.ref}
                      />
                      [{source.index}]{' '}
                      {kind
                        ? sourceDisplayTitle(source, kind.label)
                        : source.domain}
                    </SourceLink>
                  );
                })}
              </div>
            ) : (
              <p className={styles.muted}>
                {t('conversation.activity.steps.noSources')}
              </p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

export interface ThinkingStoryProps {
  run: ThinkingRun;
  view: ActivityView;
  /** The steps' whole texts, once fetched. */
  texts?: StepTextsById;
  /** Asks for the whole texts (a row opened). */
  onNeedTexts?: () => void;
  onOpenReader?: (rowIndex: number, part: ReaderPart) => void;
  onShowEvidence?: (stepId: string) => void;
  idPrefix?: string;
  focusedStepId?: string | null;
}

/**
 * The run as its steps: one row per step the agent ran, each opening to what
 * it was asked and what it answered, with its tool calls round by round. A
 * running step opens by itself; the steps still to come show dimmed.
 */
export default function ThinkingStory({
  run,
  view,
  texts,
  onNeedTexts,
  onOpenReader,
  onShowEvidence,
  idPrefix = 'thinking',
  focusedStepId,
}: ThinkingStoryProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  const wasRunning = useRef(new Set<string>());
  const { rows } = run;
  const answering = view.answering;
  const done = view.status !== 'live';

  useEffect(() => {
    for (const row of rows) {
      if (row.status === 'running') wasRunning.current.add(row.id);
    }
  }, [rows]);

  const isOpen = (row: ThinkingRow) =>
    opened[row.id] ??
    (row.status === 'running' ||
      (focusedStepId != null &&
        row.rounds.some(r => r.stepId === focusedStepId)));

  const evidenceCount = (stepId: string) =>
    view.evidence.find(g => g.stepId === stepId)?.found ?? 0;

  const pending = run.pending ?? [];
  const attachments = run.rows
    .flatMap(r => r.rounds.flatMap(round => round.calls))
    .filter(c => c.lane === 'documents' && c.view.status === 'done')
    .reduce((n, c) => n + Math.max(1, c.raw?.artifacts?.length ?? 0), 0);
  const roundMarks = view.rounds
    ? new Map(view.rounds.marks.map(m => [m.round, m]))
    : undefined;
  const showAnswered = done || answering;

  return (
    <ol className={styles.steps} data-testid="activity-story">
      {rows.map((row, i) => (
        <StepRow
          key={row.id}
          row={row}
          isLast={i === rows.length - 1 && !pending.length && !showAnswered}
          texts={texts}
          answering={answering}
          open={isOpen(row)}
          onToggle={() => {
            const next = !isOpen(row);
            setOpened(o => ({ ...o, [row.id]: next }));
            if (next) onNeedTexts?.();
          }}
          onReader={part => {
            onNeedTexts?.();
            onOpenReader?.(i, part);
          }}
          onShowEvidence={onShowEvidence}
          evidenceCount={evidenceCount}
          elementId={`${idPrefix}-step-${row.id}`}
          marks={roundMarks}
          focused={
            focusedStepId != null &&
            row.rounds.some(r => r.stepId === focusedStepId)
          }
        />
      ))}
      {!done &&
        pending.map((step, i) => (
          <li
            key={`pending-${step.node}`}
            className={styles.step}
            style={
              {
                '--node-color': nodeColor({
                  kind: step.kind as ThinkingRow['kind'],
                }),
              } as React.CSSProperties
            }
            data-testid="thinking-pending"
          >
            <div className={styles.rail}>
              <span
                className={`${styles.dot} ${styles.dotPending}`}
                aria-hidden="true"
              />
              {i < pending.length - 1 && <div className={styles.line} />}
            </div>
            <div className={styles.body}>
              <span className={styles.head} style={{ cursor: 'default' }}>
                <span className={`${styles.title} ${styles.pendingTitle}`}>
                  {step.name}
                </span>
              </span>
            </div>
          </li>
        ))}
      {showAnswered && (
        <AnsweredRow
          view={view}
          attachments={attachments}
          open={opened.__answered ?? false}
          onToggle={() =>
            setOpened(o => ({ ...o, __answered: !(o.__answered ?? false) }))
          }
        />
      )}
      {!rows.length && !done && (
        <li className={styles.muted}>
          {t('conversation.activity.steps.starting')}
        </li>
      )}
    </ol>
  );
}
