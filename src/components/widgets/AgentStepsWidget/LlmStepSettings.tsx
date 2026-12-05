import React, { ReactNode, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import styles from './LlmStepSettings.module.scss';
import Chip from '../../common/Chip/Chip';
import { Icon } from '../../common/Icon/Icon';
import PillButton from '../../common/PillButton/PillButton';
import Switch from '../../common/Switch/Switch';
import { ICONS } from '../../../constants/icons';
import type { AgentGraph, InstructionOption } from '../GraphEditorWidget/types';
import { parseConfig, setStepConfig } from './stepsModel';
import { placeOf } from './flowModel';
import {
  callsTools,
  harnessPromptOf,
  isAnsweringStep,
  isInFlow,
  isToolOn,
  searchesPerTurn,
  setHarnessPrompt,
  setSearchesPerTurn,
  setStepTool,
  StepTool,
  stepToolNames,
  stepToolsSource,
  STEP_TOOLS,
  toolsOffered,
} from './stepTools';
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
import OutputFieldsEditor from './OutputFieldsEditor';
import HelperCards, {
  DEFAULT_HELPER_LABELS,
  HelperLabels,
} from './HelperCards';
import { HelperLibrary, setHelperIds } from './helperLibrary';
import TemplateField from './TemplateField';
import { laterValues, ReadableKeys } from './variables';
import {
  creativityOf,
  CREATIVITY_PRESETS,
  OutputField,
  outputFieldsOf,
} from './outputContract';

export interface LlmStepLabels extends HelperLabels {
  modelAndInstruction: string;
  noInstruction: string;
  platformDefault: string;
  vendorDefaultReasoning: string;
  reasoningNone: string;
  reasoningLow: string;
  reasoningMedium: string;
  reasoningHigh: string;
  rounds: string;
  edit: string;
  personaNote: string;
  toolsTitle: string;
  stepToolsTitle: string;
  stepToolsNote: string;
  toolsCount: string;
  toolsBlockedRoutes: string;
  toolsBlockedParallel: string;
  creativity: string;
  creativityHint: string;
  creativityDefault: string;
  creativityCustom: string;
  itemModel: string;
  itemModelHint: string;
  givesBack: string;
  reads: string;
  readsPlaceholder: string;
  /** The step's own instructions (its system message). */
  ownInstructions: string;
  ownInstructionsShort: string;
  ownInstructionsPlaceholder: string;
  /** A saved instruction replaces the step's own instructions. */
  savedInstructionUsed: string;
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
  loopExplain: string;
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
}

export const DEFAULT_LLM_STEP_LABELS: LlmStepLabels = {
  ...DEFAULT_HELPER_LABELS,
  modelAndInstruction: 'Model & instruction',
  noInstruction: 'No instruction',
  platformDefault: 'Platform default',
  vendorDefaultReasoning: 'Vendor default reasoning',
  reasoningNone: 'No reasoning',
  reasoningLow: 'Low reasoning',
  reasoningMedium: 'Medium reasoning',
  reasoningHigh: 'High reasoning',
  rounds: 'up to {count} rounds',
  edit: 'Edit',
  personaNote:
    'The instruction is the agent’s persona. The working rules below are sent before it.',
  toolsTitle: 'Tools it may call',
  stepToolsTitle: 'Tools this step may call',
  stepToolsNote:
    'Any LLM step can call tools now. Each step keeps its own tool history.',
  toolsCount: '{on} of {total} on',
  toolsBlockedRoutes:
    'A step that routes by a value can’t call tools. Call them in the step before, or in each route.',
  toolsBlockedParallel: 'Steps inside a Parallel branch can’t call tools yet.',
  creativity: 'Creativity',
  creativityHint: 'How much the wording may vary from run to run.',
  creativityDefault: 'Vendor default',
  creativityCustom: 'Custom ({value})',
  itemModel: 'Each item’s vendor and model',
  itemModelHint: 'The model changes for each item in the list.',
  givesBack: 'What it gives back',
  reads: 'What it reads',
  readsPlaceholder: 'What this step is given, e.g. the question',
  ownInstructions: 'Instructions for this step',
  ownInstructionsShort: 'Own instructions',
  ownInstructionsPlaceholder:
    'Without instructions, the step is told only: “You are a helpful assistant.”',
  savedInstructionUsed:
    'Uses the saved instruction “{name}”, picked under Model & instruction.',
  history: 'Includes the earlier chat',
  historyHint: 'The conversation’s earlier turns go before what it reads.',
  seeWhatsSent: 'See what’s sent',
  hideWhatsSent: 'Hide what’s sent',
  previewSample: 'Sample question',
  previewSampleDefault: 'What is the boiling point of water at sea level?',
  previewSystem: 'System message',
  previewMessage: 'Message',
  previewPersona:
    'The agent’s instruction (its persona) and working rules, with the person’s memories and today’s date.',
  previewSaved: 'The saved instruction “{name}”:',
  previewDefault: 'No instructions, so the runtime’s own:',
  previewHistoryContext:
    '‹The chat’s earlier turns, inside <conversation_context>…</conversation_context>›',
  previewHistoryTurns: '‹The chat’s earlier turns, as messages›',
  previewReplyFormat:
    'Reply format: the fields under “What it gives back”, as a JSON schema (a model without structured output gets it in the system message).',
  previewTools: 'It may call: {tools}.',
  searchesPerTurn: 'Searches per turn',
  searchesPerTurnHint:
    'After that, each later round gets one more search, up to {cap}.',
  searchesPerBranch: 'Searches per branch',
  searchesPerBranchHint: 'Each branch has its own budget.',
  howItWorks: 'How it works',
  howItWorksIntro:
    'Plain switches for how the agent works. Each one adds or removes a rule in its instructions.',
  groupBefore: 'Before answering',
  groupWhile: 'While working',
  groupStop: 'When to stop',
  groupAnswer: 'In the answer',
  usesTool: 'Uses {tool}',
  needsTool: 'Turn on {tool} in Tools to use this',
  viewAsText: 'View as text',
  hideText: 'Hide text',
  resetRules: 'Reset to recommended',
  rulesCount: '{on} of {total} rules on',
  loopLine:
    'Calls tools while the model asks for them, then answers · up to {count} rounds',
  loopExplain:
    'Each round the model sees “round n of {count}”. Three rounds before the cap it is told to wrap up. The last round runs without tools and answers with what it has.',
  rulesTextTitle: 'Working rules · text',
  rulesTextSubtitle: 'sent before the persona',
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
};

/** A step's vendor and model filled from each For each item. */
const ITEM_VENDOR = '{item.vendor}';
const ITEM_MODEL = '{item.model}';

/** The web search cap the runtime holds every turn to (Settings → Tools). */
const SEARCH_HARD_CAP = 5;
const SEARCHES_MAX = 20;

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
  /** The step's full settings form, under "Model & instruction". */
  settings: ReactNode;
  /** The agent check's values per step; undefined until the agent is saved. */
  readableKeys?: ReadableKeys;
  /** The account's helpers; without it the Helpers switch has no cards. */
  helperLibrary?: HelperLibrary;
  stepName?: (stepId: string) => string;
  colorOfType?: (nodeType: string) => string | undefined;
  labels?: Partial<LlmStepLabels>;
  'data-testid'?: string;
}

const GROUP_LABEL: Record<RuleGroup, keyof LlmStepLabels> = {
  before: 'groupBefore',
  while: 'groupWhile',
  stop: 'groupStop',
  answer: 'groupAnswer',
};

/** An LLM step opened in the Steps view: model, tools, working rules and the round cap. */
export default function LlmStepSettings({
  graph,
  id,
  onChange,
  onUpdate,
  instructions = [],
  settings,
  readableKeys,
  helperLibrary,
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
  const offered = toolsOffered(graph, id);
  const inFlow = isInFlow(graph, id);
  const loops = callsTools(graph, id);
  const rounds = Number(config.max_rounds) || graph.maxIterations;
  const prompt = harnessPromptOf(graph, id);
  const toolOn = (tool: ToolId) =>
    isToolOn(names, STEP_TOOLS.find(t => t.id === tool) as StepTool);

  const [modelOpen, setModelOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(true);
  const [givesBackOpen, setGivesBackOpen] = useState(true);
  const [readsOpen, setReadsOpen] = useState(true);
  const [instructionsOpen, setInstructionsOpen] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sample, setSample] = useState(labels.previewSampleDefault);
  const outputFields: OutputField[] = outputFieldsOf(config);
  // A step inside a For each over vendors can run on each item's own model.
  const place = placeOf(graph, id);
  const owner = place
    ? graph.nodes.find(n => n.nodeId === place.flowId)
    : undefined;
  const ownerItems =
    owner?.nodeType === 'FOR_EACH' && Array.isArray(parseConfig(owner).items)
      ? (parseConfig(owner).items as unknown[])
      : [];
  const itemsHaveModels =
    ownerItems.length > 0 &&
    ownerItems.every(
      item =>
        !!item &&
        typeof item === 'object' &&
        'vendor' in (item as object) &&
        'model' in (item as object)
    );
  const usesItemModel =
    config.vendor === ITEM_VENDOR && config.model_override === ITEM_MODEL;
  const creativity = creativityOf(config.temperature);
  const setConfig = (patch: Record<string, unknown>) => {
    const next = { ...config };
    Object.entries(patch).forEach(([key, value]) => {
      if (value === undefined) delete next[key];
      else next[key] = value;
    });
    onChange(setStepConfig(graph, id, JSON.stringify(next)));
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
    (config.model_override === ITEM_MODEL && labels.itemModel) ||
    (typeof preference.model === 'string' && preference.model) ||
    (typeof config.model_override === 'string' && config.model_override) ||
    labels.platformDefault;
  const reasoning =
    {
      none: labels.reasoningNone,
      low: labels.reasoningLow,
      medium: labels.reasoningMedium,
      high: labels.reasoningHigh,
    }[String(config.thinking_level)] ?? labels.vendorDefaultReasoning;
  const ownPrompt =
    typeof config.system_prompt === 'string' ? config.system_prompt : '';
  const instructionName =
    instructions.find(i => i.instructionId === instructionId)?.name ??
    instructionId;
  const modelSummary = [
    instructionId
      ? instructionName
      : ownPrompt.trim() && !answering
        ? labels.ownInstructionsShort
        : labels.noInstruction,
    model,
    reasoning,
    ...(loops ? [fill(labels.rounds, { count: rounds })] : []),
  ].join(' · ');

  const sectionHead = (
    title: string,
    open: boolean,
    toggle: () => void,
    key: string,
    aside?: string
  ) => (
    <button
      type="button"
      className={styles.sectionHead}
      aria-expanded={open}
      onClick={toggle}
      data-testid={`${testId}-${key}-toggle`}
    >
      <Icon
        src={ICONS.ALT_ARROW_RIGHT}
        size={12}
        className={open ? styles.chevronOpen : styles.chevron}
      />
      <span className={styles.sectionTitle}>{title}</span>
      {aside && <span className={styles.sectionAside}>{aside}</span>}
    </button>
  );

  const onCount = offered.filter(t => isToolOn(names, t)).length;
  const blocked =
    source.kind === 'blocked'
      ? source.reason === 'routes'
        ? labels.toolsBlockedRoutes
        : labels.toolsBlockedParallel
      : null;

  const searchesRow = (
    <div className={styles.searches}>
      <span className={styles.searchesLabel}>
        {inFlow ? labels.searchesPerBranch : labels.searchesPerTurn}
      </span>
      <input
        className={styles.searchesInput}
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
      <span className={styles.hint}>
        {inFlow
          ? labels.searchesPerBranchHint
          : fill(labels.searchesPerTurnHint, { cap: SEARCH_HARD_CAP })}
      </span>
    </div>
  );

  const rulesOnCount = WORKING_RULES.filter(r => isRuleOn(prompt, r.id)).length;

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
  const toolsOn = STEP_TOOLS.filter(t => isToolOn(names, t)).map(t => t.name);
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

  return (
    <div className={styles.settings} data-testid={testId}>
      <div className={styles.section}>
        {sectionHead(
          labels.modelAndInstruction,
          modelOpen,
          () => setModelOpen(o => !o),
          'model'
        )}
        {modelOpen ? (
          <div className={styles.modelBody}>
            {settings}
            {answering && (
              <span className={styles.hint}>{labels.personaNote}</span>
            )}
          </div>
        ) : (
          <div className={styles.summaryBox}>
            <span
              className={styles.summaryText}
              data-testid={`${testId}-model-summary`}
            >
              {modelSummary}
            </span>
            <button
              type="button"
              className={styles.link}
              onClick={() => setModelOpen(true)}
              data-testid={`${testId}-model-edit`}
            >
              {labels.edit}
            </button>
          </div>
        )}
        {itemsHaveModels && (
          <div className={styles.creativity}>
            <span className={styles.creativityText}>
              <span className={styles.fieldLabel}>{labels.itemModel}</span>
              <span className={styles.hint}>{labels.itemModelHint}</span>
            </span>
            <Switch
              checked={usesItemModel}
              onChange={on =>
                setConfig(
                  on
                    ? {
                        vendor: ITEM_VENDOR,
                        model_override: ITEM_MODEL,
                        model_preference: undefined,
                      }
                    : { vendor: undefined, model_override: undefined }
                )
              }
              label={labels.itemModel}
              data-testid={`${testId}-item-model`}
            />
          </div>
        )}
        <label className={styles.creativity}>
          <span className={styles.creativityText}>
            <span className={styles.fieldLabel}>{labels.creativity}</span>
            <span className={styles.hint}>{labels.creativityHint}</span>
          </span>
          <select
            className={styles.select}
            value={creativity}
            onChange={e => {
              const preset = CREATIVITY_PRESETS.find(
                p => p.id === e.target.value
              );
              if (preset) setConfig({ temperature: preset.value });
              else if (e.target.value === 'default') {
                setConfig({ temperature: undefined });
              }
            }}
            data-testid={`${testId}-creativity`}
          >
            <option value="default">{labels.creativityDefault}</option>
            {CREATIVITY_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            {creativity === 'custom' && (
              <option value="custom">
                {fill(labels.creativityCustom, {
                  value: String(config.temperature),
                })}
              </option>
            )}
          </select>
        </label>
      </div>

      {!answering && (
        <div className={styles.section}>
          {sectionHead(
            labels.ownInstructions,
            instructionsOpen,
            () => setInstructionsOpen(o => !o),
            'instructions'
          )}
          {instructionsOpen &&
            (instructionId ? (
              <span
                className={styles.hint}
                data-testid={`${testId}-instructions-saved`}
              >
                {fill(labels.savedInstructionUsed, { name: instructionName })}
              </span>
            ) : (
              <textarea
                className={styles.instructions}
                value={ownPrompt}
                onChange={e =>
                  setConfig({ system_prompt: e.target.value || undefined })
                }
                placeholder={labels.ownInstructionsPlaceholder}
                aria-label={labels.ownInstructions}
                rows={4}
                data-testid={`${testId}-instructions`}
              />
            ))}
        </div>
      )}

      <div className={styles.section}>
        {sectionHead(
          labels.reads,
          readsOpen,
          () => setReadsOpen(o => !o),
          'reads'
        )}
        {readsOpen && (
          <TemplateField
            value={
              typeof config.input_template === 'string'
                ? config.input_template
                : ''
            }
            onChange={text => setConfig({ input_template: text || undefined })}
            readable={readableKeys?.[id] ?? null}
            later={readableKeys?.[id] ? laterValues(id, readableKeys) : []}
            stepName={stepName}
            colorOfType={colorOfType}
            placeholder={labels.readsPlaceholder}
            aria-label={labels.reads}
            data-testid={`${testId}-reads`}
          />
        )}
        {readsOpen && (
          <>
            <div className={styles.creativity}>
              <span className={styles.creativityText}>
                <span className={styles.fieldLabel}>{labels.history}</span>
                <span className={styles.hint}>{labels.historyHint}</span>
              </span>
              <Switch
                checked={includesHistory(config)}
                onChange={on =>
                  setConfig({
                    include_conversation_history: on ? undefined : false,
                  })
                }
                label={labels.history}
                data-testid={`${testId}-history`}
              />
            </div>
            <button
              type="button"
              className={`${styles.link} ${styles.previewToggle}`}
              aria-expanded={previewOpen}
              onClick={() => setPreviewOpen(o => !o)}
              data-testid={`${testId}-preview-toggle`}
            >
              {previewOpen ? labels.hideWhatsSent : labels.seeWhatsSent}
            </button>
            {previewOpen && previewPanel}
          </>
        )}
      </div>

      <div className={styles.section}>
        {sectionHead(
          answering ? labels.toolsTitle : labels.stepToolsTitle,
          toolsOpen,
          () => setToolsOpen(o => !o),
          'tools',
          blocked
            ? undefined
            : fill(labels.toolsCount, { on: onCount, total: offered.length })
        )}
        {blocked ? (
          <span className={styles.hint} data-testid={`${testId}-tools-blocked`}>
            {blocked}
          </span>
        ) : toolsOpen ? (
          <div className={styles.toolRows}>
            {!answering && (
              <span className={styles.hint}>{labels.stepToolsNote}</span>
            )}
            {offered.map(tool => {
              const on = isToolOn(names, tool);
              return (
                <div key={tool.id} className={styles.toolRow}>
                  <div className={styles.toolLine}>
                    <span className={styles.toolText}>
                      <span className={styles.toolHead}>
                        <span className={styles.toolLabel}>{tool.label}</span>
                        <code className={styles.toolCode}>
                          {tool.names.join(' · ')}
                        </code>
                      </span>
                      <span className={styles.hint}>{tool.meaning}</span>
                    </span>
                    <Switch
                      checked={on}
                      onChange={value => toggleTool(tool, value)}
                      label={tool.label}
                      data-testid={`${testId}-tool-${tool.id}`}
                    />
                  </div>
                  {tool.id === 'web' && on && searchesRow}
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
        ) : (
          <div className={styles.toolChips}>
            {offered.map(tool => {
              const on = isToolOn(names, tool);
              return (
                <Chip
                  key={tool.id}
                  label={on ? `✓ ${tool.chip}` : tool.chip}
                  selected={on}
                  onClick={() => toggleTool(tool, !on)}
                  data-testid={`${testId}-tool-chip-${tool.id}`}
                />
              );
            })}
          </div>
        )}
      </div>

      <div className={styles.section}>
        {sectionHead(
          labels.givesBack,
          givesBackOpen,
          () => setGivesBackOpen(o => !o),
          'output'
        )}
        {givesBackOpen && (
          <OutputFieldsEditor
            fields={outputFields}
            onChange={fields =>
              setConfig({ output: fields.length ? fields : undefined })
            }
            data-testid={`${testId}-output`}
          />
        )}
      </div>

      {answering && (
        <div className={styles.section}>
          {sectionHead(
            labels.howItWorks,
            rulesOpen,
            () => setRulesOpen(o => !o),
            'rules'
          )}
          {rulesOpen && (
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
                        {WORKING_RULES.filter(r => r.group === group).map(
                          rule => {
                            const tool = STEP_TOOLS.find(
                              t => t.id === rule.needs
                            );
                            const available = !rule.needs || toolOn(rule.needs);
                            return (
                              <div
                                key={rule.id}
                                className={`${styles.ruleRow} ${
                                  hovered === rule.id
                                    ? styles.ruleRowHovered
                                    : ''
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
                                  </span>
                                  {tool && (
                                    <span className={styles.ruleHint}>
                                      {fill(
                                        available
                                          ? labels.usesTool
                                          : labels.needsTool,
                                        { tool: tool.name }
                                      )}
                                    </span>
                                  )}
                                </span>
                                <Switch
                                  checked={
                                    available && isRuleOn(prompt, rule.id)
                                  }
                                  disabled={!available}
                                  onChange={on =>
                                    setPrompt(setRule(prompt, rule.id, on))
                                  }
                                  label={rule.label}
                                  data-testid={`${testId}-rule-${rule.id}`}
                                />
                              </div>
                            );
                          }
                        )}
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
                <span
                  className={styles.sectionAside}
                  data-testid={`${testId}-rules-count`}
                >
                  {fill(labels.rulesCount, {
                    on: rulesOnCount,
                    total: WORKING_RULES.length,
                  })}
                </span>
              </div>
              {showText && (dock ? createPortal(rulesText, dock) : rulesText)}
            </>
          )}
        </div>
      )}

      {loops && (
        <div className={styles.loopBox} data-testid={`${testId}-loop`}>
          <span className={styles.loopLine}>
            <Icon
              src={ICONS.REFRESH_ICON}
              size={13}
              className={styles.loopIcon}
            />
            {fill(labels.loopLine, { count: rounds })}
          </span>
          <span className={styles.loopExplain}>
            {fill(labels.loopExplain, { count: rounds })}
          </span>
        </div>
      )}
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
        <span className={styles.textTitle}>{labels.rulesTextTitle}</span>
        <span className={styles.sectionAside}>{labels.rulesTextSubtitle}</span>
      </header>
      <div className={styles.textBody}>
        <div className={styles.rulesText} data-testid={`${testId}-body`}>
          {!runtimeShown && runtime}
          {parts}
        </div>
        <span className={styles.hint}>{labels.rulesTextNote}</span>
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
