import React, {
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './AgentCodeView.module.scss';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import PillButton from '../../common/PillButton/PillButton';
import { ICONS } from '../../../constants/icons';
import { EditorDockContext } from './editorDock';
import type { AgentGraph } from '../GraphEditorWidget/types';
import {
  AgentSpecApi,
  graphFromSpec,
  SpecFormat,
  SpecIssue,
} from './agentSpec';

export interface AgentCodeLabels {
  specTitle: string;
  format: string;
  specVersion: string;
  specVersionHint: string;
  validTitle: string;
  validBody: string;
  issueOne: string;
  issueCount: string;
  line: string;
  notSaved: string;
  importExport: string;
  importFile: string;
  exportYaml: string;
  exportJson: string;
  importNote: string;
  importFailed: string;
  loading: string;
  loadFailed: string;
  checking: string;
}

export const DEFAULT_AGENT_CODE_LABELS: AgentCodeLabels = {
  specTitle: 'Spec',
  format: 'Format',
  specVersion: 'Spec version',
  specVersionHint: 'Import migrates older versions.',
  validTitle: 'Valid',
  validBody:
    'Every rule passed: one step writes the response, every key is written before it is read, the loop has a cap.',
  issueOne: '1 issue',
  issueCount: '{count} issues',
  line: 'Line {line}',
  notSaved: 'Nothing is saved until the spec is valid.',
  importExport: 'Import and export',
  importFile: 'Import a JSON or YAML file',
  exportYaml: 'Export YAML',
  exportJson: 'Export JSON',
  importNote:
    'Import validates first and writes to the agent only when valid. Missing instructions and helpers are created from the spec.',
  importFailed: '{file} wasn’t imported. Nothing was written.',
  loading: 'Loading the spec…',
  loadFailed: 'The spec couldn’t be loaded: {message}',
  checking: 'Checking…',
};

/** The spec version this editor writes. */
export const SPEC_VERSION = 1;

const CHECK_DELAY_MS = 500;

export interface AgentCodeViewProps {
  draft: AgentGraph;
  category?: string;
  /**
   * The agent as last loaded or saved. When it changes (a save) the text is
   * rendered again, so new steps get their saved ids.
   */
  source?: AgentGraph;
  api: AgentSpecApi;
  readOnly?: boolean;
  /** A valid edit: the agent the text describes, and its category. */
  onGraph: (graph: AgentGraph, category?: string) => void;
  /** The text's issues as they change; empty when it is valid. */
  onIssues: (issues: SpecIssue[]) => void;
  /** Opens the file picker for Import. */
  onImport?: () => void;
  /** The last import that failed, with its issues. */
  importResult?: { fileName: string; issues: SpecIssue[] } | null;
  labels?: Partial<AgentCodeLabels>;
  'data-testid'?: string;
}

function fill(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.split(`{${key}}`).join(String(value)),
    template
  );
}

const TOKEN =
  /("(?:[^"\\]|\\.)*")(\s*:)?|([A-Za-z_][\w.-]*)(?=\s*:(?:\s|$))|(#.*$)/g;

/** One line of YAML or JSON with its keys, strings and comments marked. */
function highlight(line: string): ReactNode[] {
  const out: ReactNode[] = [];
  const lead = /^(\s*)(- )?/.exec(line);
  const indent = lead?.[1] ?? '';
  const dash = lead?.[2] ?? '';
  let rest = line.slice(indent.length + dash.length);
  out.push(indent);
  if (dash) {
    out.push(
      <span key="dash" className={styles.dash}>
        {dash}
      </span>
    );
  }
  // Keys under the top level read in colour, as in the design.
  const nested = indent.length > 0 || dash.length > 0;
  let last = 0;
  let k = 0;
  rest = rest.replace(/\r$/, '');
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(rest); m; m = TOKEN.exec(rest)) {
    if (m[0] === '') {
      TOKEN.lastIndex += 1;
      continue;
    }
    const at = m.index;
    if (at > last) out.push(rest.slice(last, at));
    const flowKey = rest.lastIndexOf('{', at) > rest.lastIndexOf('}', at);
    if (m[1] && m[2]) {
      out.push(
        <span key={k++} className={styles.key}>
          {m[1]}
        </span>,
        m[2]
      );
    } else if (m[1]) {
      out.push(
        <span key={k++} className={styles.string}>
          {m[1]}
        </span>
      );
    } else if (m[3]) {
      out.push(
        <span
          key={k++}
          className={nested && !flowKey ? styles.nestedKey : styles.key}
        >
          {m[3]}
        </span>
      );
    } else if (m[4]) {
      out.push(
        <span key={k++} className={styles.comment}>
          {m[4]}
        </span>
      );
    }
    last = at + m[0].length;
  }
  if (last < rest.length) out.push(rest.slice(last));
  return out;
}

/**
 * For each line, whether it is text inside a block scalar (a `key: |` or
 * `key: >` value), which reads as plain text rather than keys.
 */
function blockTextLines(lines: string[]): boolean[] {
  const out: boolean[] = [];
  let keyIndent: number | null = null;
  lines.forEach(line => {
    const indent = line.length - line.trimStart().length;
    if (keyIndent !== null && (line.trim() === '' || indent > keyIndent)) {
      out.push(true);
      return;
    }
    keyIndent = null;
    out.push(false);
    const opens = /^(\s*)(- )?[^#]*:\s*[|>][+-]?\d*\s*$/.exec(line);
    if (opens) keyIndent = opens[1].length + (opens[2] ? 2 : 0);
  });
  return out;
}

/**
 * The agent as a spec: an editor with line numbers whose valid edits become
 * the agent in Steps and Graph, and the panel with the format, the issues
 * and import and export.
 */
export default function AgentCodeView({
  draft,
  category,
  source,
  api,
  readOnly = false,
  onGraph,
  onIssues,
  onImport,
  importResult,
  labels: labelsProp,
  'data-testid': testId = 'agent-code',
}: AgentCodeViewProps): React.ReactElement {
  const labels = { ...DEFAULT_AGENT_CODE_LABELS, ...labelsProp };
  const [format, setFormat] = useState<SpecFormat>('yaml');
  const [text, setText] = useState<string | null>(null);
  const [stepIds, setStepIds] = useState<Record<string, string>>({});
  const [issues, setIssues] = useState<SpecIssue[]>([]);
  const [checking, setChecking] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rendered = useRef<string | null>(null);
  const seq = useRef(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const onIssuesRef = useRef(onIssues);
  onIssuesRef.current = onIssues;
  const onGraphRef = useRef(onGraph);
  onGraphRef.current = onGraph;
  // An edit still waiting for its check when the view closes (a switch to
  // Steps or Graph) is checked then, and a valid one still becomes the agent.
  const pending = useRef<{
    text: string;
    format: SpecFormat;
    stepIds: Record<string, string>;
  } | null>(null);
  // The category the text was rendered with. A check gives it back unless the
  // user changed the `category:` line, and only a changed one is passed on: one
  // set elsewhere meanwhile (the side panel) must not be set back.
  const renderedCategory = useRef(category);
  const categoryOf = (spec: string | null | undefined) =>
    spec && spec !== renderedCategory.current ? spec : undefined;
  useEffect(
    () => () => {
      const edit = pending.current;
      if (!edit) return;
      pending.current = null;
      api
        .check(edit.text, edit.format, edit.stepIds)
        .then(res => {
          if (res.valid && res.graph) {
            onGraphRef.current(
              graphFromSpec(draftRef.current, res.graph),
              categoryOf(res.graph.category)
            );
          }
        })
        .catch(() => {});
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // A category set elsewhere shows in the text right away, unless the text
  // holds edits of its own (they stay as typed).
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (category === renderedCategory.current) return;
    if (text !== null && text === rendered.current) setReload(n => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  // The text comes from the agent as it is when the view opens, on a format
  // change, and when the agent is saved (`source`): then from the saved agent,
  // which the editor's draft is about to become.
  const lastSource = useRef(source);
  useEffect(() => {
    let cancelled = false;
    const saved = source !== lastSource.current;
    lastSource.current = source;
    const agent = saved && source ? source : draftRef.current;
    renderedCategory.current = category;
    setText(null);
    setLoadError(null);
    api
      .render(agent, category, format)
      .then(res => {
        if (cancelled) return;
        rendered.current = res.spec;
        setText(res.spec);
        setStepIds(res.stepIds);
        setIssues([]);
        onIssuesRef.current([]);
      })
      .catch(e => {
        if (!cancelled)
          setLoadError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
    // The draft changes with every valid edit made here; it doesn't reload the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, format, source, reload]);

  // An edit is checked once typing pauses; a valid one becomes the agent.
  useEffect(() => {
    if (text === null) return;
    const mine = ++seq.current;
    // Back to the text as shown: that is the agent, so it is valid.
    if (text === rendered.current) {
      setIssues([]);
      onIssuesRef.current([]);
      setChecking(false);
      return;
    }
    setChecking(true);
    pending.current = { text, format, stepIds };
    const timer = setTimeout(() => {
      pending.current = null;
      api
        .check(text, format, stepIds)
        .then(res => {
          if (mine !== seq.current) return;
          setIssues(res.issues);
          onIssuesRef.current(res.issues);
          if (res.valid && res.graph) {
            onGraph(
              graphFromSpec(draftRef.current, res.graph),
              categoryOf(res.graph.category)
            );
          }
        })
        .catch(e => {
          if (mine !== seq.current) return;
          const failed = [
            { message: e instanceof Error ? e.message : String(e) },
          ];
          setIssues(failed);
          onIssuesRef.current(failed);
        })
        .finally(() => {
          if (mine === seq.current) setChecking(false);
        });
    }, CHECK_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const lines = (text ?? '').split('\n');
  const blockText = blockTextLines(lines);
  const dock = useContext(EditorDockContext);
  const badLines = new Set(
    issues.map(i => i.line).filter((l): l is number => typeof l === 'number')
  );
  const width = Math.max(...lines.map(l => l.length), 20);

  const shown = importResult?.issues.length ? importResult.issues : issues;

  const panel = (
    <aside className={styles.panel} data-testid={`${testId}-panel`}>
      <div className={styles.panelHead}>
        <Icon src={ICONS.DOCUMENT} size={14} />
        <span>{labels.specTitle}</span>
      </div>
      <div className={styles.panelBody}>
        <div className={styles.group}>
          <span className={styles.groupTitle}>{labels.format}</span>
          <div className={styles.segmented} role="group">
            {(['yaml', 'json'] as SpecFormat[]).map(f => (
              <button
                key={f}
                type="button"
                className={f === format ? styles.segmentOn : styles.segment}
                aria-pressed={f === format}
                disabled={issues.length > 0 && f !== format}
                onClick={() => setFormat(f)}
                data-testid={`${testId}-format-${f}`}
              >
                {f.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.group}>
          <span className={styles.groupTitle}>
            {labels.specVersion}
            <InfoTip
              text={labels.specVersionHint}
              data-testid={`${testId}-spec-version-info`}
            />
          </span>
          <input
            className={styles.field}
            value={SPEC_VERSION}
            readOnly
            aria-label={labels.specVersion}
            data-testid={`${testId}-version`}
          />
        </div>

        <div className={styles.group} data-testid={`${testId}-status`}>
          {importResult && importResult.issues.length > 0 && (
            <span className={styles.importFailed} role="alert">
              {fill(labels.importFailed, { file: importResult.fileName })}
            </span>
          )}
          <span className={styles.groupTitle}>
            {shown.length === 0
              ? checking
                ? labels.checking
                : labels.validTitle
              : shown.length === 1
                ? labels.issueOne
                : fill(labels.issueCount, { count: shown.length })}
          </span>
          {shown.length === 0 ? (
            <div className={styles.validBox}>{labels.validBody}</div>
          ) : (
            <>
              <ul className={styles.issueList} data-testid={`${testId}-issues`}>
                {shown.map((issue, i) => (
                  <li key={i} className={styles.issue}>
                    <span className={styles.issueHead}>
                      {issue.line ? (
                        <span className={styles.issueLine}>
                          {fill(labels.line, { line: issue.line })}
                        </span>
                      ) : null}
                      {issue.stepId ? (
                        <code className={styles.issueStep}>{issue.stepId}</code>
                      ) : null}
                    </span>
                    <span>{issue.message}</span>
                  </li>
                ))}
              </ul>
              <span className={styles.hint}>{labels.notSaved}</span>
            </>
          )}
        </div>

        <div className={styles.group}>
          <span className={styles.groupTitle}>
            {labels.importExport}
            <InfoTip
              text={labels.importNote}
              data-testid={`${testId}-import-info`}
            />
          </span>
          {!readOnly && (
            <PillButton
              label={labels.importFile}
              variant="secondary"
              className={styles.wide}
              onClick={onImport}
              disabled={!onImport}
              data-testid={`${testId}-import`}
            />
          )}
          <PillButton
            label={labels.exportYaml}
            variant="secondary"
            className={styles.wide}
            onClick={() => api.exportFile?.('yaml')}
            disabled={!api.exportFile}
            data-testid={`${testId}-export-yaml`}
          />
          <PillButton
            label={labels.exportJson}
            variant="secondary"
            className={styles.wide}
            onClick={() => api.exportFile?.('json')}
            disabled={!api.exportFile}
            data-testid={`${testId}-export-json`}
          />
        </div>
      </div>
    </aside>
  );

  return (
    <div className={styles.layout} data-testid={testId}>
      <div className={styles.editorScroll}>
        {text === null ? (
          <div className={styles.placeholder} data-testid={`${testId}-loading`}>
            {loadError
              ? fill(labels.loadFailed, { message: loadError })
              : labels.loading}
          </div>
        ) : (
          <div className={styles.editor}>
            <div className={styles.gutter} aria-hidden="true">
              {lines.map((_, i) => (
                <span
                  key={i}
                  className={badLines.has(i + 1) ? styles.badNumber : undefined}
                >
                  {i + 1}
                </span>
              ))}
            </div>
            <div className={styles.code}>
              <pre className={styles.highlight} aria-hidden="true">
                {lines.map((line, i) => (
                  <span
                    key={i}
                    className={
                      badLines.has(i + 1) ? styles.badLine : styles.line
                    }
                    data-testid={
                      badLines.has(i + 1)
                        ? `${testId}-bad-line-${i + 1}`
                        : undefined
                    }
                  >
                    {blockText[i] ? line : highlight(line)}
                  </span>
                ))}
              </pre>
              <textarea
                className={styles.input}
                value={text}
                onChange={e => setText(e.target.value)}
                readOnly={readOnly}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                wrap="off"
                rows={lines.length}
                style={{ width: `calc(${width + 2}ch + 32px)` }}
                aria-label={labels.specTitle}
                data-testid={`${testId}-text`}
              />
            </div>
          </div>
        )}
      </div>

      {dock ? createPortal(panel, dock) : panel}
    </div>
  );
}
