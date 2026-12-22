import React, {
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import styles from './LlmStepSettings.module.scss';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import { InputSelectWithHint } from '../../common/InputSelectWithHint/InputSelectWithHint';
import { Grid, GridCol } from '../../common/Grid/Grid';
import PillButton from '../../common/PillButton/PillButton';
import Switch from '../../common/Switch/Switch';
import { ICONS } from '../../../constants/icons';
import type { AgentGraph, InstructionOption } from '../GraphEditorWidget/types';
import { parseConfig, setStepConfig } from './stepsModel';
import {
  keysInUse,
  renamedKey,
  renameKeyReferences,
  renameValue,
  runsOnItemModel,
} from './flowModel';
import {
  askBeforeNames,
  callsTools,
  canAskBefore,
  harnessPromptOf,
  isAskedBefore,
  setAskBefore,
  setAskBeforeNames,
  isAnsweringStep,
  isInFlow,
  isToolOn,
  OwnToolOption,
  ownToolGroups,
  searchesPerTurn,
  setHarnessPrompt,
  setSearchesPerTurn,
  setSimilarityThreshold,
  setStepTool,
  setToolLimit,
  setToolNames,
  similarityThreshold,
  stepCanAsk,
  StepTool,
  stepToolNames,
  stepToolsSource,
  STEP_TOOLS,
  toolLimit,
  TOOL_LIMITS,
  toolUnavailable,
  ToolUnavailable,
  unavailableToolNames,
} from './stepTools';
import { canAnswer, makeAnsweringStep } from './answeringStep';
import {
  dropRulesOf,
  HARNESS_OPENING,
  isRuleOn,
  recommendedRules,
  RULE_COLUMNS,
  RuleGroup,
  ruleTextParts,
  setRule,
  ToolId,
  WORKING_RULES,
} from './workingRules';
import { EditorDockContext } from './editorDock';
import { includesHistory, previewOf } from './promptPreview';
import OutputFieldsEditor, { FieldRename } from './OutputFieldsEditor';
import NameInput from './NameInput';
import NumberInput from './NumberInput';
import HelperCards, {
  DEFAULT_HELPER_LABELS,
  HelperLabels,
} from './HelperCards';
import { HelperLibrary, setHelperIds } from './helperLibrary';
import TemplateField from './TemplateField';
import { laterValues, ReadableKeys, variableLabel } from './variables';
import {
  creativityOf,
  CREATIVITY_PRESETS,
  OutputField,
  outputFieldsOf,
} from './outputContract';

export interface LlmStepLabels extends HelperLabels {
  /** The tab list's accessible name. */
  tabs: string;
  tabInstruction: string;
  tabTools: string;
  noInstruction: string;
  platformDefault: string;
  personaNote: string;
  toolsTitle: string;
  stepToolsTitle: string;
  stepToolsNote: string;
  toolsCount: string;
  toolsBlockedRoutes: string;
  toolsBlockedParallel: string;
  toolUnavailableInnerHelpers: string;
  toolUnavailableInnerAskUser: string;
  /** The switch under a tool that's on: its calls wait for the person's Approve. */
  askBefore: string;
  askBeforeOn: string;
  /** The account's own HTTP tools; an MCP connector's tools go under its name. */
  ownToolsTitle: string;
  /** Names on the step's list that are neither built in nor one of the account's tools. */
  unavailableTitle: string;
  unavailableHint: string;
  creativity: string;
  creativityHint: string;
  creativityDefault: string;
  creativityCustom: string;
  /** The exact temperature beside the Creativity presets. */
  temperature: string;
  temperatureHint: string;
  /** The saved helper the step runs as (its instruction, model and round cap). */
  runsAsHelper: string;
  runsAsHelperHint: string;
  noHelper: string;
  helperUnavailable: string;
  /** The Response tab's switch that makes the step the one that answers. */
  answers: string;
  answersHint: string;
  itemModel: string;
  givesBack: string;
  answerHasNoFields: string;
  savedAs: string;
  savedAsNote: string;
  reads: string;
  promptTitle: string;
  readsPlaceholder: string;
  /** The digest's word for an instruction kept on the step. */
  inlineInstruction: string;
  history: string;
  historyHint: string;
  seeWhatsSent: string;
  hideWhatsSent: string;
  previewSample: string;
  previewSampleDefault: string;
  previewSystem: string;
  previewMessage: string;
  previewPersona: string;
  previewSaved: string;
  previewDefault: string;
  previewHistoryContext: string;
  previewHistoryTurns: string;
  previewReplyFormat: string;
  previewTools: string;
  searchesPerTurn: string;
  searchesPerTurnHint: string;
  searchesPerBranch: string;
  searchesPerBranchHint: string;
  /** The most web searches a turn (or a branch) may run, the extra ones included. */
  searchCapPerTurn: string;
  searchCapPerBranch: string;
  searchCapHint: string;
  /** The longest tool result the model reads whole. */
  resultChars: string;
  resultCharsHint: string;
  similarityThreshold: string;
  similarityThresholdHint: string;
  howItWorks: string;
  howItWorksIntro: string;
  groupBefore: string;
  groupWhile: string;
  groupStop: string;
  groupAnswer: string;
  usesTool: string;
  needsTool: string;
  viewAsText: string;
  hideText: string;
  resetRules: string;
  rulesCount: string;
  loopLine: string;
  loopLineOne: string;
  loopExplain: string;
  /** The round cap's field in the loop line, and its tip. */
  maxRounds: string;
  maxRoundsHint: string;
  /** The answering step's budgets, under the loop line. */
  turnTokens: string;
  turnTokensHint: string;
  compactAfter: string;
  compactAfterHint: string;
  compactModel: string;
  compactModelHint: string;
  compactModelDefault: string;
  rulesTextTitle: string;
  rulesTextSubtitle: string;
  runtimeLine: string;
  rulesTextNote: string;
  addCustomRule: string;
  customRulePlaceholder: string;
  addRule: string;
  cancel: string;
  copy: string;
  copied: string;
  digestHistory: string;
  digestNoTools: string;
  digestRules: string;
  digestGivesBack: string;
  digestSavedAs: string;
  digestAnswers: string;
  digestHelper: string;
}

export const DEFAULT_LLM_STEP_LABELS: LlmStepLabels = {
  ...DEFAULT_HELPER_LABELS,
  tabs: 'Step settings',
  tabInstruction: 'Instruction',
  tabTools: 'Tools',
  noInstruction: 'No instruction',
  platformDefault: 'Platform default',
  personaNote:
    'This step writes the reply. Its System Prompt and model are used when set; otherwise the instruction and model picked in the chat. The working rules under How it works are sent before it.',
  toolsTitle: 'Tools it may call',
  stepToolsTitle: 'Tools this step may call',
  stepToolsNote:
    'Any LLM Loop can call tools. Each one keeps its own tool history.',
  toolsCount: '{on} of {total} on',
  toolsBlockedRoutes:
    'A step that routes by a value can’t call tools. Call them in the step before, or in each route.',
  toolsBlockedParallel: 'Steps inside a Parallel branch can’t call tools yet.',
  toolUnavailableInnerHelpers:
    'Steps inside a For each or Loop can’t use helpers yet.',
  toolUnavailableInnerAskUser:
    'Steps inside a For each or Loop can’t ask the person: their reply would run every branch again.',
  askBefore: 'Ask before using',
  askBeforeOn: '· shows each call and waits for Approve',
  ownToolsTitle: 'Your tools',
  unavailableTitle: 'Not available',
  unavailableHint:
    'This step has these on, but they aren’t built in or among your tools any more. Turn them off, or connect them again.',
  creativity: 'Creativity',
  creativityHint: 'How much the wording may vary from run to run.',
  creativityDefault: 'Vendor default',
  creativityCustom: 'Custom ({value})',
  temperature: 'Temperature',
  temperatureHint:
    'The exact value, from 0 to 2. The Creativity presets set it too. Empty: the vendor’s default.',
  runsAsHelper: 'Runs as a helper',
  runsAsHelperHint:
    'The step uses the helper’s instruction, model and round cap wherever it doesn’t set its own.',
  noHelper: 'No helper',
  helperUnavailable: 'Not available ({id})',
  answers: 'Answers the person',
  answersHint:
    'Its response is the answer the person sees. One step answers: the step that answered before keeps its response under a name of its own, and the steps that read it follow.',
  itemModel: 'Each item’s vendor and model',
  givesBack: 'Response',
  answerHasNoFields: 'No fields: the reply is the answer the person sees.',
  savedAs: 'Saved as',
  savedAsNote:
    'Later steps read the reply by this name. Renaming it renames it there too.',
  reads: 'Prompt',
  promptTitle: 'What this step is given',
  readsPlaceholder: 'What this step is given, e.g. the prompt',
  inlineInstruction: 'Inline instruction',
  history: 'Includes the earlier chat',
  historyHint: 'The conversation’s earlier turns go before the prompt.',
  seeWhatsSent: 'See what’s sent',
  hideWhatsSent: 'Hide what’s sent',
  previewSample: 'Sample prompt',
  previewSampleDefault: 'What is the boiling point of water at sea level?',
  previewSystem: 'System Prompt',
  previewMessage: 'Prompt',
  previewPersona:
    'No System Prompt here, so the instruction picked in the chat (its persona) and the working rules, with the person’s memories and today’s date.',
  previewSaved: 'The saved instruction “{name}”:',
  previewDefault: 'No instructions, so the runtime’s own:',
  previewHistoryContext:
    '‹The chat’s earlier turns, inside <conversation_context>…</conversation_context>›',
  previewHistoryTurns: '‹The chat’s earlier turns, as messages›',
  previewReplyFormat:
    'Reply format: the fields under “Response”, as a JSON schema (a model without structured output gets it in the system message).',
  previewTools: 'It may call: {tools}.',
  searchesPerTurn: 'Searches per turn',
  searchesPerTurnHint:
    'After that, each later round gets one more search, up to {cap}.',
  searchesPerBranch: 'Searches per branch',
  searchesPerBranchHint: 'Each branch has its own budget.',
  searchCapPerTurn: 'Search cap per turn',
  searchCapPerBranch: 'Search cap per branch',
  searchCapHint:
    'The most searches it may run, the extra ones included. Empty: {cap}. A limit set in Settings → Tools → Web Search wins.',
  resultChars: 'Longest tool result (characters)',
  resultCharsHint:
    'A longer result is kept as a file, and the model reads its start and end. Empty: {count}.',
  similarityThreshold: 'Similarity threshold',
  similarityThresholdHint:
    'Two texts count as the same when the cosine similarity of their embeddings is at least this, from 0 to 1. Raise it to split loose groups; lower it to join near matches.',
  howItWorks: 'How it works',
  howItWorksIntro:
    'Plain switches for how the agent works. Each one adds or removes a rule in its instructions.',
  groupBefore: 'Before answering',
  groupWhile: 'While working',
  groupStop: 'When to stop',
  groupAnswer: 'In the response',
  usesTool: 'Uses {tool}',
  needsTool: 'Turn on {tool} in Tools to use this',
  viewAsText: 'View as text',
  hideText: 'Hide text',
  resetRules: 'Reset to recommended',
  rulesCount: '{on} of {total} rules on',
  loopLine:
    'Calls tools while the model asks for them, then answers · up to {count} rounds',
  loopLineOne:
    'Calls tools while the model asks for them, then answers · up to {count} round',
  loopExplain:
    'Each round the model sees “round n of {count}”. Three rounds before the cap it is told to wrap up. The last round runs without tools and answers with what it has.',
  maxRounds: 'Rounds for this step',
  maxRoundsHint: 'From 1 to 100. Empty: the agent’s Max rounds ({count}).',
  turnTokens: 'Token budget per turn',
  turnTokensHint:
    'After this many tokens in one turn, the step stops calling tools and answers with what it has. Empty or 0: no budget.',
  compactAfter: 'Summarize after (tokens)',
  compactAfterHint:
    'Once the tool rounds pass this many tokens, the older ones are summarized to make room. Empty: {count}.',
  compactModel: 'Summarize with',
  compactModelHint:
    'The model that writes the summary, a model of the step’s vendor. Empty: the model the chat runs on.',
  compactModelDefault: 'The chat’s model',
  rulesTextTitle: 'Working rules · text',
  rulesTextSubtitle: 'Sent before the persona.',
  runtimeLine:
    '[Added by the runtime each round] This is round n of {count}. With 3 rounds left: wrap up and answer with what you have.',
  rulesTextNote:
    'Switches turn their sentence on or off. Struck-through rules are off. Text you type here is kept as a custom rule.',
  addCustomRule: 'Add a custom rule',
  customRulePlaceholder: 'A rule in your own words',
  addRule: 'Add',
  cancel: 'Cancel',
  copy: 'Copy',
  copied: 'Copied',
  digestHistory: 'earlier chat',
  digestNoTools: 'no tools',
  digestRules: '{on} of {total} rules',
  digestGivesBack: 'gives back {fields}',
  digestSavedAs: 'saved as {name}',
  digestAnswers: 'answers the person',
  digestHelper: 'runs as {name}',
};

const SEARCHES_MAX = 20;
const MAX_ROUNDS = 100;
/** The runtime's summarizing point for the answering step's tool rounds. */
const COMPACT_AFTER_DEFAULT = 40000;

function fill(
  template: string,
  values: Record<string, string | number>
): string {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.split(`{${key}}`).join(String(value)),
    template
  );
}

export interface LlmStepSettingsProps {
  graph: AgentGraph;
  id: string;
  onChange: (graph: AgentGraph) => void;
  /** A change applied to the agent as it is when it lands (see HelperCards). */
  onUpdate?: (change: (graph: AgentGraph) => AgentGraph) => void;
  instructions?: InstructionOption[];
  /**
   * The step's instruction and model form, on the Instruction tab. It is
   * given the Creativity field to place beside the model fields.
   */
  settings: (creativity: ReactNode) => ReactNode;
  /** The agent check's values per step; undefined until the agent is saved. */
  readableKeys?: ReadableKeys;
  /** A value this step writes was renamed: `from` is now `to`, shown as `label`. */
  onRenamed?: (from: string, to: string, label: string) => void;
  /** The agent's name for the person's message. */
  inputName?: string;
  /** The account's helpers; without it the Helpers switch has no cards. */
  helperLibrary?: HelperLibrary;
  /** The account's own tools (HTTP and MCP), switched on and off like the built-in ones. */
  ownTools?: OwnToolOption[];
  /** The models of a vendor, for the answering step's summarizing model. */
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  stepName?: (stepId: string) => string;
  colorOfType?: (nodeType: string) => string | undefined;
  labels?: Partial<LlmStepLabels>;
  'data-testid'?: string;
}

type StepTab = 'instruction' | 'prompt' | 'tools' | 'response' | 'rules';

const GROUP_LABEL: Record<RuleGroup, keyof LlmStepLabels> = {
  before: 'groupBefore',
  while: 'groupWhile',
  stop: 'groupStop',
  answer: 'groupAnswer',
};

/**
 * An LLM step opened in the Steps view: its settings on tabs (instruction
 * and model, prompt, tools, response, and the answering step's working
 * rules), the round cap, and a line that sums up the tabs.
 */
export default function LlmStepSettings({
  graph,
  id,
  onChange,
  onUpdate,
  instructions = [],
  settings,
  readableKeys,
  onRenamed,
  inputName,
  helperLibrary,
  ownTools,
  getModelsForVendor,
  stepName = stepId => stepId,
  colorOfType = () => undefined,
  labels: labelsProp,
  'data-testid': testId = 'llm-step',
}: LlmStepSettingsProps): React.ReactElement {
  const labels = { ...DEFAULT_LLM_STEP_LABELS, ...labelsProp };
  const node = graph.nodes.find(n => n.nodeId === id);
  const config = parseConfig(node);
  const answering = isAnsweringStep(graph, id);
  const source = stepToolsSource(graph, id);
  const names = stepToolNames(graph, id);
  const asked = askBeforeNames(graph, id);
  // Every step lists every tool. One it can't turn on here stays on the list,
  // switched off and greyed, with the reason; one already on stays switchable
  // so it can be turned off.
  const unavailable = (tool: StepTool): ToolUnavailable | null =>
    toolUnavailable(graph, id, tool);
  const usable = STEP_TOOLS.filter(
    t => unavailable(t) === null || isToolOn(names, t)
  );
  const inFlow = isInFlow(graph, id);
  const loops = callsTools(graph, id);
  const rounds = Number(config.max_rounds) || graph.maxIterations;
  const compactModel =
    typeof config.compaction_model === 'string' ? config.compaction_model : '';
  // The round cap's field sits where the loop line says the count.
  const [roundsBefore, roundsAfter = ''] = (
    rounds === 1 ? labels.loopLineOne : labels.loopLine
  ).split('{count}');
  const numberOf = (key: string) =>
    typeof config[key] === 'number' ? (config[key] as number) : undefined;
  const helperId = typeof config.helper === 'string' ? config.helper : '';
  const helper = helperLibrary?.helpers.find(h => h.id === helperId);
  const vendor =
    config.model_preference && typeof config.model_preference === 'object'
      ? (config.model_preference as { vendor?: unknown }).vendor
      : undefined;
  const stepVendor = typeof vendor === 'string' ? vendor : '';
  const [vendorModels, setVendorModels] = useState<string[]>([]);
  useEffect(() => {
    if (!answering || !stepVendor || !getModelsForVendor) return undefined;
    let current = true;
    getModelsForVendor(stepVendor)
      .then(models => current && setVendorModels(models))
      .catch(() => current && setVendorModels([]));
    return () => {
      current = false;
    };
  }, [answering, stepVendor, getModelsForVendor]);
  const prompt = harnessPromptOf(graph, id);
  const toolOn = (tool: ToolId) =>
    isToolOn(names, STEP_TOOLS.find(t => t.id === tool) as StepTool);

  const [tab, setTab] = useState<StepTab>('prompt');
  const tabRefs = useRef<Partial<Record<StepTab, HTMLButtonElement | null>>>(
    {}
  );
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sample, setSample] = useState(labels.previewSampleDefault);
  const outputFields: OutputField[] = outputFieldsOf(config);
  const creativity = creativityOf(config.temperature);
  const setConfig = (patch: Record<string, unknown>) => {
    const next = { ...config };
    Object.entries(patch).forEach(([key, value]) => {
      if (value === undefined) delete next[key];
      else next[key] = value;
    });
    onChange(setStepConfig(graph, id, JSON.stringify(next)));
  };
  // With no fields under Response, the step's reply goes under its output_key;
  // the answering step's reply is the answer, which has no name to change.
  const savedAs =
    !answering &&
    outputFields.length === 0 &&
    typeof config.output_key === 'string' &&
    config.output_key !== 'generated_response'
      ? config.output_key
      : '';
  const setOutputFields = (fields: OutputField[], rename?: FieldRename) => {
    const next = { ...config };
    if (fields.length) next.output = fields;
    else delete next.output;
    let updated = setStepConfig(graph, id, JSON.stringify(next));
    if (rename && rename.from !== rename.to)
      updated = renameKeyReferences(updated, rename.from, rename.to);
    onChange(updated);
    if (rename) onRenamed?.(rename.from, rename.to, rename.label);
  };
  const [showText, setShowText] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  const toggleTool = (tool: StepTool, on: boolean) => {
    let next = setStepTool(graph, id, tool, on);
    if (!on && answering) {
      next = setHarnessPrompt(next, id, dropRulesOf(prompt, tool.id));
    }
    // Without the Helpers tool the step calls none of its helpers.
    if (!on && tool.id === 'helpers') next = setHelperIds(next, id, []);
    onChange(next);
  };
  const setPrompt = (text: string) =>
    onChange(setHarnessPrompt(graph, id, text));

  const instructionId =
    typeof config.instruction_id === 'string' ? config.instruction_id : '';
  const preference =
    config.model_preference && typeof config.model_preference === 'object'
      ? (config.model_preference as { model?: unknown })
      : {};
  const model =
    (runsOnItemModel(graph, id) && labels.itemModel) ||
    (typeof preference.model === 'string' && preference.model) ||
    (typeof config.model_override === 'string' && config.model_override) ||
    labels.platformDefault;
  const ownPrompt =
    typeof config.system_prompt === 'string' ? config.system_prompt : '';
  const instructionName =
    instructions.find(i => i.instructionId === instructionId)?.name ??
    instructionId;

  // Until the host says which tools the account has, a name that isn't built in is just listed.
  const ownKnown = ownTools !== undefined;
  const offeredOwn = ownTools ?? [];
  const ownOn = offeredOwn.filter(t => names.includes(t.name));
  // A name the step has on that nobody offers stays listed, so it can be turned off.
  const unavailableNames = unavailableToolNames(names, offeredOwn);
  const onCount =
    usable.filter(t => isToolOn(names, t)).length +
    ownOn.length +
    unavailableNames.length;
  const toolTotal = usable.length + offeredOwn.length + unavailableNames.length;
  const blocked =
    source.kind === 'blocked'
      ? source.reason === 'routes'
        ? labels.toolsBlockedRoutes
        : labels.toolsBlockedParallel
      : null;
  const rulesOnCount = WORKING_RULES.filter(r => isRuleOn(prompt, r.id)).length;
  const toolsOn = [
    ...STEP_TOOLS.filter(t => isToolOn(names, t)).map(t => t.name),
    ...ownOn.map(t => t.label),
    ...unavailableNames,
  ];

  const digest = [
    instructionId
      ? instructionName
      : ownPrompt.trim()
        ? labels.inlineInstruction
        : labels.noInstruction,
    model,
    helperId
      ? fill(labels.digestHelper, { name: helper?.name ?? helperId })
      : null,
    includesHistory(config) ? labels.digestHistory : null,
    blocked
      ? null
      : toolsOn.length > 0
        ? toolsOn.join(', ')
        : labels.digestNoTools,
    answering
      ? fill(labels.digestRules, {
          on: rulesOnCount,
          total: WORKING_RULES.length,
        })
      : null,
    outputFields.length > 0
      ? fill(labels.digestGivesBack, {
          fields: outputFields.map(f => f.label).join(', '),
        })
      : answering
        ? labels.digestAnswers
        : savedAs
          ? fill(labels.digestSavedAs, {
              name: variableLabel(savedAs, readableKeys?.[id] ?? []),
            })
          : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const tabs: { id: StepTab; label: string; count?: number }[] = [
    { id: 'instruction', label: labels.tabInstruction },
    { id: 'prompt', label: labels.reads },
    {
      id: 'tools',
      label: labels.tabTools,
      count: blocked ? undefined : onCount,
    },
    {
      id: 'response',
      label: labels.givesBack,
      count: outputFields.length || undefined,
    },
    ...(answering
      ? [
          {
            id: 'rules' as const,
            label: labels.howItWorks,
            count: rulesOnCount,
          },
        ]
      : []),
  ];
  const current = tabs.some(t => t.id === tab) ? tab : 'prompt';
  const selectTab = (next: StepTab) => {
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const ids = tabs.map(t => t.id);
    const at = ids.indexOf(current);
    const next =
      e.key === 'ArrowRight'
        ? ids[(at + 1) % ids.length]
        : e.key === 'ArrowLeft'
          ? ids[(at - 1 + ids.length) % ids.length]
          : e.key === 'Home'
            ? ids[0]
            : e.key === 'End'
              ? ids[ids.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    selectTab(next);
  };

  const creativityField = (
    <div className={styles.creativity}>
      <InputSelectWithHint
        layout="stacked"
        hint={labels.creativity}
        info={labels.creativityHint}
        placeholder={labels.creativityDefault}
        value={creativity}
        onChange={value => {
          const preset = CREATIVITY_PRESETS.find(p => p.id === value);
          if (preset) setConfig({ temperature: preset.value });
          else if (value === 'default') setConfig({ temperature: undefined });
        }}
        options={[
          { label: labels.creativityDefault, value: 'default' },
          ...CREATIVITY_PRESETS.map(p => ({ label: p.label, value: p.id })),
          ...(creativity === 'custom'
            ? [
                {
                  label: fill(labels.creativityCustom, {
                    value: String(config.temperature),
                  }),
                  value: 'custom',
                },
              ]
            : []),
        ]}
        data-testid={`${testId}-creativity`}
      />
      <span className={styles.toolSetting}>
        <span className={styles.toolSettingLabel}>
          {labels.temperature}
          <InfoTip
            text={labels.temperatureHint}
            data-testid={`${testId}-temperature-info`}
          />
        </span>
        <NumberInput
          className={styles.toolSettingInput}
          value={numberOf('temperature')}
          onChange={value => setConfig({ temperature: value })}
          min={0}
          max={2}
          step={0.1}
          aria-label={labels.temperature}
          data-testid={`${testId}-temperature`}
        />
      </span>
    </div>
  );

  const searchCap =
    toolLimit(graph, id, 'searchCap') ?? TOOL_LIMITS.searchCap.fallback;
  const searchesRow = (
    <div className={styles.toolSetting}>
      <span className={styles.toolSettingLabel}>
        {inFlow ? labels.searchesPerBranch : labels.searchesPerTurn}
        <InfoTip
          text={
            inFlow
              ? labels.searchesPerBranchHint
              : fill(labels.searchesPerTurnHint, { cap: searchCap })
          }
          data-testid={`${testId}-searches-info`}
        />
      </span>
      <input
        className={styles.toolSettingInput}
        type="number"
        min={1}
        max={SEARCHES_MAX}
        value={searchesPerTurn(graph, id)}
        aria-label={inFlow ? labels.searchesPerBranch : labels.searchesPerTurn}
        onChange={e => {
          const value = Math.round(Number(e.target.value));
          if (value >= 1 && value <= SEARCHES_MAX) {
            onChange(setSearchesPerTurn(graph, id, value));
          }
        }}
        data-testid={`${testId}-searches`}
      />
      <span className={styles.toolSettingLabel}>
        {inFlow ? labels.searchCapPerBranch : labels.searchCapPerTurn}
        <InfoTip
          text={fill(labels.searchCapHint, {
            cap: TOOL_LIMITS.searchCap.fallback,
          })}
          data-testid={`${testId}-search-cap-info`}
        />
      </span>
      <NumberInput
        className={styles.toolSettingInput}
        value={toolLimit(graph, id, 'searchCap')}
        onChange={value =>
          onChange(setToolLimit(graph, id, 'searchCap', value))
        }
        min={TOOL_LIMITS.searchCap.min}
        max={TOOL_LIMITS.searchCap.max}
        integer
        placeholder={String(TOOL_LIMITS.searchCap.fallback)}
        aria-label={
          inFlow ? labels.searchCapPerBranch : labels.searchCapPerTurn
        }
        data-testid={`${testId}-search-cap`}
      />
    </div>
  );

  const thresholdRow = (
    <div className={styles.toolSetting}>
      <span className={styles.toolSettingLabel}>
        {labels.similarityThreshold}
        <InfoTip
          text={labels.similarityThresholdHint}
          data-testid={`${testId}-similarity-threshold-info`}
        />
      </span>
      <input
        className={styles.toolSettingInput}
        type="number"
        min={0}
        max={1}
        step={0.01}
        value={similarityThreshold(graph, id)}
        aria-label={labels.similarityThreshold}
        onChange={e => {
          const value = Number(e.target.value);
          if (e.target.value !== '' && value >= 0 && value <= 1) {
            onChange(setSimilarityThreshold(graph, id, value));
          }
        }}
        data-testid={`${testId}-similarity-threshold`}
      />
    </div>
  );

  const rulesText = (
    <WorkingRulesText
      prompt={prompt}
      rounds={rounds}
      loops={loops}
      hovered={hovered}
      labels={labels}
      onChange={setPrompt}
      testId={`${testId}-rules-text`}
    />
  );
  const dock = useContext(EditorDockContext);

  const preview = previewOf({
    config,
    answering,
    instructions,
    known: readableKeys?.[id] ?? [],
    sample,
    today: new Date().toISOString().slice(0, 10),
  });
  const previewPanel = (
    <div className={styles.preview} data-testid={`${testId}-preview`}>
      <label className={styles.previewSample}>
        <span className={styles.fieldLabel}>{labels.previewSample}</span>
        <input
          className={styles.previewSampleInput}
          value={sample}
          onChange={e => setSample(e.target.value)}
          data-testid={`${testId}-preview-sample`}
        />
      </label>
      <div className={styles.previewBlock}>
        <span className={styles.previewRole}>{labels.previewSystem}</span>
        <div
          className={styles.previewText}
          data-testid={`${testId}-preview-system`}
        >
          {preview.source === 'persona' && (
            <span className={styles.previewNote}>{labels.previewPersona}</span>
          )}
          {preview.source === 'saved' && (
            <span className={styles.previewNote}>
              {fill(labels.previewSaved, { name: instructionName })}
            </span>
          )}
          {preview.source === 'default' && (
            <span className={styles.previewNote}>{labels.previewDefault}</span>
          )}
          {preview.system}
        </div>
      </div>
      <div className={styles.previewBlock}>
        <span className={styles.previewRole}>{labels.previewMessage}</span>
        <div
          className={styles.previewText}
          data-testid={`${testId}-preview-message`}
        >
          {preview.history && (
            <span className={styles.previewNote}>
              {answering
                ? labels.previewHistoryTurns
                : labels.previewHistoryContext}
            </span>
          )}
          {preview.message.map((part, i) =>
            part.kind === 'text' ? (
              // eslint-disable-next-line react/no-array-index-key
              <React.Fragment key={i}>{part.text}</React.Fragment>
            ) : (
              // eslint-disable-next-line react/no-array-index-key
              <span key={i} className={styles.previewValue}>
                ‹{part.label}›
              </span>
            )
          )}
        </div>
      </div>
      {outputFields.length > 0 && (
        <span className={styles.hint}>{labels.previewReplyFormat}</span>
      )}
      {toolsOn.length > 0 && (
        <span className={styles.hint}>
          {fill(labels.previewTools, { tools: toolsOn.join(', ') })}
        </span>
      )}
    </div>
  );

  const helperField = helperLibrary && (
    <Grid gap="sm">
      <GridCol span={12} md={6}>
        <InputSelectWithHint
          layout="stacked"
          hint={labels.runsAsHelper}
          info={labels.runsAsHelperHint}
          placeholder={labels.noHelper}
          value={helperId}
          onChange={value => setConfig({ helper: value || undefined })}
          options={[
            { label: labels.noHelper, value: '' },
            ...helperLibrary.helpers.map(h => ({ label: h.name, value: h.id })),
            ...(helperId && !helper
              ? [
                  {
                    label: fill(labels.helperUnavailable, { id: helperId }),
                    value: helperId,
                  },
                ]
              : []),
          ]}
          data-testid={`${testId}-helper`}
        />
      </GridCol>
    </Grid>
  );

  const instructionPane = (
    <>
      {answering && <span className={styles.hint}>{labels.personaNote}</span>}
      {helperField}
      {settings(creativityField)}
    </>
  );

  const promptPane = (
    <>
      <TemplateField
        value={
          typeof config.input_template === 'string' ? config.input_template : ''
        }
        onChange={text => setConfig({ input_template: text || undefined })}
        readable={readableKeys?.[id] ?? null}
        later={readableKeys?.[id] ? laterValues(id, readableKeys) : []}
        inputName={inputName}
        stepName={stepName}
        colorOfType={colorOfType}
        label={labels.promptTitle}
        placeholder={labels.readsPlaceholder}
        aria-label={labels.reads}
        data-testid={`${testId}-reads`}
      />
      <div className={styles.row}>
        <Switch
          checked={includesHistory(config)}
          onChange={on =>
            setConfig({ include_conversation_history: on ? undefined : false })
          }
          label={labels.history}
          data-testid={`${testId}-history`}
        />
        <span className={styles.fieldLabel}>
          {labels.history}
          <InfoTip
            text={labels.historyHint}
            data-testid={`${testId}-history-info`}
          />
        </span>
        <span className={styles.spacer} />
        <button
          type="button"
          className={styles.link}
          aria-expanded={previewOpen}
          onClick={() => setPreviewOpen(o => !o)}
          data-testid={`${testId}-preview-toggle`}
        >
          {previewOpen ? labels.hideWhatsSent : labels.seeWhatsSent}
        </button>
      </div>
      {previewOpen && previewPanel}
    </>
  );

  /** "Ask before using" under a tool that's on. */
  const askRow = (
    key: string,
    label: string,
    on: boolean,
    onToggle: (on: boolean) => void
  ) => (
    <div className={styles.askBefore} data-testid={`${testId}-${key}-ask-row`}>
      <Switch
        checked={on}
        onChange={onToggle}
        label={`${labels.askBefore}: ${label}`}
        data-testid={`${testId}-${key}-ask`}
      />
      <span>{labels.askBefore}</span>
      {on && <span className={styles.hint}>{labels.askBeforeOn}</span>}
    </div>
  );

  /** One of the account's own tools, switched like a built-in one. */
  const ownToolRow = (tool: OwnToolOption) => {
    const on = names.includes(tool.name);
    const off = source.kind === 'blocked' && !on;
    return (
      <div
        key={tool.name}
        className={`${styles.toolRow} ${off ? styles.toolRowOff : ''}`}
        data-testid={`${testId}-own-tool-row-${tool.name}`}
      >
        <div className={styles.toolLine}>
          <span className={styles.toolText}>
            <span className={styles.toolHead}>
              <span className={styles.toolLabel}>
                {tool.label}
                {tool.description && (
                  <InfoTip
                    text={tool.description}
                    data-testid={`${testId}-own-tool-${tool.name}-info`}
                  />
                )}
              </span>
              <code className={styles.toolCode}>{tool.name}</code>
            </span>
          </span>
          <Switch
            checked={on}
            onChange={value =>
              onChange(setToolNames(graph, id, [tool.name], value))
            }
            disabled={off}
            label={tool.label}
            data-testid={`${testId}-own-tool-${tool.name}`}
          />
        </div>
        {on &&
          stepCanAsk(graph, id) &&
          askRow(
            `own-tool-${tool.name}`,
            tool.label,
            asked.includes(tool.name),
            value => onChange(setAskBeforeNames(graph, id, [tool.name], value))
          )}
      </div>
    );
  };

  const toolsPane = (
    <>
      <div className={styles.paneHead}>
        <span className={styles.fieldLabel}>
          {answering ? labels.toolsTitle : labels.stepToolsTitle}
        </span>
        {!blocked && !answering && (
          <span className={styles.hint}>{labels.stepToolsNote}</span>
        )}
        <span className={styles.spacer} />
        {!blocked && (
          <span className={styles.aside} data-testid={`${testId}-tools-count`}>
            {fill(labels.toolsCount, { on: onCount, total: toolTotal })}
          </span>
        )}
      </div>
      {blocked && (
        <span className={styles.hint} data-testid={`${testId}-tools-blocked`}>
          {blocked}
        </span>
      )}
      <div className={styles.toolRows}>
        {STEP_TOOLS.map(tool => {
          const on = isToolOn(names, tool);
          const why = unavailable(tool);
          const off = why !== null && !on;
          // A blocked step's one reason sits above the list.
          const reason =
            why === 'innerHelpers'
              ? labels.toolUnavailableInnerHelpers
              : why === 'innerAskUser'
                ? labels.toolUnavailableInnerAskUser
                : null;
          return (
            <div
              key={tool.id}
              className={`${styles.toolRow} ${off ? styles.toolRowOff : ''}`}
              data-testid={`${testId}-tool-row-${tool.id}`}
            >
              <div className={styles.toolLine}>
                <span className={styles.toolText}>
                  <span className={styles.toolHead}>
                    <span className={styles.toolLabel}>
                      {tool.label}
                      <InfoTip
                        text={tool.meaning}
                        data-testid={`${testId}-tool-${tool.id}-info`}
                      />
                    </span>
                    <code className={styles.toolCode}>
                      {tool.names.join(' · ')}
                    </code>
                  </span>
                </span>
                <Switch
                  checked={on}
                  onChange={value => toggleTool(tool, value)}
                  disabled={off}
                  label={tool.label}
                  data-testid={`${testId}-tool-${tool.id}`}
                />
              </div>
              {on &&
                canAskBefore(graph, id, tool) &&
                askRow(
                  `tool-${tool.id}`,
                  tool.label,
                  isAskedBefore(asked, tool),
                  value => onChange(setAskBefore(graph, id, tool, value))
                )}
              {reason && (
                <span
                  className={`${styles.hint} ${styles.toolReason}`}
                  data-testid={`${testId}-tool-${tool.id}-reason`}
                >
                  {reason}
                </span>
              )}
              {tool.id === 'web' && on && searchesRow}
              {tool.id === 'similarity' && on && thresholdRow}
              {tool.id === 'helpers' && on && helperLibrary && (
                <HelperCards
                  graph={graph}
                  id={id}
                  onChange={onChange}
                  onUpdate={onUpdate}
                  library={helperLibrary}
                  instructions={instructions}
                  labels={labels}
                  data-testid={`${testId}-helpers`}
                />
              )}
            </div>
          );
        })}
      </div>
      {ownToolGroups(offeredOwn).map(group => (
        <div
          key={group.connector ?? ''}
          className={styles.toolRows}
          data-testid={`${testId}-own-tools${group.connector ? `-${group.connector}` : ''}`}
        >
          <div className={styles.groupTitle}>
            {group.connector ?? labels.ownToolsTitle}
          </div>
          {group.tools.map(ownToolRow)}
        </div>
      ))}
      {unavailableNames.length > 0 && (
        <div
          className={styles.toolRows}
          data-testid={`${testId}-unavailable-tools`}
        >
          <div className={styles.groupTitle}>
            {ownKnown ? labels.unavailableTitle : labels.ownToolsTitle}
            {ownKnown && (
              <InfoTip
                text={labels.unavailableHint}
                data-testid={`${testId}-unavailable-tools-info`}
              />
            )}
          </div>
          {unavailableNames.map(name => (
            <div
              key={name}
              className={styles.toolRow}
              data-testid={`${testId}-unavailable-tool-row-${name}`}
            >
              <div className={styles.toolLine}>
                <span className={styles.toolText}>
                  <span className={styles.toolHead}>
                    <code className={styles.toolCode}>{name}</code>
                  </span>
                </span>
                <Switch
                  checked
                  onChange={value =>
                    onChange(setToolNames(graph, id, [name], value))
                  }
                  label={name}
                  data-testid={`${testId}-unavailable-tool-${name}`}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {!blocked && names.length > 0 && (
        <div className={styles.toolSetting}>
          <span className={styles.toolSettingLabel}>
            {labels.resultChars}
            <InfoTip
              text={fill(labels.resultCharsHint, {
                count: TOOL_LIMITS.resultChars.fallback.toLocaleString('en-US'),
              })}
              data-testid={`${testId}-result-chars-info`}
            />
          </span>
          <NumberInput
            className={`${styles.toolSettingInput} ${styles.wideInput}`}
            value={toolLimit(graph, id, 'resultChars')}
            onChange={value =>
              onChange(setToolLimit(graph, id, 'resultChars', value))
            }
            min={TOOL_LIMITS.resultChars.min}
            max={TOOL_LIMITS.resultChars.max}
            integer
            placeholder={String(TOOL_LIMITS.resultChars.fallback)}
            aria-label={labels.resultChars}
            data-testid={`${testId}-result-chars`}
          />
        </div>
      )}
    </>
  );

  const makeAnswering = () => {
    const made = makeAnsweringStep(graph, id);
    onChange(made.graph);
    made.renames.forEach(r =>
      onRenamed?.(r.from, r.to, variableLabel(r.to, []))
    );
  };

  const responsePane = (
    <>
      {canAnswer(graph, id) && (
        <div className={styles.row}>
          <Switch
            checked={answering}
            disabled={answering}
            onChange={on => {
              if (on) makeAnswering();
            }}
            label={labels.answers}
            data-testid={`${testId}-answers`}
          />
          <span className={styles.fieldLabel}>
            {labels.answers}
            <InfoTip
              text={labels.answersHint}
              data-testid={`${testId}-answers-info`}
            />
          </span>
        </div>
      )}
      {answering && outputFields.length === 0 && (
        <span className={styles.hint} data-testid={`${testId}-answer-note`}>
          {labels.answerHasNoFields}
        </span>
      )}
      {savedAs && (
        <div className={styles.row}>
          <span className={styles.fieldLabel}>
            {labels.savedAs}
            <InfoTip
              text={labels.savedAsNote}
              data-testid={`${testId}-saved-as-info`}
            />
          </span>
          <NameInput
            value={variableLabel(savedAs, readableKeys?.[id] ?? [])}
            onRename={name => {
              const key = renamedKey(graph, savedAs, name);
              if (key === savedAs) return;
              onChange(renameValue(graph, savedAs, name));
              onRenamed?.(savedAs, key, variableLabel(key, []));
            }}
            color={colorOfType(node?.nodeType ?? '')}
            aria-label={labels.savedAs}
            data-testid={`${testId}-saved-as`}
          />
        </div>
      )}
      <OutputFieldsEditor
        fields={outputFields}
        onChange={setOutputFields}
        taken={Array.from(keysInUse(graph)).filter(
          k => !outputFields.some(f => f.key === k)
        )}
        data-testid={`${testId}-output`}
      />
    </>
  );

  const rulesPane = (
    <>
      <span className={styles.hint}>{labels.howItWorksIntro}</span>
      <div className={styles.ruleGroups}>
        {RULE_COLUMNS.map(column => (
          <div key={column.join()} className={styles.ruleColumn}>
            {column.map(group => (
              <div key={group} className={styles.ruleGroup}>
                <div className={styles.groupTitle}>
                  {labels[GROUP_LABEL[group]]}
                </div>
                {WORKING_RULES.filter(r => r.group === group).map(rule => {
                  const tool = STEP_TOOLS.find(t => t.id === rule.needs);
                  const available = !rule.needs || toolOn(rule.needs);
                  return (
                    <div
                      key={rule.id}
                      className={`${styles.ruleRow} ${
                        hovered === rule.id ? styles.ruleRowHovered : ''
                      }`}
                      onMouseEnter={() => setHovered(rule.id)}
                      onMouseLeave={() => setHovered(null)}
                      onFocus={() => setHovered(rule.id)}
                      onBlur={() => setHovered(null)}
                      data-testid={`${testId}-rule-row-${rule.id}`}
                    >
                      <span className={styles.ruleText}>
                        <span className={styles.ruleLabel}>
                          {rule.label}
                          {tool && (
                            <InfoTip
                              text={fill(
                                available ? labels.usesTool : labels.needsTool,
                                { tool: tool.name }
                              )}
                              data-testid={`${testId}-rule-${rule.id}-info`}
                            />
                          )}
                        </span>
                      </span>
                      <Switch
                        checked={available && isRuleOn(prompt, rule.id)}
                        disabled={!available}
                        onChange={on => setPrompt(setRule(prompt, rule.id, on))}
                        label={rule.label}
                        data-testid={`${testId}-rule-${rule.id}`}
                      />
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className={styles.rulesFooter}>
        <button
          type="button"
          className={styles.link}
          aria-expanded={showText}
          onClick={() => setShowText(s => !s)}
          data-testid={`${testId}-view-text`}
        >
          {showText ? labels.hideText : labels.viewAsText}
        </button>
        <button
          type="button"
          className={styles.link}
          onClick={() => setPrompt(recommendedRules(prompt, toolOn))}
          data-testid={`${testId}-reset-rules`}
        >
          {labels.resetRules}
        </button>
        <span className={styles.spacer} />
        <span className={styles.aside} data-testid={`${testId}-rules-count`}>
          {fill(labels.rulesCount, {
            on: rulesOnCount,
            total: WORKING_RULES.length,
          })}
        </span>
      </div>
      {showText && !dock && rulesText}
    </>
  );

  const panes: Record<StepTab, ReactNode> = {
    instruction: instructionPane,
    prompt: promptPane,
    tools: toolsPane,
    response: responsePane,
    rules: rulesPane,
  };

  return (
    <div className={styles.settings} data-testid={testId}>
      <div
        className={styles.tabs}
        role="tablist"
        aria-label={labels.tabs}
        onKeyDown={onTabKey}
      >
        {tabs.map(t => (
          <button
            key={t.id}
            ref={el => {
              tabRefs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`${testId}-tab-${t.id}`}
            aria-selected={current === t.id}
            aria-controls={`${testId}-panel`}
            tabIndex={current === t.id ? 0 : -1}
            className={`${styles.tab} ${current === t.id ? styles.tabOn : ''}`}
            onClick={() => selectTab(t.id)}
            data-testid={`${testId}-tab-${t.id}`}
          >
            {t.label}
            {t.count !== undefined && (
              <span className={styles.tabCount}>{t.count}</span>
            )}
          </button>
        ))}
      </div>

      <div
        className={styles.panel}
        role="tabpanel"
        id={`${testId}-panel`}
        aria-labelledby={`${testId}-tab-${current}`}
        data-testid={`${testId}-panel-${current}`}
      >
        {panes[current]}
      </div>

      {answering && showText && dock && createPortal(rulesText, dock)}

      {loops && (
        <div className={styles.loopBox} data-testid={`${testId}-loop`}>
          <span className={styles.loopLine}>
            <Icon
              src={ICONS.REFRESH_ICON}
              size={13}
              className={styles.loopIcon}
            />
            {roundsBefore && <span>{roundsBefore}</span>}
            <NumberInput
              className={styles.toolSettingInput}
              value={numberOf('max_rounds')}
              onChange={value => setConfig({ max_rounds: value })}
              min={1}
              max={MAX_ROUNDS}
              integer
              placeholder={String(graph.maxIterations)}
              aria-label={labels.maxRounds}
              data-testid={`${testId}-max-rounds`}
            />
            {roundsAfter && <span>{roundsAfter}</span>}
            <InfoTip
              text={fill(labels.maxRoundsHint, { count: graph.maxIterations })}
              data-testid={`${testId}-max-rounds-info`}
            />
          </span>
          <span className={styles.loopExplain}>
            {fill(labels.loopExplain, { count: rounds })}
          </span>
          {answering && (
            <div
              className={styles.loopSettings}
              data-testid={`${testId}-budgets`}
            >
              <span className={styles.toolSetting}>
                <span className={styles.toolSettingLabel}>
                  {labels.turnTokens}
                  <InfoTip
                    text={labels.turnTokensHint}
                    data-testid={`${testId}-turn-tokens-info`}
                  />
                </span>
                <NumberInput
                  className={`${styles.toolSettingInput} ${styles.wideInput}`}
                  value={numberOf('max_turn_tokens')}
                  onChange={value => setConfig({ max_turn_tokens: value })}
                  min={0}
                  max={2000000}
                  integer
                  aria-label={labels.turnTokens}
                  data-testid={`${testId}-turn-tokens`}
                />
              </span>
              <span className={styles.toolSetting}>
                <span className={styles.toolSettingLabel}>
                  {labels.compactAfter}
                  <InfoTip
                    text={fill(labels.compactAfterHint, {
                      count: COMPACT_AFTER_DEFAULT.toLocaleString('en-US'),
                    })}
                    data-testid={`${testId}-compact-after-info`}
                  />
                </span>
                <NumberInput
                  className={`${styles.toolSettingInput} ${styles.wideInput}`}
                  value={numberOf('compaction_threshold_tokens')}
                  onChange={value =>
                    setConfig({ compaction_threshold_tokens: value })
                  }
                  min={1000}
                  max={1000000}
                  integer
                  placeholder={String(COMPACT_AFTER_DEFAULT)}
                  aria-label={labels.compactAfter}
                  data-testid={`${testId}-compact-after`}
                />
              </span>
              <span className={styles.toolSetting}>
                <span className={styles.toolSettingLabel}>
                  {labels.compactModel}
                  <InfoTip
                    text={labels.compactModelHint}
                    data-testid={`${testId}-compact-model-info`}
                  />
                </span>
                {stepVendor && vendorModels.length > 0 ? (
                  <select
                    className={`${styles.toolSettingInput} ${styles.wideInput}`}
                    value={compactModel}
                    aria-label={labels.compactModel}
                    onChange={e =>
                      setConfig({
                        compaction_model: e.target.value || undefined,
                      })
                    }
                    data-testid={`${testId}-compact-model`}
                  >
                    <option value="">{labels.compactModelDefault}</option>
                    {[
                      ...(compactModel && !vendorModels.includes(compactModel)
                        ? [compactModel]
                        : []),
                      ...vendorModels,
                    ].map(m => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className={`${styles.toolSettingInput} ${styles.wideInput}`}
                    value={compactModel}
                    placeholder={labels.compactModelDefault}
                    aria-label={labels.compactModel}
                    onChange={e =>
                      setConfig({
                        compaction_model: e.target.value.trim() || undefined,
                      })
                    }
                    data-testid={`${testId}-compact-model`}
                  />
                )}
              </span>
            </div>
          )}
        </div>
      )}

      <div className={styles.digest} data-testid={`${testId}-digest`}>
        {digest}
      </div>
    </div>
  );
}

interface WorkingRulesTextProps {
  prompt: string;
  rounds: number;
  loops: boolean;
  hovered: string | null;
  labels: LlmStepLabels;
  onChange: (prompt: string) => void;
  testId: string;
}

/**
 * The working rules as the model gets them. Struck-through lines are rules
 * that are off and the runtime's round line is added each round; neither is
 * in the saved text (`data-ghost`).
 */
function WorkingRulesText({
  prompt,
  rounds,
  loops,
  hovered,
  labels,
  onChange,
  testId,
}: WorkingRulesTextProps): React.ReactElement {
  const [adding, setAdding] = useState(false);
  const [custom, setCustom] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const runtime = (
    <span className={styles.ghostLine} data-ghost="runtime">
      {fill(labels.runtimeLine, { count: rounds })}
    </span>
  );
  let runtimeShown = !loops;
  const parts = ruleTextParts(prompt).map((part, index) => {
    if (part.kind === 'off') {
      return (
        <del
          key={`off-${part.ruleId}`}
          className={`${styles.ghostLine} ${styles.offRule} ${
            hovered === part.ruleId ? styles.hoveredRule : ''
          }`}
          data-ghost="off"
        >
          {part.text}
        </del>
      );
    }
    if (part.kind === 'rule') {
      return (
        <span
          key={`rule-${part.ruleIds.join('-')}`}
          className={
            hovered && part.ruleIds.includes(hovered) ? styles.hoveredRule : ''
          }
          data-rule={part.ruleIds.join(' ')}
        >
          {part.text}
        </span>
      );
    }
    const opening = part.text.indexOf(HARNESS_OPENING);
    if (runtimeShown || opening < 0) {
      // eslint-disable-next-line react/no-array-index-key
      return <span key={`text-${index}`}>{part.text}</span>;
    }
    runtimeShown = true;
    const end = opening + HARNESS_OPENING.length;
    // The runtime's line goes after the opening's line break.
    const cut = end + (part.text.slice(end).match(/^\s*/)?.[0].length ?? 0);
    return (
      // eslint-disable-next-line react/no-array-index-key
      <React.Fragment key={`text-${index}`}>
        <span>{part.text.slice(0, cut)}</span>
        {runtime}
        <span>{part.text.slice(cut)}</span>
      </React.Fragment>
    );
  });

  const addRule = () => {
    const text = custom.trim();
    if (!text) return;
    onChange(prompt.trim() ? `${prompt}\n\n${text}` : text);
    setCustom('');
    setAdding(false);
  };

  return (
    <section className={styles.textPanel} data-testid={testId}>
      <header className={styles.textHeader}>
        <span className={styles.textTitle}>
          {labels.rulesTextTitle}
          <InfoTip
            text={`${labels.rulesTextSubtitle} ${labels.rulesTextNote}`}
            data-testid={`${testId}-info`}
          />
        </span>
      </header>
      <div className={styles.textBody}>
        <div className={styles.rulesText} data-testid={`${testId}-body`}>
          {!runtimeShown && runtime}
          {parts}
        </div>
        {adding && (
          <div className={styles.customRow}>
            <input
              className={styles.customInput}
              value={custom}
              placeholder={labels.customRulePlaceholder}
              aria-label={labels.addCustomRule}
              autoFocus
              onChange={e => setCustom(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') addRule();
                if (e.key === 'Escape') setAdding(false);
              }}
              data-testid={`${testId}-custom-input`}
            />
            <PillButton
              label={labels.addRule}
              size="sm"
              className={styles.compactButton}
              disabled={!custom.trim()}
              onClick={addRule}
              data-testid={`${testId}-custom-add`}
            />
            <PillButton
              label={labels.cancel}
              size="sm"
              variant="secondary"
              className={styles.compactButton}
              onClick={() => setAdding(false)}
            />
          </div>
        )}
        <div className={styles.textActions}>
          {!adding && (
            <PillButton
              label={labels.addCustomRule}
              size="sm"
              variant="secondary"
              className={styles.compactButton}
              onClick={() => setAdding(true)}
              data-testid={`${testId}-custom`}
            />
          )}
          <PillButton
            label={copied ? labels.copied : labels.copy}
            size="sm"
            variant="secondary"
            className={styles.compactButton}
            onClick={() => {
              void navigator.clipboard?.writeText(prompt);
              setCopied(true);
            }}
            data-testid={`${testId}-copy`}
          />
        </div>
      </div>
    </section>
  );
}
