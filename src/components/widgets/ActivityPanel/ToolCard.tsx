import React from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Check } from 'lucide-react';
import { TodoItem } from './activity.models';
import { formatDuration } from './activity.format';
import { ThinkingCall } from './thinking';
import { SiteIcon } from './SourceRow';
import SourceLink, {
  useSourceKindText,
} from '../ConversationWidget/SourceLink';
import { sourceDisplayTitle } from '../ConversationWidget/conversation.models';
import PanelMarkdown from './PanelMarkdown';
import styles from './ToolCard.module.scss';
import thinking from './Thinking.module.scss';

type Args = Record<string, unknown>;

const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

function todosOf(args: Args): TodoItem[] {
  const list = args.todos;
  if (!Array.isArray(list)) return [];
  return list.flatMap(item => {
    if (!item || typeof item !== 'object') return [];
    const { content, status } = item as Record<string, unknown>;
    if (typeof content !== 'string') return [];
    return [
      {
        content,
        status:
          status === 'completed' || status === 'in_progress'
            ? status
            : 'pending',
      },
    ];
  });
}

interface SimilarityResult {
  threshold?: number;
  model?: string;
  clusters?: {
    ids: string[];
    pairs?: { a: string; b: string; score: number }[];
  }[];
}

function similarityOf(excerpt: string | undefined): SimilarityResult | null {
  if (!excerpt) return null;
  try {
    const value = JSON.parse(excerpt);
    return value && typeof value === 'object'
      ? (value as SimilarityResult)
      : null;
  } catch {
    return null;
  }
}

/** A subagent's report, without the "Report from the … subagent:" line the parent reads. */
function reportOf(excerpt: string | undefined): string | undefined {
  if (!excerpt) return undefined;
  return excerpt.replace(/^Report from the '[^']*' subagent:\s*/, '').trim();
}

interface TraceEntry {
  round?: number;
  prompt?: string;
  response?: string;
  max_rounds?: number;
  calls?: { name?: string }[];
}

function traceOf(details: Record<string, unknown> | undefined): TraceEntry[] {
  const trace = details?.subagent_trace;
  return Array.isArray(trace)
    ? trace.filter((e): e is TraceEntry => !!e && typeof e === 'object')
    : [];
}

function resultLine(t: TFunction, call: ThinkingCall): string {
  const { view, raw } = call;
  const args = (raw?.args ?? {}) as Args;
  if (view.status === 'skipped') return t('conversation.activity.call.skipped');
  if (view.status === 'denied') return t('conversation.activity.call.denied');
  if (view.status === 'running') return t('conversation.activity.call.running');
  if (view.status === 'stopped') return t('conversation.activity.call.stopped');
  if (raw?.asked)
    return t('conversation.activity.call.askedYou', {
      answer: t(`conversation.activity.call.asked.${raw.asked.decision}`),
    });
  switch (view.name) {
    case 'web_search':
    case 'search_knowledge_base':
      return view.resultCount
        ? t('conversation.activity.call.results', { count: view.resultCount })
        : t('conversation.activity.call.noResults');
    case 'spawn_agent': {
      const details = raw?.details as Record<string, unknown> | undefined;
      return [str(details?.subagent), str(details?.subagent_model)]
        .filter(Boolean)
        .join(' · ');
    }
    case 'fs_write':
      return t('conversation.activity.card.wroteFile');
    case 'fs_read':
      return t('conversation.activity.card.readFile');
    case 'fs_list':
      return t('conversation.activity.card.listedFiles');
    case 'generate_pdf':
    case 'document':
      return t('conversation.activity.card.madeDocument');
    case 'write_todos': {
      const todos = todosOf(args);
      return t('conversation.activity.card.todosDone', {
        done: todos.filter(x => x.status === 'completed').length,
        count: todos.length,
      });
    }
    case 'similarity': {
      const result = similarityOf(
        view.excerpt ?? raw?.result_excerpt ?? undefined
      );
      return result?.clusters
        ? t('conversation.activity.card.clusters', {
            count: result.clusters.length,
          })
        : '';
    }
    case 'ask_user':
      return t('conversation.activity.card.askedYou');
    default:
      return view.resultCount
        ? t('conversation.activity.call.results', { count: view.resultCount })
        : '';
  }
}

function FileChip({ name, kind }: { name: string; kind: string }) {
  return (
    <span className={styles.file}>
      <span className={styles.fileKind}>{kind}</span>
      {name}
    </span>
  );
}

function Sources({ call }: { call: ThinkingCall }) {
  const { t } = useTranslation();
  const kindText = useSourceKindText();
  if (!call.view.sources.length) return null;
  return (
    <ul className={styles.sources}>
      {call.view.sources.map(source => {
        const kind = kindText(source);
        return (
          <li
            key={source.index}
            data-testid="activity-source"
            className={`${styles.source} ${source.cited === false ? styles.sourceNotCited : ''}`}
            data-cited={
              source.cited === null ? undefined : String(source.cited)
            }
          >
            <SiteIcon
              url={source.url}
              favicon={source.favicon}
              origin={source.origin}
              sourceRef={source.ref}
            />
            <SourceLink
              source={source}
              className={styles.sourceTitle}
              title={source.title}
            >
              {sourceDisplayTitle(source, kind?.label)}
            </SourceLink>
            {/* An untitled source is already named by what it is. */}
            {(!kind || !!source.title?.trim()) && (
              <span className={styles.sourceDomain}>
                {kind?.label ?? source.domain}
              </span>
            )}
            {source.cited && (
              <span className={styles.cited}>
                {t('conversation.activity.evidence.citedBadge', {
                  index: source.index,
                })}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Todos({ todos }: { todos: TodoItem[] }) {
  return (
    <ul className={styles.todos}>
      {todos.map((todo, i) => (
        <li
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          className={styles.todo}
          data-status={todo.status}
        >
          <span
            className={`${styles.box} ${todo.status === 'completed' ? styles.boxDone : ''} ${
              todo.status === 'in_progress' ? styles.boxDoing : ''
            }`}
            aria-hidden="true"
          >
            {todo.status === 'completed' && <Check size={10} strokeWidth={3} />}
          </span>
          <span>{todo.content}</span>
        </li>
      ))}
    </ul>
  );
}

function Subagent({ call }: { call: ThinkingCall }) {
  const { t } = useTranslation();
  const args = (call.raw?.args ?? {}) as Args;
  const trace = traceOf(
    call.raw?.details as Record<string, unknown> | undefined
  );
  const prompt = str(args.prompt) ?? trace[0]?.prompt;
  // The trace (author only) holds the whole response; the log keeps the start.
  const report =
    str(trace[trace.length - 1]?.response) ??
    reportOf(call.view.excerpt ?? call.raw?.result_excerpt ?? undefined);
  const rounds = trace.filter(e => e.round != null).length || trace.length;
  return (
    <div className={styles.nest} data-testid="tool-card-subagent">
      {prompt && (
        <div className={thinking.section}>
          <div className={thinking.label}>
            {t('conversation.activity.card.itsPrompt')}
          </div>
          <p className={`${thinking.prose} ${thinking.proseLong}`}>{prompt}</p>
        </div>
      )}
      {trace.length > 1 &&
        trace.slice(0, -1).map((entry, i) =>
          entry.calls?.length ? (
            // eslint-disable-next-line react/no-array-index-key
            <div key={i} className={thinking.muted}>
              {t('conversation.activity.card.subagentRound', {
                round: entry.round ?? i + 1,
                tools: entry.calls
                  .map(c => c.name)
                  .filter(Boolean)
                  .join(', '),
              })}
            </div>
          ) : null
        )}
      {report && (
        <div className={thinking.section}>
          <div className={thinking.label}>
            {t('conversation.activity.card.itsResponse')}
            {rounds > 1 && (
              <span className={thinking.chip}>
                {t('conversation.activity.card.rounds', { count: rounds })}
              </span>
            )}
          </div>
          <PanelMarkdown text={report} />
        </div>
      )}
    </div>
  );
}

function SimilarityBody({ call }: { call: ThinkingCall }) {
  const { t } = useTranslation();
  const args = (call.raw?.args ?? {}) as Args;
  const texts = new Map<string, string>();
  if (Array.isArray(args.texts)) {
    for (const item of args.texts) {
      if (item && typeof item === 'object') {
        const { id, text } = item as Record<string, unknown>;
        if (typeof id === 'string' && typeof text === 'string')
          texts.set(id, text);
      }
    }
  }
  const result = similarityOf(
    call.view.excerpt ?? call.raw?.result_excerpt ?? undefined
  );
  const threshold = result?.threshold ?? (args.threshold as number | undefined);
  const pairs = (result?.clusters ?? []).flatMap(c => c.pairs ?? []);
  return (
    <>
      <div className={thinking.meta}>
        {[
          t('conversation.activity.card.texts', { count: texts.size }),
          threshold != null
            ? t('conversation.activity.card.threshold', { threshold })
            : null,
          result?.model,
        ]
          .filter(Boolean)
          .join(' · ')}
      </div>
      {result?.clusters && (
        <div className={thinking.meta}>
          {t('conversation.activity.card.pairs', { count: pairs.length })}
        </div>
      )}
      {pairs.map((pair, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <div key={i} className={styles.pair}>
          <p className={styles.pairText}>“{texts.get(pair.a) ?? pair.a}”</p>
          <p className={styles.pairText}>“{texts.get(pair.b) ?? pair.b}”</p>
          <span className={thinking.meta}>
            {t('conversation.activity.card.score', {
              score: pair.score.toFixed(2),
            })}
          </span>
        </div>
      ))}
    </>
  );
}

/**
 * One tool call inside a step: what the agent looked up, wrote or delegated,
 * and what came back, in the words a reader needs. A thin card with its
 * tool's color on the left edge.
 */
export default function ToolCard({
  call,
  onShowEvidence,
  evidenceCount,
}: {
  call: ThinkingCall;
  /** Opens the Evidence view on this call's step. */
  onShowEvidence?: () => void;
  /** Sources the step found, shown on the evidence link. */
  evidenceCount?: number;
}) {
  const { t } = useTranslation();
  const { view, raw } = call;
  const args = (raw?.args ?? {}) as Args;
  const line = resultLine(t, call);
  const time = formatDuration(view.durationMs ?? null);

  let body: React.ReactNode = null;
  switch (view.name) {
    case 'web_search':
    case 'search_knowledge_base':
      body = (
        <>
          {view.query && <p className={styles.query}>{view.query}</p>}
          {view.purpose && <div className={thinking.meta}>{view.purpose}</div>}
          <Sources call={call} />
          {onShowEvidence && !!evidenceCount && (
            <button
              type="button"
              className={thinking.link}
              onClick={onShowEvidence}
              data-testid="activity-show-evidence"
            >
              {t('conversation.activity.beat.moreInEvidence', {
                count: evidenceCount,
              })}
            </button>
          )}
        </>
      );
      break;
    case 'spawn_agent':
      body = (
        <>
          {str(args.purpose) && (
            <div className={thinking.meta}>{str(args.purpose)}</div>
          )}
          <Subagent call={call} />
        </>
      );
      break;
    case 'fs_write':
    case 'fs_read': {
      const path = str(args.path) ?? '';
      const preview =
        view.name === 'fs_write' ? str(args.content) : view.excerpt;
      body = (
        <>
          {path && (
            <FileChip name={path} kind={t('conversation.activity.card.file')} />
          )}
          {preview && (
            <p className={`${thinking.prose} ${thinking.proseClamp}`}>
              {preview}
            </p>
          )}
        </>
      );
      break;
    }
    case 'fs_list':
      body = view.excerpt ? (
        <div className={thinking.meta}>{view.excerpt}</div>
      ) : null;
      break;
    case 'generate_pdf':
    case 'document': {
      const artifacts: unknown[] = Array.isArray(raw?.artifacts)
        ? (raw?.artifacts ?? [])
        : [];
      const names = artifacts
        .map(a =>
          a && typeof a === 'object'
            ? str((a as Record<string, unknown>).filename)
            : undefined
        )
        .filter((n): n is string => !!n);
      const shown = names.length
        ? names
        : [str(args.filename) ?? str(args.title) ?? ''];
      body = (
        <>
          {shown.filter(Boolean).map(name => (
            <FileChip
              key={name}
              name={name}
              kind={t('conversation.activity.card.document')}
            />
          ))}
          <div className={thinking.meta}>
            {t('conversation.activity.card.attached')}
          </div>
        </>
      );
      break;
    }
    case 'write_todos':
      body = <Todos todos={todosOf(args)} />;
      break;
    case 'similarity':
      body = <SimilarityBody call={call} />;
      break;
    case 'ask_user':
      body = str(args.question) ? (
        <p className={thinking.prose}>{str(args.question)}</p>
      ) : null;
      break;
    default: {
      const shownArgs = Object.entries(args)
        .filter(([, v]) => v !== null && v !== '' && typeof v !== 'object')
        .slice(0, 4);
      body = (
        <>
          {shownArgs.length > 0 && (
            <div className={thinking.meta}>
              {shownArgs.map(([k, v]) => `${k}: ${String(v)}`).join(' · ')}
            </div>
          )}
          {view.excerpt && (
            <p className={`${thinking.prose} ${thinking.proseClamp}`}>
              {view.excerpt}
            </p>
          )}
        </>
      );
    }
  }

  return (
    <div
      className={`${styles.card} ${thinking[`lane-${call.lane}`]}`}
      data-testid="tool-card"
      data-tool={view.name}
      data-status={view.status}
    >
      <div className={styles.head}>
        <span className={styles.name}>{view.name}</span>
        {line && <span className={styles.result}>{line}</span>}
        {time && <span className={styles.time}>{time}</span>}
      </div>
      {view.status === 'failed' && view.error ? (
        <div className={thinking.error}>
          {t('conversation.activity.call.failed', { error: view.error })}
        </div>
      ) : (
        body
      )}
      {raw?.asked?.note && (
        <div className={thinking.meta} data-testid="tool-card-asked-note">
          “{raw.asked.note}”
        </div>
      )}
    </div>
  );
}
