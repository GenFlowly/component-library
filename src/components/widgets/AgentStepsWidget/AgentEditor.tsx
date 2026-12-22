import React, { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import styles from './AgentEditor.module.scss';
import AgentSteps, {
  AgentStepsLabels,
  DEFAULT_AGENT_STEPS_LABELS,
} from './AgentSteps';
import GraphEditor from '../GraphEditorWidget/GraphEditor';
import { PALETTE_DRAG_MIME } from '../GraphEditorWidget/NodePalette';
import {
  colorForNodeType,
  mergeNodeTypeInfos,
} from '../GraphEditorWidget/nodeTypeInfo';
import { validateAgentGraph } from '../GraphEditorWidget/validation';
import { APPROVAL_NODE_TYPE } from '../GraphEditorWidget/types';
import type {
  AgentGraph,
  ConditionOption,
  GraphEditorLabels,
  InstructionOption,
  NodeCatalogEntry,
  NodeTypeInfo,
} from '../GraphEditorWidget/types';
import ActionMenu, { ActionMenuItem } from '../../common/ActionMenu/ActionMenu';
import Chip from '../../common/Chip/Chip';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import MenuSearchField from '../../common/MenuSearchField/MenuSearchField';
import PillButton from '../../common/PillButton/PillButton';
import ResizableSidebar from '../../common/ResizableSidebar/ResizableSidebar';
import SidebarWidget from '../../common/SidebarWidget/SidebarWidget';
import StatusPill from '../../common/StatusPill/StatusPill';
import { ICONS } from '../../../constants/icons';
import {
  blankGraph,
  buildSteps,
  canonicalGraph,
  FLOW_NODE_TYPES,
  InsertPosition,
  insertStep,
  newStep,
} from './stepsModel';
import {
  DEFAULT_STEP_CHOICES,
  StepChoice,
  uniqueStepName,
} from './stepChoices';
import { isDesktopApp } from '../../../utils/desktopApp';
import { EditorDockContext } from './editorDock';
import type { AgentRun } from './stepRuns';
import AgentRunCompare, {
  AgentRunCompareLabels,
  CompareRun,
} from './AgentRunCompare';
import { flowsAround, newFlow } from './flowModel';
import { insertRouteStep, ROUTE_NODE_TYPE, withRouteSteps } from './routeModel';
import { insertApprovalStep } from './approvalModel';
import type { LlmStepLabels } from './LlmStepSettings';
import type { ReadableKeys } from './variables';
import type { HelperLibrary } from './helperLibrary';
import type { OwnToolOption } from './stepTools';
import AgentCodeView, { AgentCodeLabels } from './AgentCodeView';
import type { AgentSpecApi, SpecIssue } from './agentSpec';

export type AgentEditorView = 'steps' | 'graph' | 'code';

export interface AgentEditorLabels {
  newAgentName: string;
  steps: string;
  graph: string;
  code: string;
  import: string;
  export: string;
  valid: string;
  invalidOne: string;
  invalidCount: string;
  save: string;
  saving: string;
  agentCard: string;
  name: string;
  category: string;
  maxRounds: string;
  maxRoundsHelp: string;
  addStepCard: string;
  searchSteps: string;
  clearSearch: string;
  stepsGroup: string;
  flowGroup: string;
  savedGroup: string;
  flowSoon: string;
  noMatches: string;
  toolsNote: string;
  addStepTitle: string;
  addInsideRoute: string;
  codeSoonTitle: string;
  codeSoonBody: string;
  issuesTitle: string;
  collapseRail: string;
  expandRail: string;
  showingRun: string;
  hideRun: string;
  comparing: string;
  closeCompare: string;
  /** The versioned editor's button, in place of Save. */
  commit: string;
  committing: string;
  commitMessage: string;
  commitHint: string;
  cancel: string;
  /** No changes since the committed version. */
  versionCurrent: string;
  draftChanges: string;
  draftSaving: string;
  draftSaved: string;
  draftFailed: string;
  history: string;
  /** The menu that holds History, Import and Export when the bar is narrow. */
  moreActions: string;
}

export const DEFAULT_AGENT_EDITOR_LABELS: AgentEditorLabels = {
  newAgentName: 'New agent',
  steps: 'Steps',
  graph: 'Graph',
  code: 'Code',
  import: 'Import',
  export: 'Export',
  valid: 'Valid',
  invalidOne: '1 issue',
  invalidCount: '{count} issues',
  save: 'Save',
  saving: 'Saving…',
  agentCard: 'Agent',
  name: 'Name',
  category: 'Category',
  maxRounds: 'Max rounds',
  maxRoundsHelp:
    'The model sees its round count and wraps up 3 rounds before the cap.',
  addStepCard: 'Add a step',
  searchSteps: 'Search steps',
  clearSearch: 'Clear search',
  stepsGroup: 'Steps',
  flowGroup: 'Flow',
  savedGroup: 'Saved steps',
  flowSoon: 'Coming soon',
  noMatches: 'No steps match.',
  toolsNote: 'Tools aren’t a step. Turn them on inside any LLM Loop.',
  addStepTitle: 'Add at the end, or drag onto the graph',
  addInsideRoute: 'The routes never meet again: add the step inside a route.',
  codeSoonTitle: 'Coming soon',
  codeSoonBody: 'The agent as a spec you can read, copy and import.',
  issuesTitle: 'Fix these to save',
  collapseRail: 'Collapse sidebar',
  expandRail: 'Expand sidebar',
  showingRun: 'Showing {run}',
  hideRun: 'Hide {run}',
  comparing: 'Comparing {a} and {b}',
  closeCompare: 'Close the comparison',
  commit: 'Commit',
  committing: 'Committing…',
  commitMessage: 'What changed? (optional)',
  commitHint: 'Commit makes your draft v{version}, the version chats run.',
  cancel: 'Cancel',
  versionCurrent: 'v{version}',
  draftChanges: 'Draft · changes since v{version}',
  draftSaving: 'Saving draft…',
  draftSaved: 'Draft saved',
  draftFailed: 'Couldn’t save the draft',
  history: 'History',
  moreActions: 'More actions',
};

export interface AgentEditorProps {
  /** The stored agent; null starts a new one. */
  graph: AgentGraph | null;
  /** Crumbs before the agent's name, e.g. Agents › Conversation. */
  breadcrumbs?: { label: string; onClick?: () => void }[];
  category?: string;
  categoryOptions?: { value: string; label: string }[];
  onCategoryChange?: (value: string) => void;
  nodeTypes?: NodeTypeInfo[];
  /** Saved steps (presets), offered under the steps. */
  nodeCatalog?: NodeCatalogEntry[];
  instructions?: InstructionOption[];
  conditionOptions?: ConditionOption[];
  vendors?: { id: string; label: string }[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  stepChoices?: StepChoice[];
  readOnly?: boolean;
  saving?: boolean;
  /** A save the server refused. */
  errorMessage?: string | null;
  /** Called with the edited agent, the same from every view. */
  onSave: (graph: AgentGraph) => void;
  /**
   * Your saved draft, which the editor opens on; [graph] stays the committed
   * version that changes are counted against. A new object restarts the
   * editor on it (a restored version), so pass the same one while editing.
   */
  draft?: AgentGraph | null;
  /** The committed version; with [onCommit], the bar says it and whether you have changes. */
  version?: number;
  /** The version your draft started from, when it's older than [version]. */
  draftFrom?: number;
  /** How your draft's autosave is going. */
  draftStatus?: 'saving' | 'saved' | 'failed' | null;
  /** Makes Commit, with an optional message, replace Save: your changes become the next version. */
  onCommit?: (graph: AgentGraph, message: string) => void;
  committing?: boolean;
  /** Changes the editor doesn't hold (the category), which Commit also publishes. */
  otherChanges?: boolean;
  /** Adds a History button. */
  onShowHistory?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  /** Called with the agent as edited so far, saved or not, whenever it changes (and once at the start). */
  onDraftChange?: (graph: AgentGraph) => void;
  onRequestCreateInstruction?: () => void;
  /** Where a saved instruction is edited; adds a link that opens it in a new tab. */
  instructionEditHref?: (instructionId: string) => string;
  /** Reloads `instructions` (after one was edited elsewhere); adds a Refresh button. */
  onRefreshInstructions?: () => Promise<void> | void;
  /** Import and Export are disabled until these (or specApi) are given. */
  onImport?: () => void;
  onExport?: (graph: AgentGraph) => void;
  /** The spec endpoints: the Code view, Import of a file and Export of the saved agent. */
  specApi?: AgentSpecApi;
  codeLabels?: Partial<AgentCodeLabels>;
  /** @default 'steps' */
  defaultView?: AgentEditorView;
  /** Above the view, e.g. the note on a System agent. */
  banner?: ReactNode;
  labels?: Partial<AgentEditorLabels>;
  stepsLabels?: Partial<AgentStepsLabels>;
  llmStepLabels?: Partial<LlmStepLabels>;
  /** The saved agent's check: the values each step can read, for the variable tags. */
  readableKeys?: ReadableKeys;
  /** The account's helper library, for the cards under an LLM step's Helpers switch. */
  helperLibrary?: HelperLibrary;
  /**
   * The account's own tools (HTTP tools and MCP connectors' tools), offered in
   * an LLM step's Tools tab beside the built-in ones. A name on a step's list
   * that is neither built in nor here shows as not available.
   */
  ownTools?: OwnToolOption[];
  graphLabels?: Partial<GraphEditorLabels>;
  /** The Try it pane, at the top of the Steps view's right dock. */
  tryIt?: ReactNode;
  /** A step to open, scrolled into view, when the editor first shows. */
  initialStepId?: string | null;
  /** A test run the Steps view shows on its steps. */
  run?: AgentRun | null;
  /** The shown run's name ("Run 2"), for the bar's "Showing Run 2". */
  runName?: string;
  /** Stops showing the run on the steps. */
  onHideRun?: () => void;
  /** Two test runs side by side, step by step, in place of the steps. */
  compare?: {
    runs: [CompareRun, CompareRun];
    onClose: () => void;
    labels?: Partial<AgentRunCompareLabels>;
  } | null;
  'data-testid'?: string;
}

const RAIL_MIN_WIDTH = 224;
const RAIL_DEFAULT_WIDTH = 256;
const RAIL_MAX_WIDTH = 384;
const RAIL_WIDTH_STORAGE_KEY = 'agent-editor.rail-width';

/** Where a step added from the rail goes: after the last step, if the agent ends on one. */
function appendPosition(graph: AgentGraph): InsertPosition | null {
  const rows = buildSteps(graph).rows;
  const last = rows[rows.length - 1];
  if (!last) return { at: 'start' };
  return last.kind === 'step' ? { at: 'after', nodeId: last.nodeId } : null;
}

/**
 * The agent editor: one agent, three views of it. Steps (the default) lists
 * the steps top to bottom; Graph is the canvas; Code is the spec. Every view
 * edits the same draft, so switching never loses an edit, and Save sends that
 * draft whichever view is open. The rail holds the agent's name, category
 * and max rounds, and the steps to add.
 */
/** JSON with object keys sorted, so the same values in another order read the same. */
const sortedJson = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map(k => [k, (v as Record<string, unknown>)[k]])
        )
      : v
  );

/** A graph as the unsaved-changes check compares it: each step's config by its values, so
 *  a setting switched off and back on doesn't count as a change. */
const comparable = (graph: AgentGraph): string =>
  sortedJson({
    ...graph,
    nodes: graph.nodes.map(n => {
      try {
        return { ...n, config: JSON.parse(n.config) };
      } catch {
        return n;
      }
    }),
  });

export default function AgentEditor({
  graph,
  breadcrumbs = [],
  category,
  categoryOptions,
  onCategoryChange,
  nodeTypes,
  nodeCatalog = [],
  instructions = [],
  conditionOptions = [],
  vendors,
  getModelsForVendor,
  stepChoices = DEFAULT_STEP_CHOICES,
  readOnly = false,
  saving = false,
  errorMessage = null,
  onSave,
  draft: draftProp,
  version,
  draftFrom,
  draftStatus,
  onCommit,
  committing = false,
  otherChanges = false,
  onShowHistory,
  onDirtyChange,
  onDraftChange,
  onRequestCreateInstruction,
  instructionEditHref,
  onRefreshInstructions,
  onImport,
  onExport,
  specApi,
  codeLabels,
  defaultView = 'steps',
  banner,
  tryIt,
  initialStepId,
  run,
  runName,
  onHideRun,
  compare,
  labels: labelsProp,
  stepsLabels,
  llmStepLabels,
  readableKeys,
  helperLibrary,
  ownTools,
  graphLabels,
  'data-testid': testId = 'agent-editor',
}: AgentEditorProps): React.ReactElement {
  const labels = useMemo(
    () => ({ ...DEFAULT_AGENT_EDITOR_LABELS, ...labelsProp }),
    [labelsProp]
  );
  const typeInfos = useMemo(() => mergeNodeTypeInfos(nodeTypes), [nodeTypes]);
  const infoOf = (nodeType: string) =>
    typeInfos.find(info => info.nodeType === nodeType);

  // Routing a step did itself opens as a Route step after it; saving stores it.
  const baseline = useMemo(
    () =>
      canonicalGraph(withRouteSteps(graph ?? blankGraph(labels.newAgentName))),
    // A new name label must not reset a draft in progress.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [graph]
  );
  // A saved draft opens in place of the committed agent.
  const initial = useMemo(
    () => (draftProp ? canonicalGraph(withRouteSteps(draftProp)) : baseline),
    [draftProp, baseline]
  );
  const [commitOpen, setCommitOpen] = useState(false);
  const [commitMessage, setCommitMessage] = useState('');
  const [draft, setDraft] = useState(initial);
  const [canvasGraph, setCanvasGraph] = useState(initial);
  const [view, setView] = useState<AgentEditorView>(defaultView);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const editorRef = useRef<HTMLDivElement>(null);
  // initialStepId opens once, in the first graph that has it.
  const pendingStep = useRef(initialStepId ?? null);
  const [scrollTo, setScrollTo] = useState<string | null>(null);
  useEffect(() => {
    if (!scrollTo) return;
    setScrollTo(null);
    editorRef.current
      ?.querySelector(`[data-step-id="${scrollTo}"]`)
      ?.scrollIntoView?.({ block: 'start' });
  }, [scrollTo]);
  const [showIssues, setShowIssues] = useState(false);
  const [search, setSearch] = useState('');
  const [dock, setDock] = useState<HTMLElement | null>(null);
  const [codeIssues, setCodeIssues] = useState<SpecIssue[]>([]);
  const [importResult, setImportResult] = useState<{
    fileName: string;
    issues: SpecIssue[];
  } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // A Code view check can land after the editor is gone (a confirmed leave):
  // the person chose to drop their changes, so it changes nothing.
  const open = useRef(true);
  useEffect(
    () => () => {
      open.current = false;
    },
    []
  );

  useEffect(() => {
    setDraft(initial);
    setCanvasGraph(initial);
    // A reload (after a save) keeps open the steps it still has.
    const kept = (ids: string[]) =>
      ids.filter(id => initial.nodes.some(n => n.nodeId === id));
    const step = pendingStep.current;
    if (step && initial.nodes.some(n => n.nodeId === step)) {
      pendingStep.current = null;
      const opening = [...flowsAround(initial, step), step];
      setExpandedIds(ids => [
        ...kept(ids).filter(id => !opening.includes(id)),
        ...opening,
      ]);
      setScrollTo(step);
    } else {
      setExpandedIds(kept);
    }
  }, [initial]);

  const dirty = useMemo(
    () => comparable(draft) !== comparable(baseline),
    [draft, baseline]
  );
  const changed = dirty || otherChanges;
  useEffect(() => {
    if (committing) return;
    setCommitOpen(false);
    setCommitMessage('');
  }, [graph, committing]);
  const onDirtyChangeRef = useRef(onDirtyChange);
  onDirtyChangeRef.current = onDirtyChange;
  useEffect(() => {
    onDirtyChangeRef.current?.(dirty);
  }, [dirty]);
  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;
  useEffect(() => {
    onDraftChangeRef.current?.(draft);
  }, [draft]);

  const issues = useMemo(() => validateAgentGraph(draft), [draft]);
  // In Code the spec's own check counts: its text may be wrong while the agent is still the last valid one.
  const inCode = view === 'code' && !!specApi;
  const shownIssues = inCode ? codeIssues.length : issues.length;
  const valid = issues.length === 0 && (!inCode || codeIssues.length === 0);

  const switchView = (next: AgentEditorView) => {
    if (next === 'graph') setCanvasGraph(draft);
    if (next !== 'code') {
      setCodeIssues([]);
      setImportResult(null);
    }
    setView(next);
  };

  const importFile = async (file: File) => {
    if (!specApi) return;
    const result = await specApi.importFile(file);
    if (result && result.issues.length > 0) {
      setImportResult({ fileName: file.name, issues: result.issues });
      setView('code');
    }
  };

  const editSteps = (next: AgentGraph) => setDraft(canonicalGraph(next));

  const append = (nodeType: string, name: string, config: string) => {
    const position = appendPosition(draft);
    if (!position) return;
    const stepName = uniqueStepName(
      name,
      draft.nodes.map(n => n.name)
    );
    // A Route or Approval step comes with its routes, as "Add a step" adds it.
    const routing =
      nodeType === ROUTE_NODE_TYPE
        ? insertRouteStep(draft, stepName, position)
        : nodeType === APPROVAL_NODE_TYPE
          ? insertApprovalStep(
              draft,
              stepName,
              position,
              type => infoOf(type)?.kind
            )
          : null;
    if (routing) {
      const next = canonicalGraph(routing.graph);
      setDraft(next);
      if (view === 'graph') setCanvasGraph(next);
      setExpandedIds(ids => [
        ...ids.filter(id => id !== routing.node.nodeId),
        routing.node.nodeId,
      ]);
      return;
    }
    // A flow step comes with the steps it needs inside.
    const made = FLOW_NODE_TYPES.includes(nodeType)
      ? newFlow(
          draft,
          nodeType,
          stepName,
          stepsLabels?.innerStep ?? DEFAULT_AGENT_STEPS_LABELS.innerStep
        )
      : { graph: draft, flow: newStep(draft, nodeType, stepName, config) };
    const node = made.flow;
    const next = canonicalGraph(insertStep(made.graph, node, position));
    setDraft(next);
    if (view === 'graph') setCanvasGraph(next);
    const opening = [...flowsAround(next, node.nodeId), node.nodeId];
    setExpandedIds(ids => [
      ...ids.filter(id => !opening.includes(id)),
      ...opening,
    ]);
  };

  const query = search.trim().toLowerCase();
  const matches = (label: string, description = '') =>
    !query ||
    label.toLowerCase().includes(query) ||
    description.toLowerCase().includes(query);
  const canAppend = appendPosition(draft) !== null;

  const paletteItem = (
    key: string,
    nodeType: string,
    label: string,
    description: string,
    config: string,
    disabled: boolean,
    // A flow step needs its inner steps, which only a click builds (newFlow).
    canDrag = true
  ) => (
    <button
      key={key}
      type="button"
      className={styles.paletteItem}
      style={
        {
          '--step-color': colorForNodeType(nodeType, infoOf(nodeType)),
        } as React.CSSProperties
      }
      disabled={disabled || !canAppend}
      title={
        disabled
          ? labels.flowSoon
          : canAppend
            ? labels.addStepTitle
            : labels.addInsideRoute
      }
      draggable={canDrag && !disabled && view === 'graph'}
      onDragStart={e => {
        e.dataTransfer.setData(
          PALETTE_DRAG_MIME,
          JSON.stringify({ nodeType, label, defaultConfig: config })
        );
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => append(nodeType, label, config)}
      data-testid={`${testId}-palette-${key}`}
    >
      <span className={styles.paletteItemHead}>
        <span className={styles.paletteItemLabel}>
          {label}
          <InfoTip
            text={description}
            inButton
            data-testid={`${testId}-palette-${key}-info`}
          />
        </span>
        <span className={styles.paletteTypeCode}>{nodeType}</span>
      </span>
    </button>
  );

  // A step that runs only in the Mac app is offered only there.
  const offered = stepChoices.filter(c => !c.desktopOnly || isDesktopApp());
  const groups: [string, React.ReactNode[]][] = [
    [
      labels.stepsGroup,
      offered
        .filter(c => c.group === 'steps' && matches(c.label, c.description))
        .map(c =>
          paletteItem(
            c.nodeType,
            c.nodeType,
            c.label,
            c.description,
            infoOf(c.nodeType)?.defaultConfig ?? '{}',
            Boolean(c.disabled)
          )
        ),
    ],
    [
      labels.flowGroup,
      offered
        .filter(c => c.group === 'flow' && matches(c.label, c.description))
        .map(c =>
          paletteItem(
            c.nodeType,
            c.nodeType,
            c.label,
            c.description,
            infoOf(c.nodeType)?.defaultConfig ?? '{}',
            Boolean(c.disabled),
            false
          )
        ),
    ],
    [
      labels.savedGroup,
      nodeCatalog
        .filter(entry => matches(entry.label, entry.description))
        .map((entry, index) =>
          paletteItem(
            `saved-${index}`,
            entry.nodeType,
            entry.label,
            entry.description ?? '',
            entry.defaultConfig,
            false
          )
        ),
    ],
  ];
  const anyMatch = groups.some(([, items]) => items.length > 0);

  const canImport = !readOnly && (!!onImport || !!specApi);
  const canExport = !!onExport || !!specApi?.exportFile;
  const runImport = () => (specApi ? fileInput.current?.click() : onImport?.());
  const runExport = () =>
    specApi?.exportFile ? specApi.exportFile('yaml') : onExport?.(draft);
  const moreItems: ActionMenuItem[] = [
    ...(onShowHistory
      ? [
          {
            label: labels.history,
            onClick: () => onShowHistory(),
            testId: `${testId}-more-history`,
          },
        ]
      : []),
    ...(canImport
      ? [
          {
            label: labels.import,
            onClick: runImport,
            testId: `${testId}-more-import`,
          },
        ]
      : []),
    ...(canExport
      ? [
          {
            label: labels.export,
            onClick: runExport,
            testId: `${testId}-more-export`,
          },
        ]
      : []),
  ];

  const maxRoundsInput = (
    <input
      className={styles.fieldInput}
      type="number"
      min={1}
      max={100}
      value={draft.maxIterations}
      disabled={readOnly}
      onChange={e =>
        setDraft(d => ({ ...d, maxIterations: Number(e.target.value) }))
      }
      data-testid={`${testId}-max-rounds`}
    />
  );

  return (
    <div ref={editorRef} className={styles.editor} data-testid={testId}>
      <ResizableSidebar
        storageKey={RAIL_WIDTH_STORAGE_KEY}
        minWidth={RAIL_MIN_WIDTH}
        defaultWidth={RAIL_DEFAULT_WIDTH}
        maxWidth={RAIL_MAX_WIDTH}
        collapsible
        collapseLabel={labels.collapseRail}
        expandLabel={labels.expandRail}
        data-testid={`${testId}-rail`}
        handleTestId={`${testId}-rail-resize`}
        toggleTestId={`${testId}-rail-toggle`}
      >
        <SidebarWidget
          title={labels.agentCard}
          icon={ICONS.BRAIN}
          collapsible
          data-testid={`${testId}-agent-card`}
        >
          <div className={styles.fields}>
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{labels.name}</span>
              <input
                className={styles.fieldInput}
                value={draft.name}
                disabled={readOnly}
                onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
                data-testid={`${testId}-name`}
              />
            </label>
            {categoryOptions && category !== undefined && (
              <label className={styles.field}>
                <span className={styles.fieldLabel}>{labels.category}</span>
                <select
                  className={styles.fieldInput}
                  value={category}
                  onChange={e => onCategoryChange?.(e.target.value)}
                  data-testid={`${testId}-category`}
                >
                  {categoryOptions.map(option => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {labels.maxRounds}
                <InfoTip
                  text={labels.maxRoundsHelp}
                  data-testid={`${testId}-max-rounds-info`}
                />
              </span>
              {maxRoundsInput}
            </label>
          </div>
        </SidebarWidget>
        {!readOnly && (
          <SidebarWidget
            title={labels.addStepCard}
            collapsible
            data-testid={`${testId}-palette`}
          >
            <div className={styles.palette}>
              <MenuSearchField
                variant="sidebar"
                value={search}
                onChange={setSearch}
                placeholder={labels.searchSteps}
                clearLabel={labels.clearSearch}
                data-testid={`${testId}-palette-search`}
              />
              {!anyMatch && (
                <p className={styles.paletteEmpty}>{labels.noMatches}</p>
              )}
              {groups.map(([title, items]) =>
                items.length === 0 ? null : (
                  <div key={title} className={styles.paletteGroup}>
                    <div className={styles.paletteTitle}>
                      {title}
                      {title === labels.stepsGroup && (
                        <InfoTip
                          text={labels.toolsNote}
                          data-testid={`${testId}-tools-info`}
                        />
                      )}
                    </div>
                    {items}
                  </div>
                )
              )}
            </div>
          </SidebarWidget>
        )}
      </ResizableSidebar>

      <main className={styles.main}>
        <div className={styles.bar} data-testid={`${testId}-bar`}>
          <div className={styles.barStart}>
            <span className={styles.where}>
              {breadcrumbs.map(crumb => (
                <React.Fragment key={crumb.label}>
                  {crumb.onClick ? (
                    <button
                      type="button"
                      className={styles.crumbButton}
                      title={crumb.label}
                      onClick={crumb.onClick}
                    >
                      {crumb.label}
                    </button>
                  ) : (
                    <span className={styles.crumb} title={crumb.label}>
                      {crumb.label}
                    </span>
                  )}
                  <Icon
                    src={ICONS.ALT_ARROW_RIGHT}
                    size={12}
                    className={styles.separator}
                  />
                </React.Fragment>
              ))}
              <span className={styles.agentName} title={draft.name}>
                {draft.name}
              </span>
            </span>
            <div className={styles.views} role="group">
              {(['steps', 'graph', 'code'] as AgentEditorView[]).map(v => (
                <Chip
                  key={v}
                  label={labels[v]}
                  selected={view === v}
                  onClick={() => switchView(v)}
                  data-testid={`${testId}-view-${v}`}
                />
              ))}
            </div>
            {compare && view === 'steps' && (
              <span
                className={styles.showingRun}
                data-testid={`${testId}-comparing`}
              >
                <span className={styles.showingRunText}>
                  {labels.comparing
                    .replace('{a}', compare.runs[0].name)
                    .replace('{b}', compare.runs[1].name)}
                </span>
                <button
                  type="button"
                  className={styles.hideRun}
                  aria-label={labels.closeCompare}
                  title={labels.closeCompare}
                  onClick={compare.onClose}
                  data-testid={`${testId}-close-compare`}
                >
                  <Icon src={ICONS.CLOSE} size={10} />
                </button>
              </span>
            )}
            {!compare && run && runName && view === 'steps' && (
              <span
                className={styles.showingRun}
                data-testid={`${testId}-showing-run`}
              >
                <span className={styles.showingRunText}>
                  {labels.showingRun.replace('{run}', runName)}
                </span>
                {onHideRun && (
                  <button
                    type="button"
                    className={styles.hideRun}
                    aria-label={labels.hideRun.replace('{run}', runName)}
                    title={labels.hideRun.replace('{run}', runName)}
                    onClick={onHideRun}
                    data-testid={`${testId}-hide-run`}
                  >
                    <Icon src={ICONS.CLOSE} size={10} />
                  </button>
                )}
              </span>
            )}
          </div>
          <div className={styles.barEnd}>
            {onCommit && version !== undefined && (
              <span
                className={`${styles.versionStatus} ${changed ? styles.versionDraft : ''}`}
                data-testid={`${testId}-version`}
              >
                <span className={styles.versionText}>
                  {changed
                    ? labels.draftChanges.replace(
                        '{version}',
                        String(draftFrom ?? version)
                      )
                    : labels.versionCurrent.replace(
                        '{version}',
                        String(version)
                      )}
                </span>
                {draftStatus && (
                  <span
                    className={`${styles.draftStatus} ${draftStatus === 'saved' ? styles.draftSaved : ''} ${draftStatus === 'failed' ? styles.draftFailed : ''}`}
                    role={draftStatus === 'failed' ? 'alert' : undefined}
                    data-testid={`${testId}-draft-status`}
                  >
                    {draftStatus === 'saving'
                      ? labels.draftSaving
                      : draftStatus === 'saved'
                        ? labels.draftSaved
                        : labels.draftFailed}
                  </span>
                )}
              </span>
            )}
            <div className={styles.actions}>
              {onShowHistory && (
                <PillButton
                  label={labels.history}
                  className={`${styles.barButton} ${styles.wideOnly}`}
                  variant="secondary"
                  size="sm"
                  onClick={onShowHistory}
                  data-testid={`${testId}-history`}
                />
              )}
              {!readOnly && (
                <PillButton
                  label={labels.import}
                  className={`${styles.barButton} ${styles.wideOnly}`}
                  variant="secondary"
                  size="sm"
                  disabled={!canImport}
                  onClick={runImport}
                  data-testid={`${testId}-import`}
                />
              )}
              <PillButton
                label={labels.export}
                className={`${styles.barButton} ${styles.wideOnly}`}
                variant="secondary"
                size="sm"
                disabled={!canExport}
                onClick={runExport}
                data-testid={`${testId}-export`}
              />
              {moreItems.length > 0 && (
                <div className={styles.more}>
                  <ActionMenu
                    label={labels.moreActions}
                    items={moreItems}
                    data-testid={`${testId}-more`}
                    menuTestId={`${testId}-more-menu`}
                  />
                </div>
              )}
              {specApi && (
                <input
                  ref={fileInput}
                  type="file"
                  accept=".yaml,.yml,.json,application/json,application/yaml,text/yaml"
                  hidden
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) importFile(file);
                  }}
                  data-testid={`${testId}-import-file`}
                />
              )}
              {!readOnly && (
                <>
                  <button
                    type="button"
                    className={styles.validity}
                    aria-expanded={valid ? undefined : showIssues}
                    disabled={valid}
                    onClick={() => setShowIssues(s => !s)}
                    data-testid={`${testId}-status`}
                  >
                    <StatusPill kind={valid ? 'ok' : 'warn'}>
                      {valid
                        ? labels.valid
                        : shownIssues === 1
                          ? labels.invalidOne
                          : labels.invalidCount.replace(
                              '{count}',
                              String(shownIssues)
                            )}
                    </StatusPill>
                  </button>
                  <span className={styles.divider} aria-hidden="true" />
                  {onCommit ? (
                    <PillButton
                      label={committing ? labels.committing : labels.commit}
                      className={styles.barButton}
                      size="sm"
                      disabled={!changed || !valid || committing}
                      onClick={() => setCommitOpen(open => !open)}
                      aria-expanded={commitOpen}
                      data-testid={`${testId}-commit`}
                    />
                  ) : (
                    <PillButton
                      label={saving ? labels.saving : labels.save}
                      className={styles.barButton}
                      size="sm"
                      disabled={!dirty || !valid || saving}
                      onClick={() => onSave(draft)}
                      data-testid={`${testId}-save`}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {onCommit && commitOpen && changed && (
          <form
            className={styles.commitPanel}
            onSubmit={e => {
              e.preventDefault();
              onCommit(draft, commitMessage.trim());
            }}
            data-testid={`${testId}-commit-panel`}
          >
            <input
              className={styles.commitInput}
              value={commitMessage}
              placeholder={labels.commitMessage}
              aria-label={labels.commitMessage}
              maxLength={500}
              autoFocus
              disabled={committing}
              onChange={e => setCommitMessage(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') setCommitOpen(false);
              }}
              data-testid={`${testId}-commit-message`}
            />
            <span className={styles.commitHint}>
              {labels.commitHint.replace(
                '{version}',
                String((version ?? 0) + 1)
              )}
            </span>
            <span className={styles.commitButtons}>
              <PillButton
                label={labels.cancel}
                className={styles.barButton}
                variant="secondary"
                size="sm"
                type="button"
                disabled={committing}
                onClick={() => setCommitOpen(false)}
                data-testid={`${testId}-commit-cancel`}
              />
              <PillButton
                label={committing ? labels.committing : labels.commit}
                className={styles.barButton}
                size="sm"
                type="submit"
                disabled={committing || !valid}
                data-testid={`${testId}-commit-confirm`}
              />
            </span>
          </form>
        )}
        {banner}
        {errorMessage && (
          <div
            className={styles.error}
            role="alert"
            data-testid={`${testId}-error`}
          >
            {errorMessage}
          </div>
        )}
        {showIssues && !valid && view !== 'graph' && !inCode && (
          <div className={styles.issues} data-testid={`${testId}-issues`}>
            <div className={styles.issuesTitle}>{labels.issuesTitle}</div>
            <ul className={styles.issuesList}>
              {issues.map(issue => (
                <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}

        {view === 'steps' && compare && (
          <div className={styles.stepsBody}>
            <AgentRunCompare
              graph={draft}
              runs={compare.runs}
              labels={compare.labels}
              data-testid={`${testId}-compare`}
            />
          </div>
        )}
        {view === 'steps' && !compare && (
          <div className={styles.stepsBody}>
            <EditorDockContext.Provider value={dock}>
              <AgentSteps
                graph={draft}
                onChange={editSteps}
                onUpdate={change => setDraft(d => canonicalGraph(change(d)))}
                nodeTypes={nodeTypes}
                nodeCatalog={nodeCatalog}
                instructions={instructions}
                vendors={vendors}
                getModelsForVendor={getModelsForVendor}
                stepChoices={stepChoices}
                readOnly={readOnly}
                onRequestCreateInstruction={onRequestCreateInstruction}
                instructionEditHref={instructionEditHref}
                onRefreshInstructions={onRefreshInstructions}
                expandedIds={expandedIds}
                onExpandedChange={setExpandedIds}
                labels={stepsLabels}
                llmStepLabels={llmStepLabels}
                readableKeys={readableKeys}
                helperLibrary={helperLibrary}
                ownTools={ownTools}
                run={run}
                data-testid={`${testId}-steps`}
              />
            </EditorDockContext.Provider>
          </div>
        )}
        {view === 'graph' && (
          <div className={styles.graphBody}>
            <GraphEditor
              embedded
              graph={canvasGraph}
              nodeCatalog={nodeCatalog}
              nodeTypes={nodeTypes}
              instructions={instructions}
              conditionOptions={conditionOptions}
              vendors={vendors}
              getModelsForVendor={getModelsForVendor}
              readOnly={readOnly}
              readableKeys={readableKeys}
              saving={saving}
              onSave={onSave}
              onChange={next =>
                setDraft(d => ({
                  ...next,
                  name: d.name,
                  maxIterations: d.maxIterations,
                  inputName: d.inputName,
                }))
              }
              onRequestCreateInstruction={onRequestCreateInstruction}
              instructionEditHref={instructionEditHref}
              onRefreshInstructions={onRefreshInstructions}
              labels={graphLabels}
              data-testid={`${testId}-graph`}
            />
          </div>
        )}
        {view === 'code' && specApi && (
          <div className={styles.codeEditorBody}>
            <EditorDockContext.Provider value={dock}>
              <AgentCodeView
                draft={draft}
                category={category}
                source={initial}
                api={specApi}
                readOnly={readOnly}
                onGraph={(next, nextCategory) => {
                  if (!open.current) return;
                  const graph = canonicalGraph(next);
                  setDraft(graph);
                  // A check can land after the switch to Graph: the canvas shows it.
                  setCanvasGraph(graph);
                  if (nextCategory && category && nextCategory !== category) {
                    onCategoryChange?.(nextCategory);
                  }
                }}
                onIssues={setCodeIssues}
                onImport={
                  readOnly ? undefined : () => fileInput.current?.click()
                }
                importResult={importResult}
                labels={codeLabels}
                data-testid={`${testId}-code`}
              />
            </EditorDockContext.Provider>
          </div>
        )}
        {view === 'code' && !specApi && (
          <div className={styles.codeBody} data-testid={`${testId}-code`}>
            <div className={styles.codeSoon}>
              <span className={styles.codeSoonTitle}>
                {labels.codeSoonTitle}
              </span>
              <span className={styles.codeSoonBody}>{labels.codeSoonBody}</span>
            </div>
          </div>
        )}
      </main>
      {(view === 'steps' || (view === 'code' && specApi)) && (
        <aside
          ref={setDock}
          className={view === 'code' ? styles.codeDock : styles.dock}
          data-testid={`${testId}-dock`}
        >
          {view === 'steps' && tryIt}
        </aside>
      )}
    </div>
  );
}
