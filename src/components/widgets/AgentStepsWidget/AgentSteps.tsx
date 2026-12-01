import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from './AgentSteps.module.scss';
import AgentMaker from '../AgentMakerWidget/AgentMaker';
import { Icon } from '../../common/Icon/Icon';
import PillButton from '../../common/PillButton/PillButton';
import { ICONS } from '../../../constants/icons';
import {
  mergeNodeTypeInfos,
  colorForNodeType,
} from '../GraphEditorWidget/nodeTypeInfo';
import {
  settingsCatalogEntry,
  settingsConfigFields,
} from '../GraphEditorWidget/nodeSettings';
import { DEFAULT_ROUTE_LABEL } from '../GraphEditorWidget/types';
import type {
  AgentGraph,
  AgentGraphNode,
  ConditionOption,
  InstructionOption,
  NodeCatalogEntry,
  NodeTypeInfo,
} from '../GraphEditorWidget/types';
import {
  addRoute,
  applyConditional,
  buildSteps,
  canMoveStep,
  conditionalOf,
  InsertPosition,
  insertStep,
  moveStep,
  newStep,
  parseConfig,
  removeStep,
  renameStep,
  RouteRow,
  setStepConfig,
  StepRow,
} from './stepsModel';
import {
  DEFAULT_STEP_CHOICES,
  StepChoice,
  uniqueStepName,
} from './stepChoices';
import LlmStepSettings, { LlmStepLabels } from './LlmStepSettings';
import { isAnsweringStep, isToolOn, STEP_TOOLS } from './stepTools';
import { isRuleOn, WORKING_RULES } from './workingRules';
import { creativityOf, outputFieldsOf } from './outputContract';
import VariableTag, { BUILTIN_SOURCE, tagColorOf } from './VariableTag';
import {
  parseTemplate,
  ReadableKey,
  ReadableKeys,
  sourceOf,
  variableLabel,
} from './variables';

export interface AgentStepsLabels {
  start: string;
  startText: string;
  question: string;
  end: string;
  endText: string;
  addStep: string;
  stepsGroup: string;
  flowGroup: string;
  flowSoon: string;
  routeBy: string;
  routeIf: string;
  routeIs: string;
  addRoute: string;
  newRoutePlaceholder: string;
  defaultRoute: string;
  laneEnds: string;
  laneContinues: string;
  laneGoesTo: string;
  notConnected: string;
  notConnectedHint: string;
  expand: string;
  collapse: string;
  moveUp: string;
  moveDown: string;
  remove: string;
  platformDefault: string;
  tools: string;
  oneTool: string;
  toolsOn: string;
  helpers: string;
  oneHelper: string;
  rules: string;
  oneRule: string;
  creativity: Record<'none' | 'low' | 'medium' | 'high', string>;
  customCreativity: string;
  checkedReply: string;
  rounds: string;
  memorySummary: string;
  humanSummary: string;
  toolsStepSummary: string;
  parallelSummary: string;
  forEachSummary: string;
  loopSummary: string;
  unknownType: string;
}

export const DEFAULT_AGENT_STEPS_LABELS: AgentStepsLabels = {
  start: 'START',
  startText: 'The person’s message becomes',
  question: 'Question',
  end: 'END',
  endText: 'The answer goes back to the chat',
  addStep: 'Add a step',
  stepsGroup: 'Steps',
  flowGroup: 'Flow',
  flowSoon: 'Coming soon',
  routeBy: 'Route by',
  routeIf: 'If',
  routeIs: 'is',
  addRoute: 'Add a route',
  newRoutePlaceholder: 'Route name',
  defaultRoute: 'Default',
  laneEnds: 'Ends the run',
  laneContinues: 'Continues below',
  laneGoesTo: 'Goes to {name}',
  notConnected: 'Not connected',
  notConnectedHint:
    'These steps are on no path from Start. Connect them in the Graph view, or remove them.',
  expand: 'Edit {name}',
  collapse: 'Close {name}',
  moveUp: 'Move up',
  moveDown: 'Move down',
  remove: 'Remove {name}',
  platformDefault: 'Platform default',
  tools: '{count} tools',
  oneTool: '1 tool',
  toolsOn: 'Tools on',
  helpers: '{count} helpers',
  oneHelper: '1 helper',
  rules: '{count} rules',
  oneRule: '1 rule',
  creativity: {
    none: 'no creativity',
    low: 'low creativity',
    medium: 'medium creativity',
    high: 'high creativity',
  },
  customCreativity: 'creativity {value}',
  checkedReply: 'checked reply',
  rounds: 'up to {count} rounds',
  memorySummary: '{core} core memories · recalls up to {recall} related',
  humanSummary: 'Asks: {prompt}',
  toolsStepSummary: 'Runs the tools the step before asked for',
  parallelSummary: '{count} branches side by side',
  forEachSummary: 'Once per item · {count} steps inside',
  loopSummary: 'Up to {count} passes',
  unknownType: 'Unknown step type: {type}',
};

export interface AgentStepsProps {
  graph: AgentGraph;
  onChange: (graph: AgentGraph) => void;
  /** Type infos merged over the library defaults (accent, kind, fields). */
  nodeTypes?: NodeTypeInfo[];
  nodeCatalog?: NodeCatalogEntry[];
  instructions?: InstructionOption[];
  conditionOptions?: ConditionOption[];
  vendors?: { id: string; label: string }[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  /** What "Add a step" offers; defaults to {@link DEFAULT_STEP_CHOICES}. */
  stepChoices?: StepChoice[];
  readOnly?: boolean;
  onRequestCreateInstruction?: () => void;
  /** The step open for editing; omit to let the list keep its own. */
  expandedId?: string | null;
  onExpandedChange?: (id: string | null) => void;
  labels?: Partial<AgentStepsLabels>;
  llmStepLabels?: Partial<LlmStepLabels>;
  /** The agent check's values per step (names and sources of the variables). */
  readableKeys?: ReadableKeys;
  'data-testid'?: string;
}

function fill(
  template: string,
  values: Record<string, string | number>
): string {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.split(`{${key}}`).join(String(value)),
    template
  );
}

function count(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

/** Tools as their switches count them: the scratch-file tools are one. */
function toolCount(names: string[]): number {
  const known = STEP_TOOLS.flatMap(t => t.names);
  return (
    STEP_TOOLS.filter(t => isToolOn(names, t)).length +
    names.filter(n => !known.includes(n)).length
  );
}

function modelOf(config: Record<string, unknown>): string {
  const preference = config.model_preference as { model?: unknown } | null;
  const model = [preference?.model, config.model_override, config.model].find(
    m => typeof m === 'string' && m
  );
  return typeof model === 'string' ? model : '';
}

/**
 * The step's one-line summary. An LLM step's tools and helpers are its own
 * lists, else those of the Tools step its tool loop runs (`loop`).
 */
function summaryOf(
  node: AgentGraphNode,
  info: NodeTypeInfo | undefined,
  loop: AgentGraphNode[],
  maxIterations: number,
  answering: boolean,
  labels: AgentStepsLabels
): string {
  const config = parseConfig(node);
  if (!info) return fill(labels.unknownType, { type: node.nodeType });
  if (info.kind === 'llm') {
    const hasToolLoop = loop.length > 0;
    const loopConfigs = loop.map(parseConfig);
    const listed = (key: string) =>
      Array.isArray(config[key])
        ? count(config[key])
        : loopConfigs.reduce((sum, c) => sum + count(c[key]), 0);
    const parts = [modelOf(config) || labels.platformDefault];
    const creativity = creativityOf(config.temperature);
    if (creativity === 'custom') {
      parts.push(
        fill(labels.customCreativity, { value: String(config.temperature) })
      );
    } else if (creativity !== 'default') {
      parts.push(labels.creativity[creativity]);
    }
    if (outputFieldsOf(config).length > 0) parts.push(labels.checkedReply);
    const tools = toolCount(
      (Array.isArray(config.tools)
        ? [config.tools]
        : loopConfigs.map(c => c.tools)
      ).flatMap(list =>
        Array.isArray(list)
          ? list.filter((n): n is string => typeof n === 'string')
          : []
      )
    );
    if (tools > 0) {
      parts.push(
        tools === 1 ? labels.oneTool : fill(labels.tools, { count: tools })
      );
    } else if (hasToolLoop) parts.push(labels.toolsOn);
    const helpers = listed('subagents');
    if (helpers > 0) {
      parts.push(
        helpers === 1
          ? labels.oneHelper
          : fill(labels.helpers, { count: helpers })
      );
    }
    const prompt =
      typeof config.harness_prompt === 'string' ? config.harness_prompt : '';
    const rules = answering
      ? WORKING_RULES.filter(r => isRuleOn(prompt, r.id)).length
      : 0;
    if (rules > 0) {
      parts.push(
        rules === 1 ? labels.oneRule : fill(labels.rules, { count: rules })
      );
    }
    const rounds = Number(config.max_rounds) || maxIterations;
    if (
      hasToolLoop ||
      (Array.isArray(config.tools) && count(config.tools) > 0)
    ) {
      parts.push(fill(labels.rounds, { count: rounds }));
    }
    return parts.join(' · ');
  }
  switch (node.nodeType) {
    case 'MEMORY':
      return fill(labels.memorySummary, {
        core: Number(config.max_memories) || 20,
        recall: Number(config.recall_top_k ?? 4),
      });
    case 'HUMAN_INPUT':
      return fill(labels.humanSummary, {
        prompt: typeof config.prompt === 'string' ? config.prompt : '',
      });
    case 'TOOL_EXECUTOR':
      return labels.toolsStepSummary;
    case 'PARALLEL':
      return fill(labels.parallelSummary, { count: count(config.branches) });
    case 'FOR_EACH':
      return fill(labels.forEachSummary, { count: count(config.steps) });
    case 'LOOP':
      return fill(labels.loopSummary, { count: Number(config.maxPasses) || 1 });
    default:
      return info.description ?? '';
  }
}

interface AddStepProps {
  position: InsertPosition;
  choices: StepChoice[];
  labels: AgentStepsLabels;
  onAdd: (position: InsertPosition, choice: StepChoice) => void;
  testId: string;
}

/** The connector between rows, with "Add a step" and its menu of step types. */
function AddStep({ position, choices, labels, onAdd, testId }: AddStepProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const groups: [string, StepChoice[]][] = [
    [labels.stepsGroup, choices.filter(c => c.group === 'steps')],
    [labels.flowGroup, choices.filter(c => c.group === 'flow')],
  ];

  return (
    <div className={styles.connector} ref={ref}>
      <span className={styles.line} aria-hidden="true" />
      <PillButton
        label={`+ ${labels.addStep}`}
        className={styles.compactButton}
        variant="secondary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        data-testid={testId}
      />
      {open && (
        <div className={styles.menu} role="menu" data-testid={`${testId}-menu`}>
          {groups.map(([title, items]) =>
            items.length === 0 ? null : (
              <div key={title} className={styles.menuGroup}>
                <div className={styles.menuTitle}>{title}</div>
                {items.map(choice => (
                  <button
                    key={choice.nodeType}
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    disabled={choice.disabled}
                    title={choice.disabled ? labels.flowSoon : undefined}
                    onClick={() => {
                      setOpen(false);
                      onAdd(position, choice);
                    }}
                    data-testid={`${testId}-${choice.nodeType}`}
                  >
                    <span className={styles.menuItemLabel}>{choice.label}</span>
                    <span className={styles.menuItemDescription}>
                      {choice.description}
                    </span>
                  </button>
                ))}
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}

/**
 * An agent as a list of steps, top to bottom: Start, one card per step (a
 * title, its type's accent and a one-line summary; open it to edit), routes
 * as lanes after the step that routes, and End. "Add a step" sits between
 * rows. Every edit calls `onChange` with the whole graph.
 */
export default function AgentSteps({
  graph,
  onChange,
  nodeTypes,
  nodeCatalog = [],
  instructions = [],
  conditionOptions = [],
  vendors,
  getModelsForVendor,
  stepChoices = DEFAULT_STEP_CHOICES,
  readOnly = false,
  onRequestCreateInstruction,
  expandedId: expandedProp,
  onExpandedChange,
  labels: labelsProp,
  llmStepLabels,
  readableKeys,
  'data-testid': testId = 'agent-steps',
}: AgentStepsProps): React.ReactElement {
  const labels = useMemo(
    () => ({ ...DEFAULT_AGENT_STEPS_LABELS, ...labelsProp }),
    [labelsProp]
  );
  const typeInfos = useMemo(() => mergeNodeTypeInfos(nodeTypes), [nodeTypes]);
  const infoOf = useMemo(() => {
    const byType = new Map(typeInfos.map(info => [info.nodeType, info]));
    return (nodeType: string) => byType.get(nodeType);
  }, [typeInfos]);
  const layout = useMemo(() => buildSteps(graph), [graph]);
  const nodeById = useMemo(
    () => new Map(graph.nodes.map(n => [n.nodeId, n])),
    [graph.nodes]
  );
  /** Every value the check names, for the tags' names and colours. */
  const knownValues = useMemo(() => {
    const all: ReadableKey[] = [];
    Object.values(readableKeys ?? {}).forEach(values =>
      values.forEach(v => {
        if (!all.some(a => a.key === v.key)) all.push(v);
      })
    );
    return all;
  }, [readableKeys]);
  const colorOfType = (nodeType: string) =>
    colorForNodeType(nodeType, infoOf(nodeType));
  const stepName = (stepId: string) => nodeById.get(stepId)?.name ?? stepId;
  const variableTag = (key: string, tagTestId?: string) => {
    const source = sourceOf(key, knownValues);
    const sourceType = source?.sourceType ?? BUILTIN_SOURCE;
    return (
      <VariableTag
        key={key}
        label={variableLabel(key, knownValues)}
        sourceType={sourceType}
        color={tagColorOf(sourceType, colorOfType)}
        title={source?.sourceStepId ? stepName(source.sourceStepId) : undefined}
        data-testid={tagTestId}
      />
    );
  };
  /** Text with its placeholders as tags. */
  const withTags = (text: string) => {
    const parts = parseTemplate(text);
    if (!parts.some(p => p.kind === 'variable')) return text;
    return parts.map((part, index) =>
      part.kind === 'text' ? (
        // eslint-disable-next-line react/no-array-index-key
        <React.Fragment key={index}>{part.text}</React.Fragment>
      ) : (
        variableTag(part.key)
      )
    );
  };
  const [ownExpanded, setOwnExpanded] = useState<string | null>(null);
  const expandedId = expandedProp !== undefined ? expandedProp : ownExpanded;
  const setExpanded = (id: string | null) => {
    setOwnExpanded(id);
    onExpandedChange?.(id);
  };
  const [newRouteFor, setNewRouteFor] = useState<string | null>(null);
  const [newRouteName, setNewRouteName] = useState('');

  const add = (position: InsertPosition, choice: StepChoice) => {
    const info = infoOf(choice.nodeType);
    const node = newStep(
      graph,
      choice.nodeType,
      uniqueStepName(
        choice.label,
        graph.nodes.map(n => n.name)
      ),
      info?.defaultConfig ?? '{}'
    );
    onChange(insertStep(graph, node, position));
    setExpanded(node.nodeId);
  };

  const remove = (id: string) => {
    if (expandedId === id) setExpanded(null);
    onChange(removeStep(graph, id));
  };

  const addStep = (position: InsertPosition, key: string) =>
    readOnly ? (
      <div className={styles.connector}>
        <span className={styles.line} aria-hidden="true" />
      </div>
    ) : (
      <AddStep
        position={position}
        choices={stepChoices}
        labels={labels}
        onAdd={add}
        testId={`${testId}-add-${key}`}
      />
    );

  const card = (id: string, topLevel: boolean) => {
    const node = nodeById.get(id);
    if (!node) return null;
    const info = infoOf(node.nodeType);
    const color = colorForNodeType(node.nodeType, info);
    const open = expandedId === id && !readOnly;
    const summary = summaryOf(
      node,
      info,
      (layout.toolsOf[id] ?? []).flatMap(t => nodeById.get(t) ?? []),
      graph.maxIterations,
      isAnsweringStep(graph, id),
      labels
    );
    return (
      <section
        className={`${styles.card} ${info ? '' : styles.cardUnknown}`}
        style={{ '--step-color': color } as React.CSSProperties}
        data-testid={`${testId}-step-${id}`}
      >
        <div className={styles.cardHeader}>
          <button
            type="button"
            className={styles.cardToggle}
            aria-expanded={open}
            aria-label={fill(open ? labels.collapse : labels.expand, {
              name: node.name,
            })}
            disabled={readOnly}
            onClick={() => setExpanded(open ? null : id)}
            data-testid={`${testId}-toggle-${id}`}
          >
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.cardText}>
              <span className={styles.cardTitle}>{node.name}</span>
              <span
                className={styles.cardSummary}
                data-testid={`${testId}-summary-${id}`}
              >
                {withTags(summary)}
              </span>
            </span>
            {!readOnly && (
              <Icon
                src={ICONS.ALT_ARROW_RIGHT}
                size={14}
                className={open ? styles.chevronOpen : styles.chevron}
              />
            )}
          </button>
          {!readOnly && (
            <span className={styles.cardActions}>
              {topLevel && (
                <>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={labels.moveUp}
                    title={labels.moveUp}
                    disabled={!canMoveStep(graph, id, 'up')}
                    onClick={() => onChange(moveStep(graph, id, 'up'))}
                    data-testid={`${testId}-up-${id}`}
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
                    disabled={!canMoveStep(graph, id, 'down')}
                    onClick={() => onChange(moveStep(graph, id, 'down'))}
                    data-testid={`${testId}-down-${id}`}
                  >
                    <Icon
                      src={ICONS.ALT_ARROW_LEFT}
                      size={14}
                      className={styles.down}
                    />
                  </button>
                </>
              )}
              <button
                type="button"
                className={styles.iconButton}
                aria-label={fill(labels.remove, { name: node.name })}
                title={fill(labels.remove, { name: node.name })}
                onClick={() => remove(id)}
                data-testid={`${testId}-remove-${id}`}
              >
                <Icon src={ICONS.TRASH} size={14} />
              </button>
            </span>
          )}
        </div>
        {open && (
          <div className={styles.cardBody}>
            {info?.kind === 'llm' ? (
              <LlmStepSettings
                key={id}
                graph={graph}
                id={id}
                onChange={onChange}
                instructions={instructions}
                settings={stepSettings(id, node, info)}
                readableKeys={readableKeys}
                stepName={stepName}
                colorOfType={colorOfType}
                labels={llmStepLabels}
                data-testid={`${testId}-llm-${id}`}
              />
            ) : (
              stepSettings(id, node, info)
            )}
          </div>
        )}
      </section>
    );
  };

  const stepSettings = (
    id: string,
    node: AgentGraphNode,
    info: NodeTypeInfo | undefined
  ) => (
    <AgentMaker
      key={id}
      data-testid={`${testId}-settings`}
      node={{
        id,
        name: node.name,
        nodeType: node.nodeType,
        config: node.config,
        conditional: conditionalOf(graph, id),
        isEntry: graph.entryPoint === id,
      }}
      configFields={settingsConfigFields(node.nodeType, nodeCatalog, info)}
      catalogEntry={settingsCatalogEntry(node.nodeType, nodeCatalog, info)}
      instructions={instructions.map(option => ({
        id: option.instructionId,
        name: option.name,
        version: option.latestVersion ?? 1,
        preview: option.preview,
      }))}
      vendors={vendors}
      getModelsForVendor={getModelsForVendor}
      conditionOptions={conditionOptions}
      onRename={name => onChange(renameStep(graph, id, name))}
      onConfigChange={config => onChange(setStepConfig(graph, id, config))}
      onConditionalChange={(conditional, renames) =>
        onChange(applyConditional(graph, id, conditional, renames))
      }
      onDeleteNode={() => remove(id)}
      onRequestCreateInstruction={onRequestCreateInstruction}
      showInputTemplate={info?.kind !== 'llm'}
    />
  );

  /** "If [Verdict] is approved"; the default route is just "Default". */
  const laneLabel = (row: RouteRow, label: string) =>
    label === DEFAULT_ROUTE_LABEL ? (
      labels.defaultRoute
    ) : (
      <>
        <span>{labels.routeIf}</span> {variableTag(row.conditionKey)}{' '}
        <span>{labels.routeIs}</span> <span>{label}</span>
      </>
    );

  const routeBlock = (row: RouteRow) => (
    <div className={styles.route} data-testid={`${testId}-route-${row.fromId}`}>
      <div className={styles.routeHeader}>
        <span>{labels.routeBy}</span>
        {variableTag(row.conditionKey, `${testId}-route-key-${row.fromId}`)}
      </div>
      <div className={styles.lanes}>
        {row.lanes.map(lane => (
          <div
            key={lane.label}
            className={styles.lane}
            data-testid={`${testId}-lane-${row.fromId}-${lane.label}`}
          >
            <div className={styles.laneLabel}>{laneLabel(row, lane.label)}</div>
            {!lane.jumpsTo &&
              addStep(
                { at: 'lane', fromId: row.fromId, label: lane.label },
                `lane-${row.fromId}-${lane.label}`
              )}
            {rowList(lane.rows, false)}
            <div className={styles.laneEnd}>
              {lane.jumpsTo
                ? fill(labels.laneGoesTo, {
                    name: nodeById.get(lane.jumpsTo)?.name ?? lane.jumpsTo,
                  })
                : lane.endsRun
                  ? labels.laneEnds
                  : labels.laneContinues}
            </div>
          </div>
        ))}
      </div>
      {!readOnly && row.conditionType === 'value' && (
        <div className={styles.routeFooter}>
          {newRouteFor === row.fromId ? (
            <form
              className={styles.newRoute}
              onSubmit={e => {
                e.preventDefault();
                onChange(addRoute(graph, row.fromId, newRouteName));
                setNewRouteFor(null);
                setNewRouteName('');
              }}
            >
              <input
                autoFocus
                className={styles.newRouteInput}
                value={newRouteName}
                placeholder={labels.newRoutePlaceholder}
                onChange={e => setNewRouteName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setNewRouteFor(null);
                }}
                data-testid={`${testId}-new-route-${row.fromId}`}
              />
              <PillButton
                label={labels.addRoute}
                size="sm"
                type="submit"
                className={styles.compactButton}
              />
            </form>
          ) : (
            <PillButton
              label={`+ ${labels.addRoute}`}
              className={styles.compactButton}
              variant="secondary"
              size="sm"
              onClick={() => setNewRouteFor(row.fromId)}
              data-testid={`${testId}-add-route-${row.fromId}`}
            />
          )}
        </div>
      )}
    </div>
  );

  const rowList = (rows: StepRow[], topLevel: boolean): React.ReactNode =>
    rows.map((row, index) => {
      if (row.kind === 'route') {
        const next = rows[index + 1];
        return (
          <React.Fragment key={`route-${row.fromId}`}>
            {routeBlock(row)}
            {row.mergeId &&
              next &&
              addStep(
                { at: 'afterRoute', fromId: row.fromId },
                `after-route-${row.fromId}`
              )}
          </React.Fragment>
        );
      }
      const next = rows[index + 1];
      const routesNext = next?.kind === 'route' && next.fromId === row.nodeId;
      return (
        <React.Fragment key={row.nodeId}>
          {card(row.nodeId, topLevel)}
          {!routesNext &&
            addStep({ at: 'after', nodeId: row.nodeId }, row.nodeId)}
        </React.Fragment>
      );
    });

  const lastRow = layout.rows[layout.rows.length - 1];
  const endsAfterRoute = lastRow?.kind === 'route';

  return (
    <div className={styles.steps} data-testid={testId}>
      <div className={styles.startRow}>
        <span className={styles.startPill}>{labels.start}</span>
        <span className={styles.rowText}>
          {labels.startText}{' '}
          <span className={styles.variableTag}>{labels.question}</span>
        </span>
      </div>
      {addStep({ at: 'start' }, 'start')}
      {rowList(layout.rows, true)}
      {endsAfterRoute && (
        <div className={styles.connector}>
          <span className={styles.line} aria-hidden="true" />
        </div>
      )}
      <div className={styles.endRow}>
        <span className={styles.endBadge}>{labels.end}</span>
        <span className={styles.rowText}>{labels.endText}</span>
      </div>
      {layout.unplaced.length > 0 && (
        <div className={styles.unplaced} data-testid={`${testId}-unplaced`}>
          <div className={styles.unplacedTitle}>{labels.notConnected}</div>
          <p className={styles.unplacedHint}>{labels.notConnectedHint}</p>
          {layout.unplaced.map(id => (
            <React.Fragment key={id}>{card(id, false)}</React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
