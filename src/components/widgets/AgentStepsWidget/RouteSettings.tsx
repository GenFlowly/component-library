import React, { ReactNode } from 'react';
import styles from './RouteSettings.module.scss';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import { ICONS } from '../../../constants/icons';
import {
  freshPathId,
  ROUTE_OPS,
  RouteOp,
  RoutePath,
  VALUELESS_OPS,
} from './routeModel';
import { ReadableKey, variableLabel } from './variables';

export interface RouteLabels {
  checks: string;
  checksNote: string;
  noValues: string;
  paths: string;
  pathsNote: string;
  ifLabel: string;
  value: string;
  pickValue: string;
  compareWith: string;
  otherwise: string;
  otherwiseNote: string;
  addPath: string;
  moveUp: string;
  moveDown: string;
  removePath: string;
  ops: Record<RouteOp, string>;
}

export const DEFAULT_ROUTE_LABELS: RouteLabels = {
  checks: 'Values it can check',
  checksNote:
    'What the steps before it wrote, and the run’s own values. Save the agent to see a new step’s values.',
  noValues: 'Save the agent to see the values it can check.',
  paths: 'Paths',
  pathsNote:
    'Checked from the top: the run takes the first path whose rule holds, else Otherwise.',
  ifLabel: 'If',
  value: 'Value to check',
  pickValue: 'Pick a value…',
  compareWith: 'Compare with',
  otherwise: 'Otherwise',
  otherwiseNote: 'When no path’s rule holds.',
  addPath: '+ Add a path',
  moveUp: 'Move up',
  moveDown: 'Move down',
  removePath: 'Remove this path',
  ops: {
    is: 'is',
    is_not: 'is not',
    contains: 'contains',
    not_contains: 'doesn’t contain',
    is_empty: 'is empty',
    is_not_empty: 'has a value',
    greater_than: 'is more than',
    less_than: 'is less than',
  },
};

/** "Verdict is approved", "Evidence is empty": a path's rule as the route block names its lane. */
export function ruleText(
  path: RoutePath,
  known: ReadableKey[],
  labels: RouteLabels = DEFAULT_ROUTE_LABELS
): string {
  const subject = path.key ? variableLabel(path.key, known) : '…';
  const op = labels.ops[path.op];
  return VALUELESS_OPS.includes(path.op)
    ? `${subject} ${op}`
    : `${subject} ${op} ${path.value?.trim() ? path.value : '…'}`;
}

/** The values a rule can read: each readable value, and each of its fields. */
function choicesOf(known: ReadableKey[]): { key: string; label: string }[] {
  return known.flatMap(k => [
    { key: k.key, label: k.label },
    ...(k.fields ?? [])
      .filter(f => !f.includes('.'))
      .map(f => ({
        key: `${k.key}.${f}`,
        label: variableLabel(`${k.key}.${f}`, known),
      })),
  ]);
}

export interface RouteSettingsProps {
  /** The step's paths, in the order they are checked. */
  paths: RoutePath[];
  onPathsChange: (paths: RoutePath[]) => void;
  /** The values readable at this step; undefined until the agent is checked. */
  known?: ReadableKey[];
  /** Draws a value as the editor's variable tags do. */
  tag: (key: string) => ReactNode;
  readOnly?: boolean;
  labels?: Partial<RouteLabels>;
  'data-testid'?: string;
}

/** A Route step's settings: the values it can check, and its paths' rules in order. */
export default function RouteSettings({
  paths,
  onPathsChange,
  known,
  tag,
  readOnly = false,
  labels: labelsProp,
  'data-testid': testId = 'route',
}: RouteSettingsProps): React.ReactElement {
  const labels = { ...DEFAULT_ROUTE_LABELS, ...labelsProp };
  const values = known ?? [];
  const choices = choicesOf(values);
  const set = onPathsChange;
  const update = (index: number, patch: Partial<RoutePath>) =>
    set(
      paths.map((p, i) => {
        if (i !== index) return p;
        const next: RoutePath = { ...p, ...patch };
        if (VALUELESS_OPS.includes(next.op)) delete next.value;
        else if (next.value === undefined) next.value = '';
        return next;
      })
    );
  const move = (index: number, by: -1 | 1) => {
    const next = [...paths];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    set(next);
  };

  return (
    <div className={styles.route} data-testid={testId}>
      <div className={styles.section}>
        <span className={styles.title}>
          {labels.checks}
          <InfoTip
            text={labels.checksNote}
            data-testid={`${testId}-checks-info`}
          />
        </span>
        {values.length > 0 ? (
          <div className={styles.values} data-testid={`${testId}-values`}>
            {values.map(v => (
              <React.Fragment key={v.key}>{tag(v.key)}</React.Fragment>
            ))}
          </div>
        ) : (
          <span className={styles.hint}>{labels.noValues}</span>
        )}
      </div>

      <div className={styles.section}>
        <span className={styles.title}>
          {labels.paths}
          <InfoTip
            text={labels.pathsNote}
            data-testid={`${testId}-paths-info`}
          />
        </span>
        <ol className={styles.paths}>
          {paths.map((path, index) => {
            const rowId = `${testId}-path-${path.id}`;
            const listed = choices.some(c => c.key === path.key);
            return (
              <li key={path.id} className={styles.path} data-testid={rowId}>
                <span className={styles.number}>{index + 1}</span>
                <span className={styles.ifLabel}>{labels.ifLabel}</span>
                <select
                  className={styles.select}
                  value={path.key}
                  disabled={readOnly}
                  aria-label={labels.value}
                  onChange={e => update(index, { key: e.target.value })}
                  data-testid={`${rowId}-key`}
                >
                  <option value="" disabled>
                    {labels.pickValue}
                  </option>
                  {!listed && path.key && (
                    <option value={path.key}>
                      {variableLabel(path.key, values)}
                    </option>
                  )}
                  {choices.map(c => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.opSelect}
                  value={path.op}
                  disabled={readOnly}
                  aria-label={labels.ops[path.op]}
                  onChange={e =>
                    update(index, { op: e.target.value as RouteOp })
                  }
                  data-testid={`${rowId}-op`}
                >
                  {ROUTE_OPS.map(op => (
                    <option key={op} value={op}>
                      {labels.ops[op]}
                    </option>
                  ))}
                </select>
                {!VALUELESS_OPS.includes(path.op) && (
                  <input
                    className={styles.input}
                    value={path.value ?? ''}
                    disabled={readOnly}
                    placeholder={labels.compareWith}
                    aria-label={labels.compareWith}
                    onChange={e => update(index, { value: e.target.value })}
                    data-testid={`${rowId}-value`}
                  />
                )}
                {!readOnly && (
                  <span className={styles.actions}>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label={labels.moveUp}
                      title={labels.moveUp}
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      data-testid={`${rowId}-up`}
                    >
                      <Icon
                        src={ICONS.ALT_ARROW_LEFT}
                        size={14}
                        className={styles.up}
                      />
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label={labels.moveDown}
                      title={labels.moveDown}
                      disabled={index === paths.length - 1}
                      onClick={() => move(index, 1)}
                      data-testid={`${rowId}-down`}
                    >
                      <Icon
                        src={ICONS.ALT_ARROW_LEFT}
                        size={14}
                        className={styles.down}
                      />
                    </button>
                    <button
                      type="button"
                      className={styles.iconButton}
                      aria-label={labels.removePath}
                      title={labels.removePath}
                      disabled={paths.length === 1}
                      onClick={() => set(paths.filter((_, i) => i !== index))}
                      data-testid={`${rowId}-remove`}
                    >
                      <Icon src={ICONS.TRASH} size={14} />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
          <li className={styles.path} data-testid={`${testId}-otherwise`}>
            <span className={styles.number} />
            <span className={styles.otherwise}>
              {labels.otherwise}
              <InfoTip
                text={labels.otherwiseNote}
                data-testid={`${testId}-otherwise-info`}
              />
            </span>
          </li>
        </ol>
        {!readOnly && (
          <button
            type="button"
            className={styles.link}
            onClick={() =>
              set([
                ...paths,
                {
                  id: freshPathId(paths),
                  key: paths[paths.length - 1]?.key ?? '',
                  op: 'is',
                  value: '',
                },
              ])
            }
            data-testid={`${testId}-add-path`}
          >
            {labels.addPath}
          </button>
        )}
      </div>
    </div>
  );
}
