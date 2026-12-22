import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from './AgentSteps.module.scss';
import AgentMaker from '../AgentMakerWidget/AgentMaker';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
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
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import type {
  AgentGraph,
  AgentGraphNode,
  InstructionOption,
  NodeCatalogEntry,
  NodeTypeInfo,
} from '../GraphEditorWidget/types';
import {
  addRoute,
  buildSteps,
  conditionalOf,
  FLOW_NODE_TYPES,
  InsertPosition,
  insertStep,
  newStep,
  parseConfig,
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
import {
  isAnsweringStep,
  isToolOn,
  OwnToolOption,
  STEP_TOOLS,
} from './stepTools';
import { isRuleOn, WORKING_RULES } from './workingRules';
import { creativityOf, outputFieldsOf } from './outputContract';
import {
  blindOn,
  addBranch,
  canMoveAnyStep,
  chainsOf,
  FlowPlace,
  freshKey,
  insertIntoFlow,
  moveAnyStep,
  newFlow,
  flowsAround,
  placeOf,
  renameBlind,
  renamedKey,
  renameValue,
  removeAnyStep,
  runsOnItemModel,
  setFlowConfig,
  withJoin,
} from './flowModel';
import { validateAgentGraph } from '../GraphEditorWidget/validation';
import VariableTag, { BUILTIN_SOURCE, tagColorOf } from './VariableTag';
import Switch from '../../common/Switch/Switch';
import {
  KeyRename,
  parseTemplate,
  ReadableKey,
  ReadableKeys,
  sourceOf,
  variableLabel,
  withRenames,
  withInputName,
  laterValues,
} from './variables';
import NameInput from './NameInput';
import NumberInput from './NumberInput';
import TemplateField from './TemplateField';
import { isDesktopApp } from '../../../utils/desktopApp';
import { CODING_AGENTS } from '../GraphEditorWidget/nodeTypeInfo';
import {
  insertRouteStep,
  isRouteStep,
  pathsOf,
  ROUTE_NODE_TYPE,
  setRoutePaths,
} from './routeModel';
import RouteSettings, {
  DEFAULT_ROUTE_LABELS,
  RouteLabels,
  ruleText,
} from './RouteSettings';
import {
  approvalChoices,
  approvalOf,
  DEFAULT_APPROVAL_QUESTION,
  insertApprovalStep,
  setApproval,
} from './approvalModel';
import ApprovalSettings, {
  ApprovalLabels,
  DEFAULT_APPROVAL_LABELS,
} from './ApprovalSettings';
import { APPROVAL_NODE_TYPE } from '../GraphEditorWidget/types';
import type { HelperLibrary } from './helperLibrary';
import { Check } from 'lucide-react';
import { formatDuration } from '../ActivityPanel/activity.format';
import type { ActivityBranchRow } from '../ActivityPanel/activity.reduce';
import { AgentRun, RoundSpan, StepRun, stepRunsOf } from './stepRuns';
import RunOutput from './RunOutput';

export interface AgentStepsLabels {
  start: string;
  startText: string;
  question: string;
  /** The Start name's input, where the agent names the person's message. */
  inputName: string;
  end: string;
  endText: string;
  addStep: string;
  stepsGroup: string;
  flowGroup: string;
  flowSoon: string;
  routeBy: string;
  /** The route block of a Route step. */
  routePaths: string;
  /** A Route step's summary: its paths and Otherwise. */
  routeSummary: string;
  routeSummaryOne: string;
  routeIf: string;
  routeIs: string;
  innerStep: string;
  forEachOf: string;
  addVendor: string;
  addItem: string;
  itemPlaceholder: string;
  vendorPlaceholder: string;
  modelPlaceholder: string;
  addItemConfirm: string;
  /** Editing an item in place: its chip's name, and the form's button. */
  editItem: string;
  saveItem: string;
  cancel: string;
  removeItem: string;
  orList: string;
  pickList: string;
  useItems: string;
  forEachJoin: string;
  forEachJoinOne: string;
  forEachJoinList: string;
  /** The switch that adds a For each step's results shuffled, without vendor names. */
  forEachBlindSwitch: string;
  forEachBlindName: string;
  /** The name a For each step's results go under. */
  forEachSavesName: string;
  /** How a For each step names each branch while it runs. */
  forEachLabel: string;
  forEachLabelHint: string;
  forEachLabelPlaceholder: string;
  /** "Runs [5] at a time, up to [20] items". */
  forEachRuns: string;
  forEachAtATime: string;
  forEachItems: string;
  forEachItemsOne: string;
  forEachLimitsHint: string;
  /** "Needs a key for at least [n] vendors". */
  forEachKeyedVendors: string;
  forEachKeyedVendorsEnd: string;
  forEachKeyedVendorsEndOne: string;
  forEachKeyedVendorsHint: string;
  /** Human check: the name the person's reply goes under. */
  savesReplyAs: string;
  repeatUntil: string;
  loopIs: string;
  /** A Loop that exits when its list is empty: "… is empty". */
  loopIsEmpty: string;
  /** A Loop that exits when its value is true. */
  loopIsTrue: string;
  /** The choice of how a Loop's exit reads its value. */
  loopExitType: string;
  loopUpTo: string;
  loopPasses: string;
  loopPassesOne: string;
  branch: string;
  addBranch: string;
  parallelJoin: string;
  /** A For each over fixed items: "3 items · 2 steps inside". */
  items: string;
  oneItem: string;
  stepsInside: string;
  oneStepInside: string;
  listSummary: string;
  listSummaryOne: string;
  loopRepeatSummary: string;
  loopRepeatSummaryOne: string;
  loopTrueSummary: string;
  loopTrueSummaryOne: string;
  loopEmptySummary: string;
  loopEmptySummaryOne: string;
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
  /** The name field in an open step's header. */
  rename: string;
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
  /** A step with fields under Response. */
  formattedResponse: string;
  /** A step that runs on its For each item's model. */
  selectedModel: string;
  rounds: string;
  oneRound: string;
  memorySummary: string;
  memorySummaryOne: string;
  humanSummary: string;
  /** An Approval step: the step it shows, its question, and its rounds when it sends back. */
  approvalSummary: string;
  approvalSummaryOne: string;
  approvalSummaryNoRounds: string;
  approvalSummaryNoShow: string;
  /** How many of an LLM step's tools ask the person before each call. */
  asksFirst: string;
  oneAsksFirst: string;
  /** The lanes after an Approval step. */
  approvalAfter: string;
  approvalApproved: string;
  approvalChanges: string;
  approvalNotApproved: string;
  approvalNotApprovedNote: string;
  approvalBackTo: string;
  /** A Coding agent step: its CLI and workspace, and its model when it has one. */
  codingSummary: string;
  codingSummaryModel: string;
  codingSummaryNoWorkspace: string;
  codingPrompt: string;
  codingPromptPlaceholder: string;
  /** Where a Coding agent step's final answer goes. */
  savesAnswerAs: string;
  /** In place of the settings of a step that runs only in the Mac app, anywhere else. */
  desktopOnlyNote: string;
  toolsStepSummary: string;
  parallelSummary: string;
  parallelSummaryOne: string;
  forEachSummary: string;
  forEachSummaryOne: string;
  loopSummary: string;
  loopSummaryOne: string;
  unknownType: string;
  runRunning: string;
  /** A step the run is paused in, waiting for the person's answer. */
  runAsking: string;
  runStopped: string;
  runFailed: string;
  runRounds: string;
  runBranches: string;
  runBranchesRunning: string;
  runBranchesSummary: string;
  runBranchesSummaryOne: string;
  runRouted: string;
  /** A Route step's run: the path it took. */
  runTookPath: string;
  runWroteAnswer: string;
  /** Above a step's response in a run. */
  runResponse: string;
  /** Under an output the log has only the start of. */
  runOutputCut: string;
  runTaken: string;
  runNotTaken: string;
  runAnswered: string;
  runAnsweredSources: string;
  runAnsweredOneSource: string;
  runWaiting: string;
  runWaitingAnswer: string;
  runRound: string;
  runRoundSpan: string;
  runKind: Record<RoundSpan['kind'], string>;
  runWrapUp: string;
  runLastRound: string;
  runCallCount: string;
  runOneCall: string;
  runResults: string;
  runOneResult: string;
  runAnswerSources: string;
  runAnswerOneSource: string;
  runAnswerNoSources: string;
  runBetterQuery: string;
  runHitCap: string;
}

export const DEFAULT_AGENT_STEPS_LABELS: AgentStepsLabels = {
  start: 'START',
  startText: 'The person’s message becomes',
  question: 'Prompt',
  inputName: 'Name of the person’s message',
  end: 'END',
  endText: 'The response goes back to the chat',
  addStep: 'Add a step',
  stepsGroup: 'Steps',
  flowGroup: 'Flow',
  flowSoon: 'Coming soon',
  routeBy: 'Route by',
  routePaths: 'Paths',
  routeSummary: '{count} paths and Otherwise',
  routeSummaryOne: '1 path and Otherwise',
  routeIf: 'If',
  routeIs: 'is',
  innerStep: 'Step',
  forEachOf: 'For each of',
  addVendor: '+ Add vendor',
  addItem: '+ Add item',
  itemPlaceholder: 'An item',
  vendorPlaceholder: 'Vendor',
  modelPlaceholder: 'Model',
  addItemConfirm: 'Add',
  editItem: 'Edit {name}',
  saveItem: 'Save',
  cancel: 'Cancel',
  removeItem: 'Remove {name}',
  orList: 'or a list:',
  pickList: 'Pick a list…',
  useItems: 'Use a fixed list instead',
  forEachJoin: 'When all {count} finish, their results become',
  forEachJoinOne: 'When it finishes, its result becomes',
  forEachJoinList: 'When every item finishes, the results become',
  forEachBlindSwitch: 'Remove AI Vendor and Model attribution from responses',
  forEachBlindName: 'Name of the responses without attribution',
  forEachSavesName: 'Name of the results',
  forEachLabel: 'Each branch is named',
  forEachLabelHint:
    'How a branch is named while it runs. {item.vendor} and the item’s other fields are filled in. Empty: the item’s vendor and model, or its name.',
  forEachLabelPlaceholder: '{item.vendor} · {item.model}',
  forEachRuns: 'Runs',
  forEachAtATime: 'at a time, up to',
  forEachItems: 'items',
  forEachItemsOne: 'item',
  forEachLimitsHint:
    'How many items run side by side, from 1 to 10 (5 when empty), and the most items the list may have, from 1 to 100 (20 when empty). A longer list stops the run.',
  forEachKeyedVendors: 'Needs a key for at least',
  forEachKeyedVendorsEnd: 'vendors',
  forEachKeyedVendorsEndOne: 'vendor',
  forEachKeyedVendorsHint:
    'Items whose vendor has no key in the account are left out. With fewer left than this, from 1 to 10, the run stops before any call. Empty: every item runs.',
  savesReplyAs: 'Saves the reply as',
  repeatUntil: 'Repeat until',
  loopIs: 'is',
  loopIsEmpty: 'is empty',
  loopIsTrue: 'is true',
  loopExitType: 'How the value is checked',
  loopUpTo: 'up to',
  loopPasses: 'passes',
  loopPassesOne: 'pass',
  branch: 'Branch {n}',
  addBranch: '+ Add a branch',
  parallelJoin: 'When every branch finishes, these are ready:',
  items: '{count} items',
  oneItem: '1 item',
  stepsInside: '{count} steps inside',
  oneStepInside: '1 step inside',
  listSummary: 'Once per item of {list} · {steps} steps inside',
  listSummaryOne: 'Once per item of {list} · 1 step inside',
  loopRepeatSummary: 'Until {key} is {value} · up to {count} passes',
  loopRepeatSummaryOne: 'Until {key} is {value} · up to 1 pass',
  loopTrueSummary: 'Until {key} is true · up to {count} passes',
  loopTrueSummaryOne: 'Until {key} is true · up to 1 pass',
  loopEmptySummary: 'Until {key} is empty · up to {count} passes',
  loopEmptySummaryOne: 'Until {key} is empty · up to 1 pass',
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
  rename: 'Rename {name}',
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
  formattedResponse: 'Formatted Response',
  selectedModel: 'Selected Model',
  rounds: 'up to {count} rounds',
  oneRound: 'up to 1 round',
  memorySummary: '{core} core memories · recalls up to {recall} related',
  memorySummaryOne: '1 core memory · recalls up to {recall} related',
  humanSummary: 'Asks: {prompt}',
  approvalSummary: 'Shows {name} · asks “{question}” · up to {count} rounds',
  approvalSummaryOne: 'Shows {name} · asks “{question}” · up to 1 round',
  approvalSummaryNoRounds: 'Shows {name} · asks “{question}”',
  approvalSummaryNoShow: 'Pick the step whose response it shows',
  asksFirst: '{count} ask first',
  oneAsksFirst: '1 asks first',
  approvalAfter: 'After the answer',
  approvalApproved: 'Approved',
  approvalChanges: 'Ask for changes',
  approvalNotApproved: 'Not approved',
  approvalNotApprovedNote: '· rejected, no reply, or out of rounds',
  approvalBackTo: 'Back to {name} · while rounds are left',
  codingSummary: '{agent} in {workspace}',
  codingSummaryModel: '{agent} ({model}) in {workspace}',
  codingSummaryNoWorkspace: '{agent} · no workspace yet',
  codingPrompt: 'Prompt',
  codingPromptPlaceholder:
    'What the coding agent should do. Add variables for values from earlier steps.',
  savesAnswerAs: 'Saves its answer as',
  desktopOnlyNote: 'Runs only in the Mac app.',
  toolsStepSummary: 'Runs the tools the step before asked for',
  parallelSummary: '{count} branches side by side',
  parallelSummaryOne: '1 branch',
  forEachSummary: 'Once per item · {count} steps inside',
  forEachSummaryOne: 'Once per item · 1 step inside',
  loopSummary: 'Up to {count} passes',
  loopSummaryOne: 'Up to 1 pass',
  unknownType: 'Unknown step type: {type}',
  runRunning: 'running',
  runAsking: 'waiting for you',
  runStopped: 'stopped',
  runFailed: 'failed',
  runRounds: '{used} of {max} rounds',
  runBranches: '{done} of {count}',
  runBranchesRunning: '{done} of {count} done',
  runBranchesSummary: '{count} branches in parallel',
  runBranchesSummaryOne: '1 branch',
  runRouted: '{key} = {value}',
  runTookPath: 'Took: {path}',
  runWroteAnswer: 'Wrote the response',
  runResponse: 'Response',
  runOutputCut: 'The first {shown} of {chars} characters',
  runTaken: 'Taken',
  runNotTaken: 'Not taken',
  runAnswered: 'Answered',
  runAnsweredSources: 'Answered · {count} sources, {cited} cited',
  runAnsweredOneSource: 'Answered · 1 source, {cited} cited',
  runWaiting: 'Waiting',
  runWaitingAnswer: 'Waiting for the response',
  runRound: '{round} of {max}',
  runRoundSpan: '{first}–{last} of {max}',
  runKind: {
    search: 'Web search',
    knowledge: 'Knowledge',
    subagent: 'Helpers',
    plan: 'Plan',
    files: 'Files',
    other: 'Tools',
    answer: 'Response',
    thinking: 'Thinking',
  },
  runWrapUp: 'Told to wrap up',
  runLastRound: 'Last round · no tools',
  runCallCount: '{count} calls',
  runOneCall: '1 call',
  runResults: '{count} results',
  runOneResult: '1 result',
  runAnswerSources: '{count} sources, {cited} cited',
  runAnswerOneSource: '1 source, {cited} cited',
  runAnswerNoSources: 'answered',
  runBetterQuery: 'Round {round} searched again with a better query.',
  runHitCap:
    'Reached the round cap. The last round ran without tools and answered with what it had.',
};

export interface AgentStepsProps {
  graph: AgentGraph;
  onChange: (graph: AgentGraph) => void;
  /** A change applied to the agent as it is when it lands (a helper save). */
  onUpdate?: (change: (graph: AgentGraph) => AgentGraph) => void;
  /** Type infos merged over the library defaults (accent, kind, fields). */
  nodeTypes?: NodeTypeInfo[];
  nodeCatalog?: NodeCatalogEntry[];
  instructions?: InstructionOption[];
  vendors?: { id: string; label: string }[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  /** What "Add a step" offers; defaults to {@link DEFAULT_STEP_CHOICES}. */
  stepChoices?: StepChoice[];
  readOnly?: boolean;
  onRequestCreateInstruction?: () => void;
  /** Where a saved instruction is edited; adds a link that opens it in a new tab. */
  instructionEditHref?: (instructionId: string) => string;
  /** Reloads `instructions` (after one was edited elsewhere); adds a Refresh button. */
  onRefreshInstructions?: () => Promise<void> | void;
  /** The steps open for editing; omit to let the list keep its own. Opening one leaves the
   *  others open. */
  expandedIds?: string[];
  onExpandedChange?: (ids: string[]) => void;
  labels?: Partial<AgentStepsLabels>;
  llmStepLabels?: Partial<LlmStepLabels>;
  routeLabels?: Partial<RouteLabels>;
  approvalLabels?: Partial<ApprovalLabels>;
  /** The agent check's values per step (names and sources of the variables). */
  readableKeys?: ReadableKeys;
  /** The account's helper library, for the cards under an LLM step's Helpers switch. */
  helperLibrary?: HelperLibrary;
  /** The account's own tools, offered in an LLM step's Tools tab beside the built-in ones. */
  ownTools?: OwnToolOption[];
  /**
   * A test run to show on the steps: the steps that ran light up with their
   * time, a For each lists its branches, a route marks the way taken, and the
   * step that wrote the answer shows it.
   */
  run?: AgentRun | null;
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

/** The longest name the person's message takes. */
const INPUT_NAME_MAX = 40;

/** The agent with the person's message under `name`; the default name stores nothing. */
function renameInput(
  graph: AgentGraph,
  name: string,
  defaultName: string
): AgentGraph {
  const { inputName: _previous, ...rest } = graph;
  return name === defaultName ? rest : { ...rest, inputName: name };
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
  onItemModel: boolean,
  labels: AgentStepsLabels,
  nameOf: (stepId: string) => string = id => id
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
    const parts = [
      onItemModel
        ? labels.selectedModel
        : modelOf(config) || labels.platformDefault,
    ];
    const creativity = creativityOf(config.temperature);
    if (creativity === 'custom') {
      parts.push(
        fill(labels.customCreativity, { value: String(config.temperature) })
      );
    } else if (creativity !== 'default') {
      parts.push(labels.creativity[creativity]);
    }
    if (outputFieldsOf(config).length > 0) parts.push(labels.formattedResponse);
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
    const asked = toolCount(
      (Array.isArray(config.tools)
        ? [config.ask_before]
        : loopConfigs.map(c => c.ask_before)
      ).flatMap(list =>
        Array.isArray(list)
          ? list.filter((n): n is string => typeof n === 'string')
          : []
      )
    );
    if (tools > 0) {
      const toolsPart =
        tools === 1 ? labels.oneTool : fill(labels.tools, { count: tools });
      parts.push(
        asked > 0
          ? `${toolsPart}, ${
              asked === 1
                ? labels.oneAsksFirst
                : fill(labels.asksFirst, { count: asked })
            }`
          : toolsPart
      );
    } else if (hasToolLoop) parts.push(labels.toolsOn);
    // Library helpers on the step, plus legacy inline ones on its loop.
    const helperIds = Array.isArray(config.helperIds)
      ? new Set(config.helperIds.filter(id => typeof id === 'string')).size
      : 0;
    const helpers = helperIds + listed('subagents');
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
      parts.push(
        rounds === 1 ? labels.oneRound : fill(labels.rounds, { count: rounds })
      );
    }
    return parts.join(' · ');
  }
  switch (node.nodeType) {
    case ROUTE_NODE_TYPE: {
      const paths = pathsOf(node).length;
      return paths === 1
        ? labels.routeSummaryOne
        : fill(labels.routeSummary, { count: paths });
    }
    case 'MEMORY': {
      const core = Number(config.max_memories) || 20;
      return fill(core === 1 ? labels.memorySummaryOne : labels.memorySummary, {
        core,
        recall: Number(config.recall_top_k ?? 4),
      });
    }
    case APPROVAL_NODE_TYPE: {
      const approval = approvalOf(node);
      if (!approval.show) return labels.approvalSummaryNoShow;
      const values = {
        name: nameOf(approval.show),
        question: approval.question || 'Approve this?',
        count: approval.rounds,
      };
      return approval.sendBack
        ? fill(
            approval.rounds === 1
              ? labels.approvalSummaryOne
              : labels.approvalSummary,
            values
          )
        : fill(labels.approvalSummaryNoRounds, values);
    }
    case 'HUMAN_INPUT':
      return fill(labels.humanSummary, {
        prompt: typeof config.prompt === 'string' ? config.prompt : '',
      });
    case 'CODING_AGENT': {
      const agent =
        CODING_AGENTS.find(a => a.value === config.agent)?.label ??
        (typeof config.agent === 'string' ? config.agent : '');
      const workspace =
        typeof config.workspace === 'string' ? config.workspace.trim() : '';
      const model = typeof config.model === 'string' ? config.model.trim() : '';
      if (!workspace) return fill(labels.codingSummaryNoWorkspace, { agent });
      return model
        ? fill(labels.codingSummaryModel, { agent, model, workspace })
        : fill(labels.codingSummary, { agent, workspace });
    }
    case 'TOOL_EXECUTOR':
      return labels.toolsStepSummary;
    case 'PARALLEL': {
      const branches = count(config.branches);
      return branches === 1
        ? labels.parallelSummaryOne
        : fill(labels.parallelSummary, { count: branches });
    }
    case 'FOR_EACH': {
      const steps = count(config.steps);
      if (typeof config.itemsFrom === 'string' && config.itemsFrom) {
        return fill(steps === 1 ? labels.listSummaryOne : labels.listSummary, {
          list: `{${config.itemsFrom}}`,
          steps,
        });
      }
      if (!Array.isArray(config.items)) {
        return steps === 1
          ? labels.forEachSummaryOne
          : fill(labels.forEachSummary, { count: steps });
      }
      const items = config.items.length;
      return [
        items === 1 ? labels.oneItem : fill(labels.items, { count: items }),
        steps === 1
          ? labels.oneStepInside
          : fill(labels.stepsInside, { count: steps }),
      ].join(' · ');
    }
    case 'LOOP': {
      const exit = config.exit as Record<string, unknown> | undefined;
      const passes = Number(config.maxPasses);
      if (exit && typeof exit.key === 'string' && exit.key) {
        const [many, one] =
          exit.type === 'bool'
            ? [labels.loopTrueSummary, labels.loopTrueSummaryOne]
            : exit.type === 'list_empty'
              ? [labels.loopEmptySummary, labels.loopEmptySummaryOne]
              : [labels.loopRepeatSummary, labels.loopRepeatSummaryOne];
        return fill(passes === 1 ? one : many, {
          key: `{${exit.key}}`,
          value: Array.isArray(exit.value)
            ? exit.value.join(' / ')
            : String(exit.value ?? ''),
          count: passes || '?',
        });
      }
      return (passes || 1) === 1
        ? labels.loopSummaryOne
        : fill(labels.loopSummary, { count: passes });
    }
    default:
      return info.description ?? '';
  }
}

/** Where "Add a step" puts the new step: on the path, or inside a flow step. */
export type StepPosition = InsertPosition | ({ at: 'flow' } & FlowPlace);

interface AddStepProps {
  position: StepPosition;
  choices: StepChoice[];
  labels: AgentStepsLabels;
  onAdd: (position: StepPosition, choice: StepChoice) => void;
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

const exitText = (value: unknown) =>
  Array.isArray(value) ? value.join(', ') : String(value ?? '');

/**
 * A Loop's exit value: one value, or several separated by commas, written
 * back as a list (the runtime matches any of them). It keeps the text as
 * typed while it has focus, so a trailing comma isn't lost.
 */
function ExitValueInput({
  value,
  readOnly,
  onChange,
  testId,
}: {
  value: unknown;
  readOnly: boolean;
  onChange: (value: string | string[]) => void;
  testId: string;
}) {
  const external = exitText(value);
  const [text, setText] = useState(external);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(external);
  }, [external]);
  return (
    <input
      className={styles.inlineInput}
      value={text}
      readOnly={readOnly}
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        setText(external);
      }}
      onChange={e => {
        setText(e.target.value);
        const parts = e.target.value
          .split(',')
          .map(part => part.trim())
          .filter(Boolean);
        onChange(parts.length > 1 ? parts : (parts[0] ?? ''));
      }}
      data-testid={testId}
    />
  );
}

/**
 * An agent as a list of steps, top to bottom: Start, one card per step (a
 * title, its type's accent and a one-line summary; open it to edit), routes
 * as lanes after the step that routes, and End. "Add a step" sits between
 * rows. Every edit calls `onChange` with the whole graph.
 */
/** Whether a click on a step's header ends a text selection inside it: selecting its
 *  text doesn't open or close the step. */
const endsSelection = (header: HTMLElement) => {
  const selection = window.getSelection();
  return (
    !!selection &&
    !selection.isCollapsed &&
    header.contains(selection.anchorNode)
  );
};

export default function AgentSteps({
  graph,
  onChange,
  onUpdate,
  nodeTypes,
  nodeCatalog = [],
  instructions = [],
  vendors,
  getModelsForVendor,
  stepChoices = DEFAULT_STEP_CHOICES,
  readOnly = false,
  onRequestCreateInstruction,
  instructionEditHref,
  onRefreshInstructions,
  expandedIds: expandedProp,
  onExpandedChange,
  labels: labelsProp,
  llmStepLabels,
  routeLabels: routeLabelsProp,
  approvalLabels,
  readableKeys: checkedKeys,
  helperLibrary,
  ownTools,
  run,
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
  const kindOf = (nodeType: string) => infoOf(nodeType)?.kind;
  const layout = useMemo(() => buildSteps(graph), [graph]);
  const runs = useMemo(
    () => (run ? stepRunsOf(run, layout.toolsOf) : null),
    [run, layout.toolsOf]
  );
  const nodeById = useMemo(
    () => new Map(graph.nodes.map(n => [n.nodeId, n])),
    [graph.nodes]
  );
  // A renamed value reads by its new name before the next check names it.
  const [renames, setRenames] = useState<KeyRename[]>([]);
  useEffect(() => setRenames([]), [checkedKeys]);
  const readableKeys = useMemo(
    () => withRenames(checkedKeys, renames),
    [checkedKeys, renames]
  );
  const renamed = (from: string, to: string, label: string) => {
    if (from !== to || label) setRenames(r => [...r, { from, to, label }]);
  };
  /** Renames the value `from` after `label`, and every step that reads it. */
  const renameWritten = (from: string, label: string, base = graph) => {
    const key = renamedKey(base, from, label);
    if (key === from) return;
    change(renameValue(base, from, label));
    renamed(from, key, variableLabel(key, []));
  };
  const inputName = graph.inputName || labels.question;
  const keys = useMemo(
    () => withInputName(readableKeys, graph.inputName),
    [readableKeys, graph.inputName]
  );
  /** Every value the check names, for the tags' names and colours. */
  const knownValues = useMemo(() => {
    const all: ReadableKey[] = [];
    Object.values(keys ?? {}).forEach(values =>
      values.forEach(v => {
        if (!all.some(a => a.key === v.key)) all.push(v);
      })
    );
    return all;
  }, [keys]);
  const colorOfType = (nodeType: string) =>
    colorForNodeType(nodeType, infoOf(nodeType));
  const stepName = (stepId: string) => nodeById.get(stepId)?.name ?? stepId;
  const routeLabels = { ...DEFAULT_ROUTE_LABELS, ...routeLabelsProp };
  /**
   * What a Route step can check: the check's values there; before the check
   * has seen the step, what the step before it reads and writes.
   */
  const routeValues = (id: string): ReadableKey[] => {
    if (keys?.[id]) return keys[id];
    const before = parseEdgesJson(graph.edges).edges.find(
      e => e.to === id
    )?.from;
    if (!before)
      return graph.entryPoint === id
        ? knownValues.filter(v => v.sourceType === BUILTIN_SOURCE)
        : knownValues;
    const read = keys?.[before] ?? [];
    return [
      ...read,
      ...knownValues.filter(
        v => v.sourceStepId === before && !read.some(r => r.key === v.key)
      ),
    ];
  };
  /** A Route step's path by its rule ("Verdict is approved"), or Otherwise. */
  const routePathName = (id: string, label: string) => {
    if (label === DEFAULT_ROUTE_LABEL) return routeLabels.otherwise;
    const path = pathsOf(nodeById.get(id)).find(p => p.id === label);
    return path ? ruleText(path, routeValues(id), routeLabels) : label;
  };
  /** A Route step's lane: "If Verdict is approved", or Otherwise. */
  const routeLaneLabel = (id: string, label: string) =>
    label === DEFAULT_ROUTE_LABEL
      ? routeLabels.otherwise
      : `${routeLabels.ifLabel} ${routePathName(id, label)}`;
  /** The step whose config writes `key`, for a value the check hasn't named yet. */
  const writerOf = (key: string) =>
    graph.nodes.find(n => {
      const c = parseConfig(n);
      return (
        c.output_key === key ||
        c.saves === key ||
        outputFieldsOf(c).some(f => f.key === key)
      );
    });
  const variableTag = (key: string, tagTestId?: string) => {
    const source = sourceOf(key, knownValues);
    const writer = source ? undefined : writerOf(key.split('.')[0]);
    const sourceType = source?.sourceType ?? writer?.nodeType ?? BUILTIN_SOURCE;
    const sourceStep = source?.sourceStepId ?? writer?.nodeId;
    return (
      <VariableTag
        key={key}
        label={variableLabel(key, knownValues)}
        sourceType={sourceType}
        color={tagColorOf(sourceType, colorOfType)}
        title={sourceStep ? stepName(sourceStep) : undefined}
        data-testid={tagTestId}
      />
    );
  };
  /** An Approval step's settings, its question with the editor's variable tags. */
  const approvalSettings = (id: string, node: AgentGraphNode) => {
    const value = approvalOf(node);
    const choice = (n: AgentGraphNode) => ({ id: n.nodeId, name: n.name });
    const question = {
      ...DEFAULT_APPROVAL_LABELS,
      ...approvalLabels,
    }.question;
    const tag = (key: string) => (
      <VariableTag
        key={key}
        label={variableLabel(key, knownValues)}
        sourceType={APPROVAL_NODE_TYPE}
        color={colorOfType(APPROVAL_NODE_TYPE)}
        title={node.name}
      />
    );
    return (
      <ApprovalSettings
        value={value}
        onChange={next => change(setApproval(graph, id, next))}
        showChoices={approvalChoices(graph, id, kindOf, '').show.map(choice)}
        sendBackChoicesFor={show =>
          approvalChoices(graph, id, kindOf, show).sendBack.map(choice)
        }
        questionField={
          <TemplateField
            value={value.question}
            onChange={text =>
              change(setApproval(graph, id, { ...value, question: text }))
            }
            readable={keys?.[id] ?? null}
            later={keys?.[id] ? laterValues(id, keys) : []}
            inputName={graph.inputName}
            stepName={stepName}
            colorOfType={colorOfType}
            label={question}
            placeholder={DEFAULT_APPROVAL_QUESTION}
            aria-label={question}
            data-testid={`${testId}-approval-question-${id}`}
          />
        }
        saves={
          <>
            {tag('approved')}
            {tag('approval')}
          </>
        }
        readOnly={readOnly}
        labels={approvalLabels}
        data-testid={`${testId}-approval-settings-${id}`}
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
  const [ownExpanded, setOwnExpanded] = useState<string[]>([]);
  const expandedIds = expandedProp !== undefined ? expandedProp : ownExpanded;
  const setExpanded = (ids: string[]) => {
    setOwnExpanded(ids);
    onExpandedChange?.(ids);
  };
  /** Opens a step and the flow steps it sits in, so it shows. */
  const openStep = (id: string, inGraph: AgentGraph = graph) => {
    const opening = [...flowsAround(inGraph, id), id].filter(
      open => !expandedIds.includes(open)
    );
    if (opening.length) setExpanded([...expandedIds, ...opening]);
  };
  const closeStep = (id: string) => {
    if (expandedIds.includes(id))
      setExpanded(expandedIds.filter(open => open !== id));
  };
  const toggleStep = (id: string, open: boolean) =>
    open ? closeStep(id) : openStep(id);
  /** Saves the name typed in a step's header; a blank name puts the old one back. */
  const renameFrom = (id: string, input: HTMLInputElement) => {
    const name = input.value.trim();
    const current = nodeById.get(id)?.name ?? '';
    if (!name) input.value = current;
    else if (name !== current) change(renameStep(graph, id, name));
  };
  /** The item form of a For each step: a new item, or the one at `index` edited in place. */
  const [addingItem, setAddingItem] = useState<{
    flowId: string;
    index?: number;
    /** A vendor and a model, or a name. */
    mode: 'vendor' | 'text';
    vendor: string;
    model: string;
    text: string;
  } | null>(null);
  const [itemModels, setItemModels] = useState<string[]>([]);
  const [newRouteFor, setNewRouteFor] = useState<string | null>(null);
  const [newRouteName, setNewRouteName] = useState('');

  /** Every edit goes through here: a Parallel step's join follows its branches. */
  const joined = (next: AgentGraph) =>
    next.nodes
      .filter(n => n.nodeType === 'PARALLEL')
      .reduce((g, n) => withJoin(g, n.nodeId), next);
  const change = (next: AgentGraph) => onChange(joined(next));
  const update =
    onUpdate &&
    ((fn: (g: AgentGraph) => AgentGraph) => onUpdate(g => joined(fn(g))));

  const add = (position: StepPosition, choice: StepChoice) => {
    const names = graph.nodes.map(n => n.name);
    if (choice.nodeType === APPROVAL_NODE_TYPE) {
      if (position.at === 'flow') return;
      const made = insertApprovalStep(
        graph,
        uniqueStepName(choice.label, names),
        position,
        kindOf
      );
      change(made.graph);
      openStep(made.node.nodeId, made.graph);
      return;
    }
    if (choice.nodeType === ROUTE_NODE_TYPE) {
      if (position.at === 'flow') return;
      const made = insertRouteStep(
        graph,
        uniqueStepName(choice.label, names),
        position
      );
      change(made.graph);
      openStep(made.node.nodeId, made.graph);
      return;
    }
    if (FLOW_NODE_TYPES.includes(choice.nodeType)) {
      if (position.at === 'flow') return;
      const made = newFlow(
        graph,
        choice.nodeType,
        uniqueStepName(choice.label, names),
        labels.innerStep
      );
      const next = insertStep(made.graph, made.flow, position);
      change(next);
      openStep(made.flow.nodeId, next);
      return;
    }
    const info = infoOf(choice.nodeType);
    const config =
      position.at === 'flow' && info?.kind === 'llm'
        ? JSON.stringify({
            ...JSON.parse(info.defaultConfig ?? '{}'),
            output_key: freshKey(graph, 'result'),
          })
        : (info?.defaultConfig ?? '{}');
    const node = newStep(
      graph,
      choice.nodeType,
      uniqueStepName(choice.label, names),
      config
    );
    let next: AgentGraph;
    if (position.at === 'flow') {
      const { at: _at, ...place } = position;
      next = insertIntoFlow(graph, node, place);
    } else {
      next = insertStep(graph, node, position);
    }
    change(next);
    openStep(node.nodeId, next);
  };

  const remove = (id: string) => {
    closeStep(id);
    change(removeAnyStep(graph, id));
  };

  const issuesOf = useMemo(() => {
    const byNode = new Map<string, string[]>();
    validateAgentGraph(graph).forEach(issue => {
      if (!issue.nodeId) return;
      byNode.set(issue.nodeId, [
        ...(byNode.get(issue.nodeId) ?? []),
        issue.message,
      ]);
    });
    return (id: string) => byNode.get(id) ?? [];
  }, [graph]);

  const inDesktopApp = isDesktopApp();
  /** What "Add a step" offers here: a Mac-app-only step only in the Mac app. */
  const offeredChoices = stepChoices.filter(
    c => !c.desktopOnly || inDesktopApp
  );
  /** Steps a flow step may hold: LLM steps and Memory. */
  const innerChoices = offeredChoices.filter(
    c =>
      c.group === 'steps' &&
      c.nodeType !== 'HUMAN_INPUT' &&
      c.nodeType !== APPROVAL_NODE_TYPE &&
      !c.desktopOnly
  );

  const addStep = (position: StepPosition, key: string) =>
    readOnly ? (
      <div className={styles.connector}>
        <span className={styles.line} aria-hidden="true" />
      </div>
    ) : (
      <AddStep
        position={position}
        choices={position.at === 'flow' ? innerChoices : offeredChoices}
        labels={labels}
        onAdd={add}
        testId={`${testId}-add-${key}`}
      />
    );

  const card = (id: string, topLevel: boolean) => {
    const inFlow = Boolean(placeOf(graph, id));
    const node = nodeById.get(id);
    if (!node) return null;
    const info = infoOf(node.nodeType);
    const color = colorForNodeType(node.nodeType, info);
    // A Mac-app-only step can't be set up anywhere else; it shows its summary and a note.
    const locked = Boolean(info?.desktopOnly) && !inDesktopApp;
    const open = expandedIds.includes(id) && !readOnly && !locked;
    const ran = runs?.steps[id];
    const waiting = !!runs && !ran && runs.status === 'live';
    const summary = ran
      ? (runSummary(ran, id) ?? configSummary(node, info, id))
      : waiting
        ? labels.runWaiting
        : configSummary(node, info, id);
    return (
      <section
        className={`${styles.card} ${info ? '' : styles.cardUnknown} ${
          ran?.status === 'running' ? styles.cardRunning : ''
        } ${waiting ? styles.cardWaiting : ''}`}
        style={{ '--step-color': color } as React.CSSProperties}
        data-testid={`${testId}-step-${id}`}
        data-step-id={id}
        data-run={ran?.status ?? (waiting ? 'waiting' : undefined)}
      >
        <div className={styles.cardHeader}>
          <div
            className={styles.cardToggle}
            onClick={event => {
              if (
                !readOnly &&
                !locked &&
                !(event.target as HTMLElement).closest('button, input') &&
                !endsSelection(event.currentTarget)
              )
                toggleStep(id, open);
            }}
            data-testid={`${testId}-header-${id}`}
          >
            <span className={styles.dot} aria-hidden="true" />
            <span className={styles.cardText}>
              {open ? (
                <input
                  key={node.name}
                  className={styles.cardTitleInput}
                  defaultValue={node.name}
                  aria-label={fill(labels.rename, { name: node.name })}
                  onBlur={event => renameFrom(id, event.currentTarget)}
                  onKeyDown={event => {
                    if (event.key === 'Enter') event.currentTarget.blur();
                    if (event.key === 'Escape') {
                      event.currentTarget.value = node.name;
                      event.currentTarget.blur();
                    }
                  }}
                  data-testid={`${testId}-name-${id}`}
                />
              ) : (
                <span className={styles.cardTitle}>{node.name}</span>
              )}
              <span
                className={styles.cardSummary}
                data-testid={`${testId}-summary-${id}`}
              >
                {withTags(summary)}
              </span>
            </span>
            {ran && runChip(ran, id)}
            {!readOnly && !locked && (
              <button
                type="button"
                className={styles.chevronButton}
                aria-expanded={open}
                aria-label={fill(open ? labels.collapse : labels.expand, {
                  name: node.name,
                })}
                onClick={() => toggleStep(id, open)}
                data-testid={`${testId}-toggle-${id}`}
              >
                <Icon
                  src={ICONS.ALT_ARROW_RIGHT}
                  size={14}
                  className={open ? styles.chevronOpen : styles.chevron}
                />
              </button>
            )}
          </div>
          {!readOnly && (
            <span className={styles.cardActions}>
              {(topLevel || inFlow) && (
                <>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={labels.moveUp}
                    title={labels.moveUp}
                    disabled={!canMoveAnyStep(graph, id, 'up')}
                    onClick={() => change(moveAnyStep(graph, id, 'up'))}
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
                    disabled={!canMoveAnyStep(graph, id, 'down')}
                    onClick={() => change(moveAnyStep(graph, id, 'down'))}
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
        {locked && (
          <div
            className={styles.cardNote}
            data-testid={`${testId}-desktop-only-${id}`}
          >
            {labels.desktopOnlyNote}
          </div>
        )}
        {issuesOf(id).map(message => (
          <div
            key={message}
            className={styles.cardIssue}
            role="alert"
            data-testid={`${testId}-issue-${id}`}
          >
            {message}
          </div>
        ))}
        {FLOW_NODE_TYPES.includes(node.nodeType) &&
          (open || readOnly) &&
          flowBody(node)}
        {ran?.roundSpans && roundStrip(id, ran.roundSpans, ran.rounds?.max)}
        {ran?.answered && topLevel && answerBox(id)}
        {ran?.output && !ran.answered && (
          <RunOutput
            text={ran.output.text}
            chars={ran.output.chars}
            fields={outputFieldsOf(parseConfig(node))}
            labels={labels}
            data-testid={`${testId}-run-output-${id}`}
          />
        )}
        {open && (
          <div className={styles.cardBody}>
            {info?.kind === 'approval' ? (
              approvalSettings(id, node)
            ) : info?.kind === 'route' ? (
              <RouteSettings
                paths={pathsOf(node)}
                onPathsChange={paths => change(setRoutePaths(graph, id, paths))}
                known={routeValues(id)}
                tag={key => variableTag(key)}
                readOnly={readOnly}
                labels={routeLabels}
                data-testid={`${testId}-route-settings-${id}`}
              />
            ) : info?.kind === 'llm' ? (
              <LlmStepSettings
                key={id}
                graph={graph}
                id={id}
                onChange={change}
                onUpdate={update}
                instructions={instructions}
                settings={creativity =>
                  stepSettings(id, node, info, creativity)
                }
                readableKeys={keys}
                onRenamed={renamed}
                inputName={graph.inputName}
                helperLibrary={helperLibrary}
                ownTools={ownTools}
                getModelsForVendor={getModelsForVendor}
                stepName={stepName}
                colorOfType={colorOfType}
                labels={llmStepLabels}
                data-testid={`${testId}-llm-${id}`}
              />
            ) : info?.kind === 'coding' ? (
              <>
                <TemplateField
                  value={
                    typeof parseConfig(node).input_template === 'string'
                      ? (parseConfig(node).input_template as string)
                      : ''
                  }
                  onChange={text =>
                    change(
                      setStepConfig(
                        graph,
                        id,
                        JSON.stringify({
                          ...parseConfig(node),
                          input_template: text || undefined,
                        })
                      )
                    )
                  }
                  readable={keys?.[id] ?? null}
                  later={keys?.[id] ? laterValues(id, keys) : []}
                  inputName={graph.inputName}
                  stepName={stepName}
                  colorOfType={colorOfType}
                  label={labels.codingPrompt}
                  placeholder={labels.codingPromptPlaceholder}
                  aria-label={labels.codingPrompt}
                  data-testid={`${testId}-coding-prompt-${id}`}
                />
                {replyName(id, node, 'coding_result', labels.savesAnswerAs)}
                {stepSettings(id, node, info)}
              </>
            ) : (
              <>
                {info?.kind === 'human_input' &&
                  !readOnly &&
                  replyName(id, node)}
                {stepSettings(id, node, info)}
              </>
            )}
          </div>
        )}
      </section>
    );
  };

  const configSummary = (
    node: AgentGraphNode,
    info: NodeTypeInfo | undefined,
    id: string
  ) =>
    summaryOf(
      node,
      info,
      (layout.toolsOf[id] ?? []).flatMap(t => nodeById.get(t) ?? []),
      graph.maxIterations,
      isAnsweringStep(graph, id),
      runsOnItemModel(graph, id),
      labels,
      stepName
    );

  /** What a step that ran did, in place of its settings' summary. */
  const runSummary = (ran: StepRun, id: string): string | undefined => {
    if (ran.route && isRouteStep(nodeById.get(id)))
      return fill(labels.runTookPath, {
        path: routePathName(id, ran.route.value),
      });
    if (ran.branches) {
      const done = ran.branches.filter(b => b.status === 'done').length;
      return ran.status === 'running'
        ? fill(labels.runBranchesRunning, {
            done,
            count: ran.branches.length,
          })
        : ran.branches.length === 1
          ? labels.runBranchesSummaryOne
          : fill(labels.runBranchesSummary, { count: ran.branches.length });
    }
    if (ran.route)
      return fill(labels.runRouted, {
        key: ran.route.key,
        value: ran.route.value,
      });
    if (ran.answered) return labels.runWroteAnswer;
    return undefined;
  };

  /** "✓ 4 of 40 rounds · 9.6s", "✓ 2 of 2 · 6.7s", or the step running. */
  const runChip = (ran: StepRun, id: string) => {
    const parts: string[] = [];
    if (ran.branches)
      parts.push(
        fill(labels.runBranches, {
          done: ran.branches.filter(b => b.status === 'done').length,
          count: ran.branches.length,
        })
      );
    else if (ran.rounds && ran.rounds.used >= 2 && ran.rounds.max != null)
      parts.push(
        fill(labels.runRounds, {
          used: ran.rounds.used,
          max: ran.rounds.max,
        })
      );
    if (ran.status === 'running' && !ran.branches)
      parts.push(ran.waiting ? labels.runAsking : labels.runRunning);
    if (ran.status === 'stopped') parts.push(labels.runStopped);
    if (ran.status === 'failed') parts.push(labels.runFailed);
    const time = formatDuration(ran.durationMs);
    if (time) parts.push(time);
    return (
      <span
        className={`${styles.runChip} ${styles[`runChip-${ran.status}`] ?? ''}`}
        data-testid={`${testId}-run-${id}`}
      >
        {ran.status === 'running' ? (
          <span className={styles.runSpinner} aria-hidden="true" />
        ) : ran.status === 'done' ? (
          <Check size={12} strokeWidth={3} aria-hidden="true" />
        ) : null}
        {parts.join(' · ')}
      </span>
    );
  };

  /** The run's answer, under the step that wrote it. */
  const answerBox = (id: string) =>
    run?.answer ? (
      <div
        className={styles.runAnswer}
        data-testid={`${testId}-run-answer-${id}`}
      >
        {run.answer}
      </div>
    ) : null;

  /** A loop's rounds in a run, box by box: "1 of 40 · Knowledge · 2 results → …". */
  const roundStrip = (
    id: string,
    spans: RoundSpan[],
    max: number | null | undefined
  ) => {
    const of = (span: RoundSpan) =>
      span.first === span.last
        ? fill(labels.runRound, { round: span.first, max: max ?? '?' })
        : fill(labels.runRoundSpan, {
            first: span.first,
            last: span.last,
            max: max ?? '?',
          });
    const title = (span: RoundSpan) =>
      span.tags.includes('lastRound')
        ? labels.runLastRound
        : span.tags.includes('wrapUp')
          ? labels.runWrapUp
          : span.calls > 1 && span.first === span.last
            ? `${labels.runKind[span.kind]} ×${span.calls}`
            : labels.runKind[span.kind];
    const detail = (span: RoundSpan) => {
      if (span.kind === 'answer')
        return span.results > 0 && span.cited != null
          ? fill(
              span.results === 1
                ? labels.runAnswerOneSource
                : labels.runAnswerSources,
              { count: span.results, cited: span.cited }
            )
          : labels.runAnswerNoSources;
      if (span.kind === 'thinking') return '';
      const found = span.kind === 'search' || span.kind === 'knowledge';
      const calls =
        span.calls === 1
          ? labels.runOneCall
          : fill(labels.runCallCount, { count: span.calls });
      const results =
        span.results === 1
          ? labels.runOneResult
          : fill(labels.runResults, { count: span.results });
      const what = found
        ? span.first !== span.last
          ? `${calls} · ${results}`
          : results
        : calls;
      // A tagged box names the tag; its line says what the round did.
      return span.tags.includes('wrapUp') || span.tags.includes('lastRound')
        ? `${labels.runKind[span.kind]} · ${what}`
        : what;
    };
    const better = spans.find(span => span.tags.includes('betterQuery'));
    const capped = spans.some(span => span.tags.includes('lastRound'));
    return (
      <div className={styles.runRounds} data-testid={`${testId}-rounds-${id}`}>
        <div className={styles.runRoundRow}>
          {spans.map((span, i) => (
            <React.Fragment key={span.first}>
              {i > 0 && (
                <span className={styles.runRoundArrow} aria-hidden="true">
                  →
                </span>
              )}
              <div
                className={`${styles.runRound} ${
                  span.tags.includes('lastRound')
                    ? styles.runRoundLast
                    : span.tags.includes('wrapUp')
                      ? styles.runRoundWrapUp
                      : ''
                } ${span.status === 'running' ? styles.runRoundRunning : ''}`}
                data-testid={`${testId}-round-${id}-${span.first}`}
              >
                <span className={styles.runRoundHead}>
                  <span className={styles.runRoundOf}>{of(span)}</span>
                  <span className={styles.runRoundTitle}>{title(span)}</span>
                </span>
                <span className={styles.runRoundDetail}>{detail(span)}</span>
              </div>
            </React.Fragment>
          ))}
        </div>
        {(better || capped) && (
          <div className={styles.runRoundNote}>
            {[
              better && fill(labels.runBetterQuery, { round: better.first }),
              capped && labels.runHitCap,
            ]
              .filter(Boolean)
              .join(' ')}
          </div>
        )}
      </div>
    );
  };

  /** A For each step's branches in a run: one row per item, with its time. */
  const branchRows = (id: string, rows: ActivityBranchRow[]) => (
    <div
      className={styles.runBranches}
      data-testid={`${testId}-branches-${id}`}
    >
      {rows.map(row => (
        <div
          key={row.branch}
          className={`${styles.runBranch} ${
            row.status === 'running' ? styles.runBranchRunning : ''
          }`}
          data-testid={`${testId}-branch-${id}-${row.branch}`}
          data-status={row.status}
        >
          {row.status === 'running' ? (
            <span className={styles.runSpinner} aria-hidden="true" />
          ) : row.status === 'done' ? (
            <Check size={12} strokeWidth={3} aria-hidden="true" />
          ) : (
            <Icon src={ICONS.CLOSE} size={12} />
          )}
          <span className={styles.runBranchLabel}>{row.label}</span>
          {row.status !== 'done' && (
            <span className={styles.runBranchMeta}>
              {row.status === 'running'
                ? labels.runRunning
                : row.status === 'failed'
                  ? labels.runFailed
                  : labels.runStopped}
            </span>
          )}
          <span className={styles.runBranchMeta}>
            {formatDuration(row.durationMs)}
          </span>
        </div>
      ))}
    </div>
  );

  /** Human check: the name the person's reply goes under, renamed in place. */
  const replyName = (
    id: string,
    node: AgentGraphNode,
    defaultKey = 'human_response',
    label = labels.savesReplyAs
  ) => {
    const config = parseConfig(node);
    const key =
      typeof config.output_key === 'string' && config.output_key
        ? config.output_key
        : defaultKey;
    return (
      <div className={styles.joinLine}>
        <span>{label}</span>
        <NameInput
          value={variableLabel(key, knownValues)}
          onRename={name =>
            renameWritten(
              key,
              name,
              config.output_key
                ? graph
                : setStepConfig(
                    graph,
                    id,
                    JSON.stringify({ ...config, output_key: key })
                  )
            )
          }
          color={tagColorOf(node.nodeType, colorOfType)}
          aria-label={label}
          data-testid={`${testId}-reply-name-${id}`}
        />
      </div>
    );
  };

  /** A step's settings form; an LLM step's places `creativity` beside its model fields. */
  const stepSettings = (
    id: string,
    node: AgentGraphNode,
    info: NodeTypeInfo | undefined,
    creativity?: React.ReactNode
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
      configFields={settingsConfigFields(
        node.nodeType,
        nodeCatalog,
        info
      )?.filter(
        field => !(info?.kind === 'human_input' && field.key === 'output_key')
      )}
      catalogEntry={settingsCatalogEntry(node.nodeType, nodeCatalog, info)}
      instructions={instructions.map(option => ({
        id: option.instructionId,
        name: option.name,
        version: option.latestVersion ?? 1,
        preview: option.preview,
        text: option.text,
        versionTexts: option.versionTexts,
      }))}
      vendors={vendors}
      getModelsForVendor={getModelsForVendor}
      onRename={name => change(renameStep(graph, id, name))}
      onConfigChange={config => change(setStepConfig(graph, id, config))}
      onRequestCreateInstruction={onRequestCreateInstruction}
      instructionEditHref={instructionEditHref}
      onRefreshInstructions={onRefreshInstructions}
      showInputTemplate={info?.kind !== 'llm' && info?.kind !== 'coding'}
      showName={false}
      showOutputKey={info?.kind !== 'llm' && info?.kind !== 'coding'}
      modelFromItem={runsOnItemModel(graph, id)}
      modelFieldsLayout={creativity ? 'stacked' : 'inline'}
      modelFieldsExtra={creativity}
    />
  );

  /** A flow step's steps, indented on a dashed line, with "Add a step" between them. */
  const innerList = (flowId: string, chain: string[], branch?: number) => {
    const key = (i: number) =>
      `${flowId}${branch === undefined ? '' : `-${branch}`}-${i}`;
    return (
      <div className={styles.inner}>
        {addStep({ at: 'flow', flowId, branch, index: 0 }, `in-${key(0)}`)}
        {chain.map((stepId, i) => (
          <React.Fragment key={stepId}>
            {card(stepId, false)}
            {addStep(
              { at: 'flow', flowId, branch, index: i + 1 },
              `in-${key(i + 1)}`
            )}
          </React.Fragment>
        ))}
      </div>
    );
  };

  const vendorLabel = (id: string) =>
    vendors?.find(v => v.id === id)?.label ?? id;
  const itemLabel = (item: unknown) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const values = Object.entries(item as Record<string, unknown>).map(
        ([k, v]) => (k === 'vendor' ? vendorLabel(String(v)) : String(v))
      );
      return values.join(' · ');
    }
    return String(item);
  };

  /** An item that names a vendor and a model, edited with the vendor and model fields. */
  const isVendorItem = (item: unknown): item is Record<string, unknown> =>
    !!item &&
    typeof item === 'object' &&
    !Array.isArray(item) &&
    'vendor' in item &&
    'model' in item;
  /** An item edited by its name: a plain value, or an object with a name. */
  const nameOf = (item: unknown): string | null => {
    if (typeof item === 'string' || typeof item === 'number')
      return String(item);
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const name = (item as Record<string, unknown>).name;
      return typeof name === 'string' ? name : null;
    }
    return null;
  };
  const loadItemModels = (vendor: string) => {
    setItemModels([]);
    if (vendor && getModelsForVendor) {
      getModelsForVendor(vendor)
        .then(setItemModels)
        .catch(() => setItemModels([]));
    }
  };

  const forEachBody = (node: AgentGraphNode) => {
    const id = node.nodeId;
    const config = parseConfig(node);
    const items = Array.isArray(config.items) ? config.items : null;
    const from = typeof config.itemsFrom === 'string' ? config.itemsFrom : '';
    const saves = typeof config.saves === 'string' ? config.saves : '';
    const lists = (keys?.[id] ?? []).filter(
      v => v.sourceType !== BUILTIN_SOURCE && v.key !== 'item'
    );
    const adding = addingItem?.flowId === id ? addingItem : null;
    const flowRun = runs?.steps[id];
    const editable = (item: unknown) =>
      isVendorItem(item) || nameOf(item) !== null;
    const startEdit = (index: number) => {
      const item = (items ?? [])[index];
      if (isVendorItem(item)) {
        const vendor = String(item.vendor ?? '');
        setAddingItem({
          flowId: id,
          index,
          mode: 'vendor',
          vendor,
          model: String(item.model ?? ''),
          text: '',
        });
        loadItemModels(vendor);
      } else {
        setAddingItem({
          flowId: id,
          index,
          mode: 'text',
          vendor: '',
          model: '',
          text: nameOf(item) ?? '',
        });
      }
    };
    /** The item the form makes, keeping an edited item's other fields. */
    const itemOf = (form: NonNullable<typeof adding>, before: unknown) => {
      if (form.mode === 'vendor') {
        return {
          ...(isVendorItem(before) ? before : {}),
          vendor: form.vendor,
          model: form.model,
        };
      }
      const text = form.text.trim();
      if (typeof before === 'string') return text;
      if (typeof before === 'number')
        return Number.isFinite(Number(text)) ? Number(text) : text;
      return {
        ...(before && typeof before === 'object' ? before : {}),
        name: text,
      };
    };
    const saveItem = () => {
      if (!adding) return;
      if (
        adding.mode === 'vendor'
          ? !adding.vendor || !adding.model
          : !adding.text.trim()
      )
        return;
      const list = [...(items ?? [])];
      if (adding.index === undefined) list.push(itemOf(adding, undefined));
      else list[adding.index] = itemOf(adding, list[adding.index]);
      change(setFlowConfig(graph, id, { items: list, itemsFrom: undefined }));
      setAddingItem(null);
    };
    const numberSetting = (
      key: string,
      min: number,
      max: number,
      placeholder: string,
      label: string
    ) => (
      <NumberInput
        className={styles.capInput}
        value={
          typeof config[key] === 'number' ? (config[key] as number) : undefined
        }
        onChange={value => change(setFlowConfig(graph, id, { [key]: value }))}
        min={min}
        max={max}
        integer
        placeholder={placeholder}
        readOnly={readOnly}
        aria-label={label}
        data-testid={`${testId}-${key}-${id}`}
      />
    );
    const label = typeof config.label === 'string' ? config.label : '';
    const namesVendors =
      (items ?? []).some(isVendorItem) || config.minKeyedVendors !== undefined;
    const settingLines = (
      <>
        <div className={styles.flowLine} data-testid={`${testId}-label-${id}`}>
          <span className={styles.flowLabel}>{labels.forEachLabel}</span>
          <input
            className={`${styles.inlineInput} ${styles.templateInput}`}
            value={label}
            placeholder={labels.forEachLabelPlaceholder}
            readOnly={readOnly}
            aria-label={labels.forEachLabel}
            onChange={e =>
              change(
                setFlowConfig(graph, id, { label: e.target.value || undefined })
              )
            }
            data-testid={`${testId}-label-input-${id}`}
          />
          <InfoTip
            text={labels.forEachLabelHint}
            data-testid={`${testId}-label-info-${id}`}
          />
        </div>
        <div className={styles.flowLine} data-testid={`${testId}-limits-${id}`}>
          <span className={styles.flowLabel}>{labels.forEachRuns}</span>
          {numberSetting('maxParallel', 1, 10, '5', labels.forEachRuns)}
          <span className={styles.flowLabel}>{labels.forEachAtATime}</span>
          {numberSetting('maxItems', 1, 100, '20', labels.forEachItems)}
          <span className={styles.flowLabel}>
            {config.maxItems === 1
              ? labels.forEachItemsOne
              : labels.forEachItems}
          </span>
          <InfoTip
            text={labels.forEachLimitsHint}
            data-testid={`${testId}-limits-info-${id}`}
          />
        </div>
        {namesVendors && (
          <div
            className={styles.flowLine}
            data-testid={`${testId}-keyed-vendors-${id}`}
          >
            <span className={styles.flowLabel}>
              {labels.forEachKeyedVendors}
            </span>
            {numberSetting(
              'minKeyedVendors',
              1,
              10,
              '',
              labels.forEachKeyedVendors
            )}
            <span className={styles.flowLabel}>
              {config.minKeyedVendors === 1
                ? labels.forEachKeyedVendorsEndOne
                : labels.forEachKeyedVendorsEnd}
            </span>
            <InfoTip
              text={labels.forEachKeyedVendorsHint}
              data-testid={`${testId}-keyed-vendors-info-${id}`}
            />
          </div>
        )}
      </>
    );
    const joinLine = (
      <div className={styles.joinLine}>
        <span>
          {from
            ? labels.forEachJoinList
            : items?.length === 1
              ? labels.forEachJoinOne
              : fill(labels.forEachJoin, { count: (items ?? []).length })}
        </span>
        {saves &&
          (readOnly ? (
            variableTag(saves, `${testId}-saves-${id}`)
          ) : (
            <NameInput
              value={variableLabel(saves, knownValues)}
              onRename={name => renameWritten(saves, name)}
              color={tagColorOf('FOR_EACH', colorOfType)}
              aria-label={labels.forEachSavesName}
              data-testid={`${testId}-saves-${id}`}
            />
          ))}
      </div>
    );
    const blind = typeof config.blind === 'string' ? config.blind : '';
    const blindLabel = blind ? variableLabel(blind, knownValues) : '';
    const blindLine =
      readOnly && !blind ? null : (
        <div className={styles.joinLine} data-testid={`${testId}-blind-${id}`}>
          {!readOnly && (
            <Switch
              checked={!!blind}
              onChange={on =>
                change(
                  on
                    ? blindOn(graph, id)
                    : setFlowConfig(graph, id, { blind: undefined })
                )
              }
              label={labels.forEachBlindSwitch}
              data-testid={`${testId}-blind-switch-${id}`}
            />
          )}
          <span>{labels.forEachBlindSwitch}</span>
          {blind &&
            (readOnly ? (
              variableTag(blind, `${testId}-blind-name-${id}`)
            ) : (
              <NameInput
                value={blindLabel}
                onRename={name => {
                  const key = renamedKey(graph, blind, name, [`${blind}_key`]);
                  if (key === blind) return;
                  change(renameBlind(graph, id, name));
                  renamed(blind, key, variableLabel(key, []));
                  renamed(
                    `${blind}_key`,
                    `${key}_key`,
                    variableLabel(`${key}_key`, [])
                  );
                }}
                color={tagColorOf('FOR_EACH', colorOfType)}
                aria-label={labels.forEachBlindName}
                data-testid={`${testId}-blind-name-${id}`}
              />
            ))}
        </div>
      );
    if (flowRun?.branches)
      return (
        <>
          {branchRows(id, flowRun.branches)}
          {joinLine}
          {blindLine}
        </>
      );
    const itemForm = adding && (
      <form
        className={styles.flowLine}
        onSubmit={e => {
          e.preventDefault();
          saveItem();
        }}
        data-testid={`${testId}-item-form-${id}`}
      >
        {adding.mode === 'vendor' ? (
          <>
            {vendors?.length ? (
              <select
                className={styles.inlineSelect}
                value={adding.vendor}
                aria-label={labels.vendorPlaceholder}
                onChange={e => {
                  const vendor = e.target.value;
                  setAddingItem({ ...adding, vendor, model: '' });
                  loadItemModels(vendor);
                }}
                data-testid={`${testId}-item-vendor-${id}`}
              >
                <option value="">{labels.vendorPlaceholder}</option>
                {adding.vendor &&
                  !vendors.some(v => v.id === adding.vendor) && (
                    <option value={adding.vendor}>{adding.vendor}</option>
                  )}
                {vendors.map(v => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className={styles.inlineInput}
                value={adding.vendor}
                placeholder={labels.vendorPlaceholder}
                aria-label={labels.vendorPlaceholder}
                onChange={e =>
                  setAddingItem({ ...adding, vendor: e.target.value })
                }
                data-testid={`${testId}-item-vendor-${id}`}
              />
            )}
            {itemModels.length > 0 ? (
              <select
                className={styles.inlineSelect}
                value={adding.model}
                aria-label={labels.modelPlaceholder}
                onChange={e =>
                  setAddingItem({ ...adding, model: e.target.value })
                }
                data-testid={`${testId}-item-model-${id}`}
              >
                <option value="">{labels.modelPlaceholder}</option>
                {adding.model && !itemModels.includes(adding.model) && (
                  <option value={adding.model}>{adding.model}</option>
                )}
                {itemModels.map(m => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className={styles.inlineInput}
                value={adding.model}
                placeholder={labels.modelPlaceholder}
                aria-label={labels.modelPlaceholder}
                onChange={e =>
                  setAddingItem({ ...adding, model: e.target.value })
                }
                data-testid={`${testId}-item-model-${id}`}
              />
            )}
          </>
        ) : (
          <input
            autoFocus
            className={styles.inlineInput}
            value={adding.text}
            placeholder={labels.itemPlaceholder}
            aria-label={labels.itemPlaceholder}
            onChange={e => setAddingItem({ ...adding, text: e.target.value })}
            data-testid={`${testId}-item-text-${id}`}
          />
        )}
        <PillButton
          label={
            adding.index === undefined ? labels.addItemConfirm : labels.saveItem
          }
          size="sm"
          type="submit"
          className={styles.compactButton}
          disabled={
            adding.mode === 'vendor'
              ? !adding.vendor || !adding.model
              : !adding.text.trim()
          }
          data-testid={`${testId}-item-add-${id}`}
        />
        <PillButton
          label={labels.cancel}
          size="sm"
          variant="secondary"
          className={styles.compactButton}
          onClick={() => setAddingItem(null)}
          data-testid={`${testId}-item-cancel-${id}`}
        />
      </form>
    );
    return (
      <>
        <div className={styles.flowLine} data-testid={`${testId}-items-${id}`}>
          <span className={styles.flowLabel}>{labels.forEachOf}</span>
          {from ? (
            <>
              {variableTag(from)}
              {!readOnly && (
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() =>
                    change(
                      setFlowConfig(graph, id, {
                        itemsFrom: undefined,
                        items: [],
                      })
                    )
                  }
                >
                  {labels.useItems}
                </button>
              )}
            </>
          ) : (
            <>
              {(items ?? []).map((item, index) =>
                adding?.index === index ? (
                  // eslint-disable-next-line react/no-array-index-key
                  <React.Fragment key={index}>{itemForm}</React.Fragment>
                ) : (
                  <span
                    // eslint-disable-next-line react/no-array-index-key
                    key={index}
                    className={styles.itemChip}
                    data-testid={`${testId}-item-${id}-${index}`}
                  >
                    {!readOnly && editable(item) ? (
                      <button
                        type="button"
                        className={styles.itemEdit}
                        aria-label={fill(labels.editItem, {
                          name: itemLabel(item),
                        })}
                        title={fill(labels.editItem, {
                          name: itemLabel(item),
                        })}
                        onClick={() => startEdit(index)}
                        data-testid={`${testId}-item-edit-${id}-${index}`}
                      >
                        {itemLabel(item)}
                      </button>
                    ) : (
                      itemLabel(item)
                    )}
                    {!readOnly && (
                      <button
                        type="button"
                        className={styles.itemRemove}
                        aria-label={fill(labels.removeItem, {
                          name: itemLabel(item),
                        })}
                        onClick={() => {
                          change(
                            setFlowConfig(graph, id, {
                              items: (items ?? []).filter(
                                (_, i) => i !== index
                              ),
                            })
                          );
                          setAddingItem(null);
                        }}
                      >
                        ×
                      </button>
                    )}
                  </span>
                )
              )}
              {!readOnly && !adding && (
                <button
                  type="button"
                  className={styles.linkButton}
                  onClick={() => {
                    setItemModels([]);
                    setAddingItem({
                      flowId: id,
                      mode: vendors?.length ? 'vendor' : 'text',
                      vendor: '',
                      model: '',
                      text: '',
                    });
                  }}
                  data-testid={`${testId}-add-item-${id}`}
                >
                  {vendors?.length ? labels.addVendor : labels.addItem}
                </button>
              )}
              {!readOnly && lists.length > 0 && !adding && (
                <>
                  <span className={styles.flowLabel}>{labels.orList}</span>
                  <select
                    className={styles.inlineSelect}
                    value=""
                    onChange={e =>
                      change(
                        setFlowConfig(graph, id, {
                          itemsFrom: e.target.value,
                          items: undefined,
                        })
                      )
                    }
                    data-testid={`${testId}-items-from-${id}`}
                  >
                    <option value="" disabled>
                      {labels.pickList}
                    </option>
                    {lists.map(v => (
                      <option key={v.key} value={v.key}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </>
          )}
        </div>
        {adding?.index === undefined && itemForm}
        {settingLines}
        {innerList(id, chainsOf(node)[0] ?? [])}
        {joinLine}
        {blindLine}
      </>
    );
  };
  const loopBody = (node: AgentGraphNode) => {
    const id = node.nodeId;
    const config = parseConfig(node);
    const exit = (config.exit as Record<string, unknown> | undefined) ?? {};
    const keys = (chainsOf(node)[0] ?? [])
      .map(s => parseConfig(nodeById.get(s)).output_key)
      .filter((k): k is string => typeof k === 'string' && !!k);
    const exitKey = typeof exit.key === 'string' ? exit.key : '';
    /** The runtime's exit types, as the line reads them. */
    const exitTypes: Record<string, string> = {
      value: labels.loopIs,
      bool: labels.loopIsTrue,
      list_empty: labels.loopIsEmpty,
    };
    const exitType =
      typeof exit.type === 'string' && exit.type in exitTypes
        ? exit.type
        : 'value';
    const setExit = (patch: Record<string, unknown>) =>
      change(
        setFlowConfig(graph, id, {
          exit: { type: 'value', ...exit, ...patch },
        })
      );
    return (
      <>
        {innerList(id, chainsOf(node)[0] ?? [])}
        <div className={styles.flowLine} data-testid={`${testId}-loop-${id}`}>
          <span className={styles.flowLabel}>{labels.repeatUntil}</span>
          {readOnly ? (
            exitKey && variableTag(exitKey)
          ) : (
            <select
              className={styles.inlineSelect}
              value={exitKey}
              onChange={e => setExit({ key: e.target.value })}
              data-testid={`${testId}-loop-key-${id}`}
            >
              <option value="" disabled>
                {labels.pickList}
              </option>
              {Array.from(
                new Set([...keys, ...(exitKey ? [exitKey] : [])])
              ).map(k => (
                <option key={k} value={k}>
                  {variableLabel(k, knownValues)}
                </option>
              ))}
            </select>
          )}
          {readOnly ? (
            <span className={styles.flowLabel}>{exitTypes[exitType]}</span>
          ) : (
            <select
              className={styles.inlineSelect}
              value={exitType}
              aria-label={labels.loopExitType}
              onChange={e => setExit({ type: e.target.value })}
              data-testid={`${testId}-loop-type-${id}`}
            >
              {Object.entries(exitTypes).map(([type, label]) => (
                <option key={type} value={type}>
                  {label}
                </option>
              ))}
            </select>
          )}
          {/* Only a value exit compares a value; bool and list_empty ignore one. */}
          {exitType === 'value' && (
            <ExitValueInput
              value={exit.value}
              readOnly={readOnly}
              onChange={value => setExit({ value })}
              testId={`${testId}-loop-value-${id}`}
            />
          )}
          <span className={styles.flowLabel}>{labels.loopUpTo}</span>
          <input
            className={styles.capInput}
            type="number"
            min={1}
            max={10}
            value={typeof config.maxPasses === 'number' ? config.maxPasses : ''}
            readOnly={readOnly}
            onChange={e => {
              const value =
                e.target.value === ''
                  ? undefined
                  : Math.round(Number(e.target.value));
              change(setFlowConfig(graph, id, { maxPasses: value }));
            }}
            data-testid={`${testId}-loop-cap-${id}`}
          />
          <span className={styles.flowLabel}>
            {config.maxPasses === 1 ? labels.loopPassesOne : labels.loopPasses}
          </span>
        </div>
      </>
    );
  };

  const parallelBody = (node: AgentGraphNode) => {
    const id = node.nodeId;
    const config = parseConfig(node);
    const join = Array.isArray(config.join)
      ? config.join.filter((k): k is string => typeof k === 'string')
      : [];
    return (
      <>
        <div className={styles.lanes}>
          {chainsOf(node).map((chain, branch) => (
            <div
              // eslint-disable-next-line react/no-array-index-key
              key={branch}
              className={styles.lane}
              data-testid={`${testId}-branch-${id}-${branch}`}
            >
              <div className={styles.laneLabel}>
                {fill(labels.branch, { n: branch + 1 })}
              </div>
              {innerList(id, chain, branch)}
            </div>
          ))}
        </div>
        {!readOnly && (
          <div className={styles.flowLine}>
            <PillButton
              label={labels.addBranch}
              className={styles.compactButton}
              variant="secondary"
              size="sm"
              onClick={() => change(addBranch(graph, id, labels.innerStep))}
              data-testid={`${testId}-add-branch-${id}`}
            />
          </div>
        )}
        <div className={styles.joinLine}>
          <span>{labels.parallelJoin}</span>
          {join.map(k => variableTag(k))}
        </div>
      </>
    );
  };

  const flowBody = (node: AgentGraphNode) => (
    <div
      className={styles.flowBody}
      data-testid={`${testId}-flow-${node.nodeId}`}
    >
      {node.nodeType === 'FOR_EACH'
        ? forEachBody(node)
        : node.nodeType === 'LOOP'
          ? loopBody(node)
          : parallelBody(node)}
    </div>
  );

  const approvalLaneNames: Record<string, string> = {
    approved: labels.approvalApproved,
    changes: labels.approvalChanges,
    not_approved: labels.approvalNotApproved,
  };
  /** "If [Verdict] is approved"; the default route is just "Default". */
  const laneLabel = (row: RouteRow, label: string) =>
    row.conditionType === 'approval' ? (
      <>
        <span>{labels.routeIf}</span>{' '}
        <span className={styles.laneChip}>
          {approvalLaneNames[label] ?? label}
        </span>
        {label === 'not_approved' && (
          <span className={styles.laneNote}>
            {labels.approvalNotApprovedNote}
          </span>
        )}
      </>
    ) : row.conditionType === 'rules' ? (
      routeLaneLabel(row.fromId, label)
    ) : label === DEFAULT_ROUTE_LABEL ? (
      labels.defaultRoute
    ) : (
      <>
        <span>{labels.routeIf}</span> {variableTag(row.conditionKey)}{' '}
        <span>{labels.routeIs}</span> <span>{label}</span>
      </>
    );

  /** The lane a step's route took in the run, by its value (else Default). */
  const takenLane = (row: RouteRow): string | undefined => {
    const route = runs?.steps[row.fromId]?.route;
    if (!route) return undefined;
    return row.lanes.some(lane => lane.label === route.value)
      ? route.value
      : DEFAULT_ROUTE_LABEL;
  };

  const routeBlock = (row: RouteRow) => {
    const taken = takenLane(row);
    return (
      <div
        className={styles.route}
        data-testid={`${testId}-route-${row.fromId}`}
      >
        <div className={styles.routeHeader}>
          {row.conditionType === 'approval' ? (
            <span>{labels.approvalAfter}</span>
          ) : row.conditionType === 'rules' ? (
            <span>{labels.routePaths}</span>
          ) : (
            <>
              <span>{labels.routeBy}</span>
              {variableTag(
                row.conditionKey,
                `${testId}-route-key-${row.fromId}`
              )}
            </>
          )}
        </div>
        <div className={styles.lanes}>
          {row.lanes.map(lane => (
            <div
              key={lane.label}
              className={`${styles.lane} ${
                taken === undefined
                  ? ''
                  : taken === lane.label
                    ? styles.laneTaken
                    : styles.laneNotTaken
              }`}
              data-testid={`${testId}-lane-${row.fromId}-${lane.label}`}
              data-taken={
                taken === undefined ? undefined : String(taken === lane.label)
              }
            >
              <div className={styles.laneLabel}>
                {laneLabel(row, lane.label)}
                {taken !== undefined && (
                  <span className={styles.laneRun}>
                    {taken === lane.label
                      ? labels.runTaken
                      : labels.runNotTaken}
                  </span>
                )}
              </div>
              {!lane.jumpsTo &&
                addStep(
                  { at: 'lane', fromId: row.fromId, label: lane.label },
                  `lane-${row.fromId}-${lane.label}`
                )}
              {rowList(lane.rows, false)}
              <div className={styles.laneEnd}>
                {lane.jumpsTo
                  ? fill(
                      row.conditionType === 'approval' &&
                        lane.label === 'changes'
                        ? labels.approvalBackTo
                        : labels.laneGoesTo,
                      {
                        name: nodeById.get(lane.jumpsTo)?.name ?? lane.jumpsTo,
                      }
                    )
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
  };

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

  // A step inside a route's lane is too narrow for the answer: it shows above End.
  const answeredBy = Object.keys(runs?.steps ?? {}).find(
    id => runs?.steps[id].answered
  );
  const answerAtEnd =
    answeredBy !== undefined &&
    !layout.rows.some(row => row.kind === 'step' && row.nodeId === answeredBy);
  const lastRow = layout.rows[layout.rows.length - 1];
  const endsAfterRoute = lastRow?.kind === 'route';

  return (
    <div className={styles.steps} data-testid={testId}>
      <div className={styles.startRow}>
        <span className={styles.startPill}>{labels.start}</span>
        <span className={styles.rowText}>
          {labels.startText}{' '}
          {readOnly ? (
            <span
              className={styles.variableTag}
              data-testid={`${testId}-start-name`}
            >
              {inputName}
            </span>
          ) : (
            <NameInput
              value={inputName}
              maxLength={INPUT_NAME_MAX}
              onRename={name => {
                const single = name.replace(/\s+/g, ' ');
                if (single !== inputName)
                  onChange(renameInput(graph, single, labels.question));
              }}
              aria-label={labels.inputName}
              data-testid={`${testId}-start-name`}
            />
          )}
        </span>
      </div>
      {addStep({ at: 'start' }, 'start')}
      {rowList(layout.rows, true)}
      {endsAfterRoute && (
        <div className={styles.connector}>
          <span className={styles.line} aria-hidden="true" />
        </div>
      )}
      {answerAtEnd && answerBox(answeredBy!)}
      <div className={styles.endRow} data-testid={`${testId}-end`}>
        <span className={styles.endBadge}>{labels.end}</span>
        <span className={styles.rowText}>
          {runs?.status === 'live' ? labels.runWaitingAnswer : labels.endText}
        </span>
        {runs && runs.status !== 'live' && (
          <span
            className={`${styles.runChip} ${styles[`runChip-${runs.status}`] ?? ''}`}
            data-testid={`${testId}-run-end`}
          >
            {runs.status === 'done' && (
              <Check size={12} strokeWidth={3} aria-hidden="true" />
            )}
            {runs.status === 'done'
              ? runs.sources.found > 0 && runs.sources.cited != null
                ? fill(
                    runs.sources.found === 1
                      ? labels.runAnsweredOneSource
                      : labels.runAnsweredSources,
                    {
                      count: runs.sources.found,
                      cited: runs.sources.cited,
                    }
                  )
                : labels.runAnswered
              : runs.status === 'failed'
                ? labels.runFailed
                : labels.runStopped}
          </span>
        )}
      </div>
      {layout.unplaced.length > 0 && (
        <div className={styles.unplaced} data-testid={`${testId}-unplaced`}>
          <div className={styles.unplacedTitle}>
            {labels.notConnected}
            <InfoTip
              text={labels.notConnectedHint}
              data-testid={`${testId}-unplaced-info`}
            />
          </div>
          {layout.unplaced.map(id => (
            <React.Fragment key={id}>{card(id, false)}</React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
