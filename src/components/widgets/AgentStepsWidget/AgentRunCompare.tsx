import React, { ReactNode, useMemo } from 'react';
import { formatDuration } from '../ActivityPanel/activity.format';
import type { AgentGraph } from '../GraphEditorWidget/types';
import { buildSteps, flattenRows, parseConfig } from './stepsModel';
import { AgentRun, StepRun, stepRunsOf } from './stepRuns';
import { outputFieldsOf, type OutputField } from './outputContract';
import { RunOutputValue } from './RunOutput';
import type { TryItRunStatus } from './AgentTryIt';
import styles from './AgentRunCompare.module.scss';

/** One of the two runs compared. */
export interface CompareRun {
  id: string;
  /** "Run 8". */
  name: string;
  status: TryItRunStatus;
  /** How it ended, in words: "Answered", "Stopped", "Failed". */
  statusText: string;
  when: string;
  /** The version it ran, the model, its time, tokens and cost, in order. */
  facts: string[];
  question: string;
  run: AgentRun;
}

export interface AgentRunCompareLabels {
  sameQuestion: string;
  question: string;
  response: string;
  didNotRun: string;
  noOutput: string;
  /** A step whose output was the response, shown in its own row. */
  wroteResponse: string;
  /** "The first {shown} of {chars} characters". */
  cut: string;
}

const DEFAULT_COMPARE_LABELS: AgentRunCompareLabels = {
  sameQuestion: 'Same question',
  question: 'Question',
  response: 'The response',
  didNotRun: "Didn't run",
  noOutput: 'Gave nothing back',
  wroteResponse: 'Wrote the response',
  cut: 'The first {shown} of {chars} characters',
};

export interface AgentRunCompareProps {
  /** The agent as it is now: its steps give the rows their order and names. */
  graph: AgentGraph;
  runs: [CompareRun, CompareRun];
  labels?: Partial<AgentRunCompareLabels>;
  'data-testid'?: string;
}

const MARKS = ['A', 'B'] as const;

/**
 * Two test runs side by side, step by step: each run's version, model,
 * time, tokens and cost on top, the question, then each step's output, row
 * by row, then the response. Steps a run had that the agent no longer has
 * follow the agent's own.
 */
export default function AgentRunCompare({
  graph,
  runs,
  labels: labelsProp,
  'data-testid': testId = 'agent-run-compare',
}: AgentRunCompareProps) {
  const labels = useMemo(
    () => ({ ...DEFAULT_COMPARE_LABELS, ...labelsProp }),
    [labelsProp]
  );
  const layout = useMemo(() => buildSteps(graph), [graph]);
  const [a, b] = runs;
  const stepsA = useMemo(
    () => stepRunsOf(a.run, layout.toolsOf).steps,
    [a.run, layout.toolsOf]
  );
  const stepsB = useMemo(
    () => stepRunsOf(b.run, layout.toolsOf).steps,
    [b.run, layout.toolsOf]
  );

  const fieldsOf = useMemo(
    () =>
      new Map<string, OutputField[]>(
        graph.nodes.map(n => [n.nodeId, outputFieldsOf(parseConfig(n))])
      ),
    [graph.nodes]
  );

  const rows = useMemo(() => {
    const names = new Map(graph.nodes.map(n => [n.nodeId, n.name]));
    const order = flattenRows(layout.rows)
      .flatMap(r => (r.kind === 'step' ? [r.nodeId] : []))
      .concat(layout.unplaced);
    [a, b].forEach(({ run }) =>
      run.events.forEach(event => {
        if (event.type !== 'step.start' && event.type !== 'step.end') return;
        if (!names.has(event.node)) names.set(event.node, event.name);
        if (!order.includes(event.node)) order.push(event.node);
      })
    );
    return order
      .filter(id => stepsA[id] || stepsB[id])
      .map(id => ({ id, name: names.get(id) ?? id }));
  }, [graph.nodes, layout, a, b, stepsA, stepsB]);

  const output = (id: string, step: StepRun | undefined): ReactNode => {
    if (!step) return <span className={styles.muted}>{labels.didNotRun}</span>;
    if (step.answered)
      return <span className={styles.muted}>{labels.wroteResponse}</span>;
    if (!step.output?.text)
      return <span className={styles.muted}>{labels.noOutput}</span>;
    return (
      <RunOutputValue
        text={step.output.text}
        chars={step.output.chars}
        fields={fieldsOf.get(id) ?? []}
        cutLabel={labels.cut}
      />
    );
  };

  return (
    <div className={styles.compare} data-testid={testId}>
      <div className={styles.cols}>
        {runs.map((run, i) => (
          <div
            key={run.id}
            className={styles.head}
            data-testid={`${testId}-head-${MARKS[i]}`}
          >
            <div className={styles.headTop}>
              <span className={`${styles.mark} ${i === 1 ? styles.markB : ''}`}>
                {MARKS[i]}
              </span>
              <span className={styles.headTitle}>{run.name}</span>
              <span
                className={`${styles.chip} ${styles[`chip_${run.status}`] ?? ''}`}
              >
                {run.statusText}
              </span>
              <span className={styles.when}>{run.when}</span>
            </div>
            <div className={styles.facts}>
              {run.facts.map(fact => (
                <span key={fact}>{fact}</span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {a.question === b.question ? (
        <div className={styles.question}>
          <span className={styles.label}>{labels.sameQuestion}</span>
          <span>{a.question}</span>
        </div>
      ) : (
        <div className={styles.row}>
          <div className={styles.rowHead}>
            <span className={styles.stepName}>{labels.question}</span>
          </div>
          <div className={styles.cells}>
            {runs.map(run => (
              <div key={run.id} className={styles.cell}>
                {run.question}
              </div>
            ))}
          </div>
        </div>
      )}

      {rows.map(row => (
        <div
          key={row.id}
          className={styles.row}
          data-testid={`${testId}-step-${row.id}`}
        >
          <div className={styles.rowHead}>
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.stepName}>{row.name}</span>
            <span className={styles.times}>
              {formatDuration(stepsA[row.id]?.durationMs ?? null) || '–'} ·{' '}
              {formatDuration(stepsB[row.id]?.durationMs ?? null) || '–'}
            </span>
          </div>
          <div className={styles.cells}>
            <div className={styles.cell}>{output(row.id, stepsA[row.id])}</div>
            <div className={styles.cell}>{output(row.id, stepsB[row.id])}</div>
          </div>
        </div>
      ))}

      <div className={styles.row} data-testid={`${testId}-response`}>
        <div className={styles.rowHead}>
          <span className={styles.stepName}>{labels.response}</span>
        </div>
        <div className={styles.cells}>
          {runs.map(run => (
            <div key={run.id} className={`${styles.cell} ${styles.response}`}>
              {run.run.answer}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
