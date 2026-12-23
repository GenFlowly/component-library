import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import styles from './AgentMaker.module.scss';
import PillButton from '../../common/PillButton/PillButton';
import { InputTextWithHint } from '../../common/InputTextWithHint/InputTextWithHint';
import InfoTip from '../../common/InfoTip/InfoTip';
import { Icon } from '../../common/Icon/Icon';
import { Grid, GridCol } from '../../common/Grid/Grid';
import { ICONS } from '../../../constants/icons';
import { InputSelectWithHint } from '../../common/InputSelectWithHint/InputSelectWithHint';
import TextEditor from '../TextEditorWidget/TextEditor';
import { parseNodeConfig } from '../GraphEditorWidget/serialization';
import {
  configFieldFor,
  fieldFamilies,
  splitFieldSuffix,
} from '../GraphEditorWidget/nodeSettings';
import NumberInput from '../AgentStepsWidget/NumberInput';
import VersionModeRadios from '../../common/VersionModeRadios/VersionModeRadios';
import {
  savedVersionText,
  SavedVersionTexts,
} from '../../common/VersionModeRadios/savedVersionText';
import {
  ConditionOption,
  ConditionType,
  DEFAULT_ROUTE_LABEL,
  NodeCatalogEntry,
  NodeConditional,
  NodeConfigField,
  TOOL_ROUTE_LABELS,
} from '../GraphEditorWidget/types';

/** Form values for a prompt-template agent (an instruction wrapped with generation settings). */
export interface AgentMakerValues {
  name: string;
  /** Id of the prompt instruction serving as the system prompt template. */
  instructionId: string;
  outputFormat: 'text' | 'json';
  /** Vendor id (e.g. "OPENAI"); '' = platform default / system failover. */
  vendor: string;
  /** Model for the chosen vendor; ignored when `vendor` is empty. */
  model: string;
  /**
   * Reasoning effort ('' = vendor default, or one of {@link THINKING_LEVELS}).
   * Stored as the node config's `thinking_level`; the graph runtime maps it to
   * each vendor's native control (OpenAI reasoning_effort, Anthropic adaptive
   * thinking effort, Gemini thinking budget/level).
   */
  thinkingLevel?: string;
  /** User-message template (e.g. "{{instructionText}}"). */
  inputTemplate: string;
}

/** Normalized reasoning depths the graph runtime accepts for thinking_level. */
export const THINKING_LEVELS = ['none', 'low', 'medium', 'high'] as const;

export const emptyAgentMakerValues = (): AgentMakerValues => ({
  name: '',
  instructionId: '',
  outputFormat: 'text',
  vendor: '',
  model: '',
  thinkingLevel: '',
  inputTemplate: '',
});

export interface AgentMakerInstructionOption extends SavedVersionTexts {
  id: string;
  name: string;
  version: number;
}

export interface AgentMakerVendorOption {
  /** Stable vendor id reported back through the form values. */
  id: string;
  label: string;
}

/** Per-action template-variable hint rendered under the form. */
export interface AgentMakerActionHint {
  /** Action display name (e.g. "Learn about User"). */
  action: string;
  variables: string[];
}

/** The graph node the node flavor edits. */
export interface AgentMakerNode {
  id: string;
  name: string;
  nodeType: string;
  /** Config JSON string. */
  config: string;
  conditional: NodeConditional | null;
  isEntry: boolean;
}

export interface AgentMakerStrings {
  titleCreate: string;
  titleEdit: (agentId: string) => string;
  nameHint: string;
  namePlaceholder: string;
  instructionHint: string;
  instructionPlaceholder: string;
  instructionOption: (option: AgentMakerInstructionOption) => string;
  outputFormatHint: string;
  outputFormatText: string;
  outputFormatJson: string;
  vendorHint: string;
  vendorDefaultOption: string;
  modelHint: string;
  /** The model of a step that runs on its For each item's vendor and model. */
  modelFromItem: string;
  modelPlaceholder: string;
  modelSelectPlaceholder: string;
  modelsLoadingPlaceholder: string;
  reasoningHint: string;
  reasoningDefaultOption: string;
  reasoningNone: string;
  reasoningLow: string;
  reasoningMedium: string;
  reasoningHigh: string;
  inputTemplateHint: string;
  inputTemplatePlaceholder: string;
  hintsTitle: string;
  submitCreate: string;
  submitEdit: string;
  submitting: string;
  cancel: string;
  modelRequired: string;
  saved: string;
  genericError: string;
  openInNewTab: string;
  // Node flavor
  nodeNameHint: string;
  setAsEntryPoint: string;
  instructionNone: string;
  followLatest: string;
  pinToVersion: string;
  /** A pinned version whose text the editor wasn't given; {version} is its number. */
  versionTextMissing: string;
  editInstruction: string;
  refreshInstructions: string;
  refreshingInstructions: string;
  refreshInstructionsFailed: string;
  createInstruction: string;
  createInlineInstruction: string;
  inlineInstruction: string;
  inlineInstructionPlaceholder: string;
  outputKeyHint: string;
  outputKeyHelp: string;
  inputTemplateHelp: string;
  conditionSectionLabel: string;
  conditionEnable: string;
  conditionTypeLabel: string;
  conditionTypeBool: string;
  conditionTypeListEmpty: string;
  conditionTypeValue: string;
  conditionTypeToolRoute: string;
  conditionPickLabel: string;
  routeListLabel: string;
  addRoute: string;
  removeRoute: string;
  includeDefaultRoute: string;
  saveAsPreset: string;
  deleteNode: string;
}

const DEFAULT_STRINGS: AgentMakerStrings = {
  titleCreate: 'New agent',
  titleEdit: agentId => `Edit agent ${agentId}`,
  nameHint: 'Name',
  namePlaceholder: 'e.g. Persona Generator v2',
  instructionHint: 'System Prompt',
  instructionPlaceholder: 'Select an instruction…',
  instructionOption: option =>
    `${option.name} (${option.id}, v${option.version})`,
  outputFormatHint: 'Output format',
  outputFormatText: 'Text',
  outputFormatJson: 'JSON',
  vendorHint: 'Model preference',
  vendorDefaultOption: 'Platform default',
  modelHint: 'Model',
  modelFromItem: 'Each item’s vendor and model',
  modelPlaceholder: 'e.g. gpt-5',
  modelSelectPlaceholder: 'Select a model…',
  modelsLoadingPlaceholder: 'Loading models…',
  reasoningHint: 'Reasoning effort',
  reasoningDefaultOption: 'Vendor default',
  reasoningNone: 'None (fastest)',
  reasoningLow: 'Low',
  reasoningMedium: 'Medium',
  reasoningHigh: 'High',
  inputTemplateHint: 'Input template',
  inputTemplatePlaceholder: 'e.g. {{instructionText}}',
  hintsTitle:
    'Available template variables (system prompt + input template) by action:',
  submitCreate: 'Create agent',
  submitEdit: 'Save changes',
  submitting: 'Saving…',
  cancel: 'Cancel',
  modelRequired: 'Pick a model for the selected vendor (or clear the vendor)',
  saved: 'Agent saved',
  genericError: 'Failed to save agent',
  openInNewTab: 'Open in new tab',
  // Node flavor
  nodeNameHint: 'Node name',
  setAsEntryPoint: 'Set as entry point',
  instructionNone: 'No instruction selected',
  followLatest: 'Follow latest version',
  pinToVersion: 'Pin to version',
  versionTextMissing:
    'Version {version} of this instruction isn’t available to show here.',
  editInstruction: 'Edit in Instructions ↗',
  refreshInstructions: 'Refresh',
  refreshingInstructions: 'Refreshing…',
  refreshInstructionsFailed: 'Couldn’t refresh the instructions. Try again.',
  createInstruction: '＋ Create new instruction…',
  createInlineInstruction: '＋ Create new inline instruction',
  inlineInstruction: 'Inline instruction',
  inlineInstructionPlaceholder:
    'What this step should do. Without an instruction it is told only: “You are a helpful assistant.”',
  outputKeyHint: 'Output key',
  outputKeyHelp: 'State key the node writes its output to',
  inputTemplateHelp: 'Template for the message passed into the node',
  conditionSectionLabel: 'Conditional routing',
  conditionEnable: 'Route by a condition',
  conditionTypeLabel: 'Condition type',
  conditionTypeBool: 'Boolean',
  conditionTypeListEmpty: 'List empty',
  conditionTypeValue: 'Value match',
  conditionTypeToolRoute: 'Tool route',
  conditionPickLabel: 'Condition key',
  routeListLabel: 'Routes',
  addRoute: '＋ Add route',
  removeRoute: 'Remove route',
  includeDefaultRoute: 'Include default route',
  saveAsPreset: 'Save as preset',
  deleteNode: 'Delete node',
};

export interface AgentMakerProps {
  // ── Agent flavor (standalone create/edit form) ──────────────────────────
  /** Pass to edit an existing agent; omit/null for create mode. */
  editing?: { agentId: string; initial: AgentMakerValues } | null;
  /** Instructions selectable as the system prompt template. */
  instructions?: AgentMakerInstructionOption[];
  /** Vendors selectable as a model preference. */
  vendors?: AgentMakerVendorOption[];
  /**
   * List the models available for a vendor (fetched lazily, cached per
   * vendor). Omit — or resolve an empty list / reject — and the model field
   * stays free-text.
   */
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  /** Per-action template-variable hints shown under the form. */
  variableHints?: AgentMakerActionHint[];
  /**
   * Persist the agent. Resolve a string to show it as the success message
   * (e.g. "Agent created: g-123"); throw to show the error message.
   * Required for the agent flavor; unused by the node flavor.
   */
  onSubmit?: (values: AgentMakerValues) => Promise<string | void>;
  /** Omit to hide the cancel button. */
  onCancel?: () => void;

  // ── Node flavor (graph-node settings, immediate-apply) ──────────────────
  /**
   * Pass to edit a graph node instead of a standalone agent. The visible
   * fields adapt to the node's type via `catalogEntry` and `configFields`.
   * Changes apply immediately through the node callbacks below — there is no
   * submit lifecycle. Mount with `key={node.id}` so per-node local state
   * (raw-JSON draft) resets when the selection changes.
   */
  node?: AgentMakerNode;
  /** Catalog entry of the node's type; `hasPrompt` shows the instruction fields. */
  catalogEntry?: NodeCatalogEntry;
  /** Config keys edited with dedicated inputs instead of the raw-JSON editor. */
  configFields?: NodeConfigField[];
  /** Suggestions for the conditional-routing key. */
  conditionOptions?: ConditionOption[];
  onRename?: (name: string) => void;
  /** Called with the node's full config JSON string on every field change. */
  onConfigChange?: (config: string) => void;
  onSetEntryPoint?: () => void;
  /**
   * `renames` maps old route labels to new ones so the editor can rewire
   * (rather than drop) the edges of renamed routes.
   */
  onConditionalChange?: (
    conditional: NodeConditional | null,
    renames?: Record<string, string>
  ) => void;
  onDeleteNode?: () => void;
  onRequestCreateInstruction?: () => void;
  /** Where a saved instruction is edited; adds a link that opens it in a new tab. */
  instructionEditHref?: (instructionId: string) => string;
  /**
   * Reloads `instructions`, e.g. after one was edited in another tab; adds a
   * Refresh button next to a saved instruction. A rejection shows
   * `refreshInstructionsFailed`.
   */
  onRefreshInstructions?: () => Promise<void> | void;
  onSaveAsPreset?: () => void;
  /** Hide the input template when the host edits it itself. @default true */
  showInputTemplate?: boolean;
  /** Hide the name field when the host edits the name itself. @default true */
  showName?: boolean;
  /**
   * The step runs on its For each item's vendor and model, so the vendor and
   * model fields give way to a line saying so.
   */
  modelFromItem?: boolean;
  /** Hide the output key when the host names the step's value itself. @default true */
  showOutputKey?: boolean;
  /**
   * 'stacked' puts each model field's label above it, two fields to a row.
   * @default 'inline'
   */
  modelFieldsLayout?: 'inline' | 'stacked';
  /** One more cell in the model fields' grid, after reasoning effort. */
  modelFieldsExtra?: React.ReactNode;

  // ── Shared ──────────────────────────────────────────────────────────────
  /**
   * URL of a standalone page hosting this form. When set, an "open in new
   * tab" action renders in the header; omit to hide it.
   */
  newTabHref?: string;
  /** Overrides for the built-in English strings (i18n hook-in point). */
  strings?: Partial<AgentMakerStrings>;
  /** Extra class(es) on the root card, e.g. to restyle it as a host panel. */
  className?: string;
  /** Base test id; fields derive suffixed ids. */
  'data-testid'?: string;
}

// ───────────────────────────────────────────────────────────────────────────
// Shared model preference (vendor + model) fields
// ───────────────────────────────────────────────────────────────────────────

/** Per-vendor model lists, fetched lazily and cached. */
function useVendorModels(
  getModelsForVendor?: (vendor: string) => Promise<string[]>
) {
  const [vendorModels, setVendorModels] = useState<Record<string, string[]>>(
    {}
  );
  const loadModelsForVendor = useCallback(
    async (vendor: string) => {
      if (!vendor || !getModelsForVendor) return;
      try {
        const models = await getModelsForVendor(vendor);
        setVendorModels(prev => ({ ...prev, [vendor]: models }));
      } catch {
        // No model list for this vendor — the field stays free-text.
        setVendorModels(prev => ({ ...prev, [vendor]: [] }));
      }
    },
    [getModelsForVendor]
  );
  return { vendorModels, loadModelsForVendor };
}

interface ModelPreferenceFieldsProps {
  vendor: string;
  model: string;
  vendors: AgentMakerVendorOption[];
  vendorModels: Record<string, string[]>;
  /** Whether a model-list loader was provided (drives the loading placeholder). */
  hasLoader: boolean;
  disabled?: boolean;
  /** Show the model field even with no vendor (legacy bare model strings). */
  allowBareModel?: boolean;
  /** The step runs on its For each item's vendor and model: no pickers. */
  fromItem?: boolean;
  /**
   * Reasoning effort ('' = vendor default). Pass with its handler to render
   * the select alongside the vendor/model pair; it is vendor-agnostic — the
   * runtime maps the normalized level to whichever vendor serves the call.
   */
  thinkingLevel?: string;
  onThinkingLevelChange?: (level: string) => void;
  onVendorChange: (vendor: string) => void;
  onModelChange: (model: string) => void;
  /** 'stacked': labels above the fields, at most two fields to a row. */
  layout?: 'inline' | 'stacked';
  /** A further cell after reasoning effort. */
  extra?: React.ReactNode;
  strings: AgentMakerStrings;
  testId: string;
}

/**
 * The vendor dropdown + model picker (+ reasoning effort), identical in both
 * flavors: each in its own cell of the caller's Grid, so a label never
 * squeezes its value (one per row when narrow, two from 640px, three from
 * 1024px; stacked fields stay at two).
 */
function ModelPreferenceFields({
  vendor,
  model,
  vendors,
  vendorModels,
  hasLoader,
  disabled = false,
  allowBareModel = false,
  fromItem = false,
  thinkingLevel,
  onThinkingLevelChange,
  onVendorChange,
  onModelChange,
  layout = 'inline',
  extra,
  strings,
  testId,
}: ModelPreferenceFieldsProps) {
  const cell =
    layout === 'stacked'
      ? ({ span: 12, md: 6 } as const)
      : ({ span: 12, md: 6, lg: 4 } as const);
  const models = vendor ? (vendorModels[vendor] ?? []) : [];
  const modelOptions = [
    // Keep the current model visible even if it's missing from the fetched
    // list (e.g. a deprecated model on an existing agent)
    ...(model && !models.includes(model)
      ? [{ label: model, value: model }]
      : []),
    ...models.map(m => ({ label: m, value: m })),
  ];
  const modelsKnown = vendor in vendorModels;
  const showModel = Boolean(vendor) || (allowBareModel && Boolean(model));

  return (
    <>
      <GridCol {...cell}>
        {fromItem ? (
          <InputTextWithHint
            layout={layout}
            hint={strings.modelHint}
            value={strings.modelFromItem}
            readOnly
            data-testid={`${testId}-model-from-item`}
          />
        ) : (
          <InputSelectWithHint
            layout={layout}
            hint={strings.vendorHint}
            placeholder={strings.vendorDefaultOption}
            value={vendor}
            onChange={onVendorChange}
            options={[
              { label: strings.vendorDefaultOption, value: '' },
              ...vendors.map(v => ({ label: v.label, value: v.id })),
            ]}
            data-testid={`${testId}-vendor`}
          />
        )}
      </GridCol>
      {showModel && !fromItem && (
        <GridCol {...cell}>
          {modelOptions.length > 0 && vendor ? (
            <InputSelectWithHint
              layout={layout}
              hint={strings.modelHint}
              placeholder={strings.modelSelectPlaceholder}
              value={model}
              onChange={onModelChange}
              options={modelOptions}
              data-testid={`${testId}-model`}
            />
          ) : (
            <InputTextWithHint
              layout={layout}
              hint={strings.modelHint}
              placeholder={
                modelsKnown || !hasLoader || !vendor
                  ? strings.modelPlaceholder
                  : strings.modelsLoadingPlaceholder
              }
              value={model}
              disabled={disabled}
              onChange={e => onModelChange(e.target.value)}
              data-testid={`${testId}-model`}
            />
          )}
        </GridCol>
      )}
      {onThinkingLevelChange && (
        <GridCol {...cell}>
          <InputSelectWithHint
            layout={layout}
            hint={strings.reasoningHint}
            placeholder={strings.reasoningDefaultOption}
            value={thinkingLevel ?? ''}
            onChange={onThinkingLevelChange}
            options={[
              { label: strings.reasoningDefaultOption, value: '' },
              { label: strings.reasoningNone, value: 'none' },
              { label: strings.reasoningLow, value: 'low' },
              { label: strings.reasoningMedium, value: 'medium' },
              { label: strings.reasoningHigh, value: 'high' },
            ]}
            data-testid={`${testId}-thinking`}
          />
        </GridCol>
      )}
      {extra && <GridCol {...cell}>{extra}</GridCol>}
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Node flavor
// ───────────────────────────────────────────────────────────────────────────

/** The instruction dropdown's values for the step's inline instruction. */
const INLINE_INSTRUCTION = '__inline__';
const CREATE_INLINE_INSTRUCTION = '__create_inline__';

/** Route labels of a freshly enabled condition of the given type. */
function defaultRoutesFor(type: ConditionType): string[] {
  if (type === 'value') return [DEFAULT_ROUTE_LABEL];
  if (type === 'tool_route') return [...TOOL_ROUTE_LABELS];
  return ['true', 'false'];
}

interface NodeFlavorProps {
  node: AgentMakerNode;
  catalogEntry?: NodeCatalogEntry;
  configFields: NodeConfigField[];
  instructions: AgentMakerInstructionOption[];
  vendors: AgentMakerVendorOption[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  conditionOptions: ConditionOption[];
  strings: AgentMakerStrings;
  testId: string;
  onRename?: (name: string) => void;
  onConfigChange?: (config: string) => void;
  onSetEntryPoint?: () => void;
  onConditionalChange?: (
    conditional: NodeConditional | null,
    renames?: Record<string, string>
  ) => void;
  onDeleteNode?: () => void;
  onRequestCreateInstruction?: () => void;
  instructionEditHref?: (instructionId: string) => string;
  onRefreshInstructions?: () => Promise<void> | void;
  onSaveAsPreset?: () => void;
  showInputTemplate: boolean;
  showName: boolean;
  modelFromItem: boolean;
  showOutputKey: boolean;
  modelFieldsLayout: 'inline' | 'stacked';
  modelFieldsExtra?: React.ReactNode;
}

/**
 * Whether a node's card has a field to show. A step whose settings all live
 * in its own card (a For each, a tool step in the Steps view) has none.
 */
function nodeHasSettings({
  catalogEntry,
  configFields,
  showName,
  onSetEntryPoint,
  onConditionalChange,
  onSaveAsPreset,
  onDeleteNode,
}: Pick<
  NodeFlavorProps,
  | 'catalogEntry'
  | 'configFields'
  | 'showName'
  | 'onSetEntryPoint'
  | 'onConditionalChange'
  | 'onSaveAsPreset'
  | 'onDeleteNode'
>): boolean {
  return (
    showName ||
    (catalogEntry?.hasPrompt ?? false) ||
    (catalogEntry?.kind ?? 'llm') === 'llm' ||
    configFields.length > 0 ||
    !!onSetEntryPoint ||
    !!onConditionalChange ||
    !!onSaveAsPreset ||
    !!onDeleteNode
  );
}

function NodeFlavor({
  node,
  catalogEntry,
  configFields,
  instructions,
  vendors,
  getModelsForVendor,
  conditionOptions,
  strings,
  testId,
  onRename,
  onConfigChange,
  onSetEntryPoint,
  onConditionalChange,
  onDeleteNode,
  onRequestCreateInstruction,
  instructionEditHref,
  onRefreshInstructions,
  onSaveAsPreset,
  showInputTemplate,
  showName,
  modelFromItem,
  showOutputKey,
  modelFieldsLayout,
  modelFieldsExtra,
}: NodeFlavorProps) {
  const parsed = useMemo(() => parseNodeConfig(node.config), [node.config]);
  const [refresh, setRefresh] = useState<'idle' | 'busy' | 'failed'>('idle');

  const refreshInstructions = async () => {
    setRefresh('busy');
    try {
      await onRefreshInstructions?.();
      setRefresh('idle');
    } catch {
      setRefresh('failed');
    }
  };

  const { vendorModels, loadModelsForVendor } =
    useVendorModels(getModelsForVendor);

  // Vendor + model, seeded from the canonical model_preference (falling back
  // to a legacy bare model_override string). The component remounts per node
  // (key={node.id}), so a one-time seed is enough.
  const [modelPref, setModelPref] = useState<{
    vendor: string;
    model: string;
  }>(() => {
    const mp = parsed.model_preference;
    if (mp && typeof mp === 'object' && !Array.isArray(mp)) {
      const { vendor, model } = mp as { vendor?: unknown; model?: unknown };
      return {
        vendor: typeof vendor === 'string' ? vendor : '',
        model: typeof model === 'string' ? model : '',
      };
    }
    return {
      vendor: '',
      model:
        typeof parsed.model_override === 'string' ? parsed.model_override : '',
    };
  });

  useEffect(() => {
    if (modelPref.vendor) void loadModelsForVendor(modelPref.vendor);
    // Seed-time load only — vendor changes load explicitly below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * model_preference {vendor, model} is the source of truth; the model is
   * mirrored into model_override, the key the graph runtime reads.
   */
  const applyModelPreference = (vendor: string, model: string) => {
    const trimmed = model.trim();
    if (vendor && trimmed) {
      updateConfig({
        model_preference: { vendor, model: trimmed },
        model_override: trimmed,
      });
    } else if (!vendor && trimmed) {
      // Legacy bare model string (no vendor known)
      updateConfig({ model_preference: undefined, model_override: trimmed });
    } else {
      updateConfig({ model_preference: undefined, model_override: undefined });
    }
  };

  const updateConfig = (patch: Record<string, unknown>) => {
    const next: Record<string, unknown> = { ...parsed };
    Object.keys(patch).forEach(key => {
      if (patch[key] === undefined) {
        delete next[key];
      } else {
        next[key] = patch[key];
      }
    });
    onConfigChange?.(JSON.stringify(next));
  };

  const thinkingLevel =
    typeof parsed.thinking_level === 'string' ? parsed.thinking_level : '';

  const instructionId =
    typeof parsed.instruction_id === 'string' ? parsed.instruction_id : '';
  const instructionVersion =
    typeof parsed.instruction_version === 'number'
      ? parsed.instruction_version
      : null;
  const inputTemplate =
    typeof parsed.input_template === 'string' ? parsed.input_template : '';
  const outputKey =
    typeof parsed.output_key === 'string' ? parsed.output_key : '';

  const selectedInstruction = instructions.find(i => i.id === instructionId);
  const savedText = savedVersionText(
    selectedInstruction,
    selectedInstruction?.version,
    instructionVersion
  );

  // An inline instruction is text kept on the step (system_prompt). The step
  // that writes the reply runs on the agent's persona, so it has none.
  const systemPrompt =
    typeof parsed.system_prompt === 'string' ? parsed.system_prompt : '';
  const canInline = outputKey !== 'generated_response';
  const [inlineOpen, setInlineOpen] = useState(systemPrompt !== '');
  const inline =
    canInline && !instructionId && (inlineOpen || systemPrompt !== '');
  const inlineRef = useRef<HTMLTextAreaElement>(null);
  const [focusInline, setFocusInline] = useState(false);
  useEffect(() => {
    if (!focusInline) return;
    inlineRef.current?.focus();
    setFocusInline(false);
  }, [focusInline]);

  const createInline = () => {
    setInlineOpen(true);
    setFocusInline(true);
    if (instructionId) {
      updateConfig({
        instruction_id: undefined,
        instruction_version: undefined,
      });
    }
  };

  const selectInstruction = (id: string) => {
    if (id === INLINE_INSTRUCTION) return;
    const option = instructions.find(i => i.id === id);
    // A saved instruction replaces the step's inline instruction.
    updateConfig({
      instruction_id: id,
      instruction_version:
        instructionVersion === null ? null : (option?.version ?? 1),
      system_prompt: undefined,
    });
    setInlineOpen(false);
  };

  const conditional = node.conditional;
  const conditionKeyListId = `${testId}-condition-keys-${node.id}`;

  /** Editable (non-default) route labels of a `value` condition. */
  const valueRoutes = conditional
    ? conditional.routes.filter(label => label !== DEFAULT_ROUTE_LABEL)
    : [];
  const hasDefaultRoute =
    conditional?.routes.includes(DEFAULT_ROUTE_LABEL) ?? false;

  const changeConditionType = (value: string) => {
    if (!conditional) return;
    const type = value as ConditionType;
    if (type === conditional.type) return;
    let routes = conditional.routes;
    let key = conditional.key;
    if (type === 'tool_route') {
      routes = [...TOOL_ROUTE_LABELS];
      // The runtime ignores the key for tool_route; keep the serialized spec
      // self-describing.
      key = 'tool_calls';
    } else if (type !== 'value') {
      routes = ['true', 'false'];
    } else if (routes.length === 0) {
      routes = defaultRoutesFor('value');
    }
    // bool ↔ value keeps matching labels' edges (true/false survive as
    // value labels); everything else is dropped by the editor.
    onConditionalChange?.({ ...conditional, type, key, routes });
  };

  const changeConditionKey = (key: string) => {
    if (!conditional) return;
    const next: NodeConditional = { ...conditional, key };
    // Picking a suggestion adopts its type — but never silently discards a
    // custom value-route setup.
    const match = conditionOptions.find(o => o.key === key);
    if (
      match &&
      match.type !== conditional.type &&
      match.type !== 'value' &&
      conditional.type !== 'value'
    ) {
      next.type = match.type;
    }
    onConditionalChange?.(next);
  };

  const renameRoute = (oldLabel: string, newLabel: string) => {
    if (!conditional || newLabel === DEFAULT_ROUTE_LABEL) return;
    onConditionalChange?.(
      {
        ...conditional,
        routes: conditional.routes.map(l => (l === oldLabel ? newLabel : l)),
      },
      { [oldLabel]: newLabel }
    );
  };

  const addRoute = () => {
    if (!conditional) return;
    let n = valueRoutes.length + 1;
    while (conditional.routes.includes(`route${n}`)) n += 1;
    // The default route stays last.
    onConditionalChange?.({
      ...conditional,
      routes: [
        ...valueRoutes,
        `route${n}`,
        ...(hasDefaultRoute ? [DEFAULT_ROUTE_LABEL] : []),
      ],
    });
  };

  const removeRoute = (label: string) => {
    if (!conditional) return;
    onConditionalChange?.({
      ...conditional,
      routes: conditional.routes.filter(l => l !== label),
    });
  };

  const toggleDefaultRoute = (include: boolean) => {
    if (!conditional) return;
    onConditionalChange?.({
      ...conditional,
      routes: include
        ? [...valueRoutes, DEFAULT_ROUTE_LABEL]
        : [...valueRoutes],
    });
  };

  const hasPrompt = catalogEntry?.hasPrompt ?? false;
  // Template, model and reasoning are LLM settings; other step types show only their own fields.
  const isLlm = (catalogEntry?.kind ?? 'llm') === 'llm';
  // A coding agent step has a Prompt and a Response name too, but no model call of ours.
  const isCoding = catalogEntry?.kind === 'coding';

  const inputTemplateField = (
    <div className={styles.templateField}>
      <span className={styles.fieldLabel}>
        {strings.inputTemplateHint}
        <InfoTip
          text={strings.inputTemplateHelp}
          data-testid={`${testId}-input-template-info`}
        />
      </span>
      <TextEditor
        id={`${testId}-input-template-${node.id}`}
        value={inputTemplate}
        onChange={value => updateConfig({ input_template: value || undefined })}
        disableCache={true}
        height="8rem"
        fullWidth
        data-testid={`${testId}-input-template`}
      />
    </div>
  );

  const instructionSelectOptions = [
    ...(canInline
      ? [
          {
            label: strings.createInlineInstruction,
            value: CREATE_INLINE_INSTRUCTION,
            isCta: true,
            ctaAction: createInline,
          },
        ]
      : []),
    ...(inline
      ? [{ label: strings.inlineInstruction, value: INLINE_INSTRUCTION }]
      : []),
    // Keep an unknown stored id visible so the select doesn't silently blank
    ...(instructionId && !selectedInstruction
      ? [{ label: instructionId, value: instructionId }]
      : []),
    ...instructions.map(option => ({ label: option.name, value: option.id })),
    ...(!canInline && onRequestCreateInstruction
      ? [
          {
            label: strings.createInstruction,
            value: '__create__',
            isCta: true,
            ctaAction: onRequestCreateInstruction,
          },
        ]
      : []),
  ];

  return (
    <>
      {showName && (
        <InputTextWithHint
          hint={strings.nodeNameHint}
          value={node.name}
          onChange={e => onRename?.(e.target.value)}
          data-testid={`${testId}-name`}
        />
      )}

      {onSetEntryPoint && (
        <div className={styles.actions}>
          <PillButton
            label={strings.setAsEntryPoint}
            variant="secondary"
            disabled={node.isEntry}
            onClick={() => onSetEntryPoint()}
            data-testid={`${testId}-set-entry`}
          />
        </div>
      )}

      {hasPrompt && (
        <section className={styles.section}>
          <InputSelectWithHint
            hint={strings.instructionHint}
            placeholder={strings.instructionNone}
            value={instructionId || (inline ? INLINE_INSTRUCTION : '')}
            onChange={selectInstruction}
            options={instructionSelectOptions}
            data-testid={`${testId}-instruction`}
          />

          {inline && (
            <textarea
              ref={inlineRef}
              className={styles.inlineInstruction}
              value={systemPrompt}
              onChange={e =>
                updateConfig({ system_prompt: e.target.value || undefined })
              }
              placeholder={strings.inlineInstructionPlaceholder}
              aria-label={strings.inlineInstruction}
              rows={5}
              data-testid={`${testId}-inline-instruction`}
            />
          )}

          {instructionId && (
            <VersionModeRadios
              version={instructionVersion}
              latestVersion={selectedInstruction?.version}
              onChange={version =>
                updateConfig({ instruction_version: version })
              }
              name={`${testId}-instruction-version-${node.id}`}
              labels={{
                followLatest: strings.followLatest,
                pinToVersion: strings.pinToVersion,
              }}
              data-testid={testId}
            />
          )}

          {selectedInstruction &&
            (savedText !== undefined ? (
              <div
                className={styles.savedInstruction}
                data-testid={`${testId}-instruction-preview`}
              >
                {savedText}
              </div>
            ) : (
              <p
                className={styles.versionTextMissing}
                data-testid={`${testId}-instruction-preview-missing`}
              >
                {strings.versionTextMissing.replace(
                  '{version}',
                  String(instructionVersion)
                )}
              </p>
            ))}

          {selectedInstruction &&
            (instructionEditHref || onRefreshInstructions) && (
              <div className={styles.instructionActions}>
                {instructionEditHref && (
                  <a
                    href={instructionEditHref(selectedInstruction.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.linkButton}
                    data-testid={`${testId}-instruction-edit`}
                  >
                    {strings.editInstruction}
                  </a>
                )}
                {onRefreshInstructions && (
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={refreshInstructions}
                    disabled={refresh === 'busy'}
                    data-testid={`${testId}-instruction-refresh`}
                  >
                    <Icon src={ICONS.REFRESH_ICON} size={14} />
                    {refresh === 'busy'
                      ? strings.refreshingInstructions
                      : strings.refreshInstructions}
                  </button>
                )}
                {refresh === 'failed' && (
                  <span
                    className={styles.refreshFailed}
                    role="alert"
                    data-testid={`${testId}-instruction-refresh-failed`}
                  >
                    {strings.refreshInstructionsFailed}
                  </span>
                )}
              </div>
            )}
        </section>
      )}

      {isCoding && showInputTemplate && inputTemplateField}

      {isLlm && (
        <>
          {showInputTemplate && inputTemplateField}

          <Grid gap="sm" data-testid={`${testId}-model-row`}>
            <ModelPreferenceFields
              vendor={modelPref.vendor}
              model={modelPref.model}
              vendors={vendors}
              vendorModels={vendorModels}
              hasLoader={Boolean(getModelsForVendor)}
              allowBareModel
              fromItem={modelFromItem}
              thinkingLevel={thinkingLevel}
              onThinkingLevelChange={level =>
                updateConfig({ thinking_level: level || undefined })
              }
              onVendorChange={vendor => {
                setModelPref({ vendor, model: '' });
                if (vendor && !(vendor in vendorModels)) {
                  void loadModelsForVendor(vendor);
                }
                applyModelPreference(vendor, '');
              }}
              onModelChange={model => {
                setModelPref(prev => ({ ...prev, model }));
                applyModelPreference(modelPref.vendor, model);
              }}
              layout={modelFieldsLayout}
              extra={modelFieldsExtra}
              strings={strings}
              testId={testId}
            />
          </Grid>
        </>
      )}

      {(hasPrompt || isCoding) && showOutputKey && (
        <div className={styles.templateField}>
          <InputTextWithHint
            hint={strings.outputKeyHint}
            info={strings.outputKeyHelp}
            value={outputKey}
            onChange={e =>
              updateConfig({ output_key: e.target.value || undefined })
            }
            data-testid={`${testId}-output-key`}
          />
        </div>
      )}

      {configFields.map(declared => {
        const field = configFieldFor(declared, parsed);
        const raw = parsed[field.key];
        const note = field.note && (
          <span
            className={`${styles.fieldHint} ${styles.fieldNote}`}
            data-testid={`${testId}-field-${field.key}-note`}
          >
            {field.note}
          </span>
        );
        if (field.type === 'select') {
          const cap = typeof raw === 'string' ? field.capped?.[raw] : undefined;
          const saved = splitFieldSuffix(
            typeof raw === 'string' ? raw : '',
            field.suffix
          );
          const shown = cap?.value ?? saved.value;
          const chosen = field.options?.find(option => option.value === shown);
          const unlisted = !cap && shown && !chosen ? shown : undefined;
          const explained = cap?.hint ?? chosen?.hint;
          const suffixOptions = field.suffix?.options.filter(
            option =>
              !chosen?.suffixes ||
              chosen.suffixes.includes(option.value) ||
              option.value === saved.suffix
          );
          const suffixChosen = field.suffix?.options.find(
            option => option.value === saved.suffix
          );
          const families = field.family ? fieldFamilies(field.options) : [];
          const grouped = families.some(entry => 'family' in entry);
          const family = chosen?.family
            ? families.find(
                entry => 'family' in entry && entry.family === chosen.family
              )
            : undefined;
          const familyChoices =
            family && 'family' in family ? family.options : undefined;
          const write = (value: string, suffix: string) =>
            updateConfig({
              [field.key]: value
                ? suffix
                  ? `${value} ${suffix}`
                  : value
                : undefined,
            });
          // Another choice keeps the suffix when it takes it too.
          const pick = (value: string) => {
            const next = field.options?.find(option => option.value === value);
            write(
              value,
              !next?.suffixes || next.suffixes.includes(saved.suffix)
                ? saved.suffix
                : ''
            );
          };
          const info = field.hint && (
            <InfoTip
              text={field.hint}
              data-testid={`${testId}-field-${field.key}-info`}
            />
          );
          const explanation = explained && (
            <span
              className={styles.fieldHint}
              data-testid={`${testId}-field-${field.key}-explained`}
            >
              {explained}
            </span>
          );
          const empty = (field.placeholder || !field.options?.length) && (
            <option value="">{field.placeholder ?? ''}</option>
          );
          return (
            <React.Fragment key={field.key}>
              {grouped && field.family ? (
                <>
                  <label className={styles.fieldLabel}>
                    <span>
                      {field.family.label}
                      {info}
                    </span>
                    <select
                      className={styles.plainInput}
                      value={familyChoices ? familyChoices[0].value : shown}
                      onChange={e => pick(e.target.value)}
                      data-testid={`${testId}-field-${field.key}-family`}
                    >
                      {empty}
                      {unlisted && <option value={unlisted}>{unlisted}</option>}
                      {families.map(entry =>
                        'family' in entry ? (
                          <option
                            key={`family:${entry.family}`}
                            value={entry.options[0].value}
                          >
                            {entry.family}
                          </option>
                        ) : (
                          <option
                            key={entry.option.value}
                            value={entry.option.value}
                          >
                            {entry.option.label}
                          </option>
                        )
                      )}
                    </select>
                    {!familyChoices && explanation}
                    {!familyChoices && note}
                  </label>
                  {familyChoices && (
                    <label className={styles.fieldLabel}>
                      <span>{field.label}</span>
                      <select
                        className={styles.plainInput}
                        value={shown}
                        onChange={e => pick(e.target.value)}
                        data-testid={`${testId}-field-${field.key}`}
                      >
                        {familyChoices.map(option => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      {explanation}
                      {note}
                    </label>
                  )}
                </>
              ) : (
                <label className={styles.fieldLabel}>
                  <span>
                    {field.label}
                    {info}
                  </span>
                  <select
                    className={styles.plainInput}
                    value={shown}
                    onChange={e => pick(e.target.value)}
                    data-testid={`${testId}-field-${field.key}`}
                  >
                    {empty}
                    {unlisted && <option value={unlisted}>{unlisted}</option>}
                    {field.options?.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {explanation}
                  {note}
                </label>
              )}
              {field.suffix && suffixOptions && shown && !cap && (
                <label className={styles.fieldLabel}>
                  <span>
                    {field.suffix.label}
                    {field.suffix.hint && (
                      <InfoTip
                        text={field.suffix.hint}
                        data-testid={`${testId}-field-${field.key}-suffix-info`}
                      />
                    )}
                  </span>
                  <select
                    className={styles.plainInput}
                    value={saved.suffix}
                    onChange={e => write(shown, e.target.value)}
                    data-testid={`${testId}-field-${field.key}-suffix`}
                  >
                    <option value="">{field.suffix.placeholder}</option>
                    {suffixOptions.map(option => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {suffixChosen?.hint && (
                    <span
                      className={styles.fieldHint}
                      data-testid={`${testId}-field-${field.key}-suffix-explained`}
                    >
                      {suffixChosen.hint}
                    </span>
                  )}
                </label>
              )}
            </React.Fragment>
          );
        }
        if (field.type === 'boolean') {
          return (
            <label key={field.key} className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={raw === true}
                onChange={e =>
                  updateConfig({ [field.key]: e.target.checked || undefined })
                }
                data-testid={`${testId}-field-${field.key}`}
              />
              {field.label}
              {field.hint && (
                <InfoTip
                  text={field.hint}
                  data-testid={`${testId}-field-${field.key}-info`}
                />
              )}
            </label>
          );
        }
        const value = typeof raw === 'string' ? raw : '';
        return (
          <label key={field.key} className={styles.fieldLabel}>
            <span>
              {field.label}
              {field.hint && (
                <InfoTip
                  text={field.hint}
                  data-testid={`${testId}-field-${field.key}-info`}
                />
              )}
            </span>
            {field.type === 'number' ? (
              <NumberInput
                className={styles.plainInput}
                value={typeof raw === 'number' ? raw : undefined}
                min={field.min}
                max={field.max}
                integer={field.integer}
                placeholder={field.placeholder}
                onChange={next => updateConfig({ [field.key]: next })}
                data-testid={`${testId}-field-${field.key}`}
              />
            ) : (
              <input
                className={styles.plainInput}
                type={field.type}
                value={value}
                placeholder={field.placeholder}
                onChange={e =>
                  updateConfig({ [field.key]: e.target.value || undefined })
                }
                data-testid={`${testId}-field-${field.key}`}
              />
            )}
            {note}
          </label>
        );
      })}

      {onConditionalChange && (
        <section className={styles.section}>
          <span className={styles.fieldLabel}>
            {strings.conditionSectionLabel}
          </span>
          <label className={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={conditional !== null}
              onChange={e => {
                if (!e.target.checked) {
                  onConditionalChange?.(null);
                  return;
                }
                // Seed from the first suggestion when available; arbitrary
                // keys are legal, so no suggestions is fine too.
                const first: ConditionOption | undefined = conditionOptions[0];
                const type = first?.type ?? 'bool';
                onConditionalChange?.({
                  key: first?.key ?? '',
                  type,
                  routes: defaultRoutesFor(type),
                });
              }}
              data-testid={`${testId}-conditional-toggle`}
            />
            {strings.conditionEnable}
          </label>
          {conditional && (
            <>
              <InputSelectWithHint
                hint={strings.conditionTypeLabel}
                value={conditional.type}
                onChange={changeConditionType}
                options={[
                  { label: strings.conditionTypeBool, value: 'bool' },
                  {
                    label: strings.conditionTypeListEmpty,
                    value: 'list_empty',
                  },
                  { label: strings.conditionTypeValue, value: 'value' },
                  {
                    label: strings.conditionTypeToolRoute,
                    value: 'tool_route',
                  },
                ]}
                data-testid={`${testId}-condition-type`}
              />

              {/* tool_route inspects tool_calls directly — no condition key. */}
              {conditional.type !== 'tool_route' && (
                <label className={styles.fieldLabel}>
                  {strings.conditionPickLabel}
                  <input
                    className={styles.plainInput}
                    list={conditionKeyListId}
                    value={conditional.key}
                    onChange={e => changeConditionKey(e.target.value)}
                    data-testid={`${testId}-condition-key`}
                  />
                  <datalist id={conditionKeyListId}>
                    {conditionOptions.map(option => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </datalist>
                </label>
              )}

              {conditional.type === 'value' && (
                <>
                  <span className={styles.fieldLabel}>
                    {strings.routeListLabel}
                  </span>
                  {valueRoutes.map((label, index) => (
                    <div
                      // Index keys keep focus stable while a label is typed.
                      // eslint-disable-next-line react/no-array-index-key
                      key={index}
                      className={styles.routeRow}
                    >
                      <input
                        className={styles.plainInput}
                        value={label}
                        onChange={e => renameRoute(label, e.target.value)}
                        data-testid={`${testId}-route-${index}`}
                      />
                      <button
                        type="button"
                        className={styles.iconBtn}
                        onClick={() => removeRoute(label)}
                        disabled={conditional.routes.length <= 1}
                        aria-label={strings.removeRoute}
                        title={strings.removeRoute}
                        data-testid={`${testId}-route-${index}-remove`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className={styles.linkButton}
                    onClick={addRoute}
                    data-testid={`${testId}-route-add`}
                  >
                    {strings.addRoute}
                  </button>
                  <label className={styles.checkboxLabel}>
                    <input
                      type="checkbox"
                      checked={hasDefaultRoute}
                      onChange={e => toggleDefaultRoute(e.target.checked)}
                      data-testid={`${testId}-route-default-toggle`}
                    />
                    {strings.includeDefaultRoute}
                  </label>
                </>
              )}
            </>
          )}
        </section>
      )}

      {(onSaveAsPreset || onDeleteNode) && (
        <div className={styles.actions}>
          {onSaveAsPreset && (
            <PillButton
              label={strings.saveAsPreset}
              variant="secondary"
              onClick={onSaveAsPreset}
              data-testid={`${testId}-save-preset`}
            />
          )}
          {onDeleteNode && (
            <PillButton
              label={strings.deleteNode}
              variant="danger"
              onClick={onDeleteNode}
              data-testid={`${testId}-delete`}
            />
          )}
        </div>
      )}
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Agent flavor
// ───────────────────────────────────────────────────────────────────────────

interface AgentFlavorProps {
  editing: { agentId: string; initial: AgentMakerValues } | null;
  instructions: AgentMakerInstructionOption[];
  vendors: AgentMakerVendorOption[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  variableHints?: AgentMakerActionHint[];
  onSubmit?: (values: AgentMakerValues) => Promise<string | void>;
  onCancel?: () => void;
  strings: AgentMakerStrings;
  testId: string;
}

function AgentFlavor({
  editing,
  instructions,
  vendors,
  getModelsForVendor,
  variableHints,
  onSubmit,
  onCancel,
  strings,
  testId,
}: AgentFlavorProps) {
  const [form, setForm] = useState<AgentMakerValues>(
    editing?.initial ?? emptyAgentMakerValues()
  );
  const updateForm = (patch: Partial<AgentMakerValues>) =>
    setForm(prev => ({ ...prev, ...patch }));

  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<'success' | 'error' | null>(
    null
  );
  const { vendorModels, loadModelsForVendor } =
    useVendorModels(getModelsForVendor);

  // Sync the form with the agent the parent wants edited (or reset to create
  // mode when it clears).
  useEffect(() => {
    setMessage(null);
    setMessageKind(null);
    setForm(editing?.initial ?? emptyAgentMakerValues());
    if (editing?.initial.vendor)
      void loadModelsForVendor(editing.initial.vendor);
  }, [editing, loadModelsForVendor]);

  const handleSubmit = async () => {
    if (busy || !form.name.trim() || !form.instructionId || !onSubmit) return;
    if (form.vendor && !form.model.trim()) {
      setMessage(strings.modelRequired);
      setMessageKind('error');
      return;
    }
    setBusy(true);
    setMessage(null);
    setMessageKind(null);
    try {
      const result = await onSubmit({
        ...form,
        name: form.name.trim(),
        model: form.vendor ? form.model.trim() : '',
      });
      setMessage(result ?? strings.saved);
      setMessageKind('success');
    } catch (e) {
      setMessage(
        e instanceof Error && e.message ? e.message : strings.genericError
      );
      setMessageKind('error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <InputTextWithHint
        hint={strings.nameHint}
        placeholder={strings.namePlaceholder}
        value={form.name}
        disabled={busy}
        onChange={e => updateForm({ name: e.target.value })}
        data-testid={`${testId}-name`}
      />

      <InputSelectWithHint
        hint={strings.instructionHint}
        placeholder={strings.instructionPlaceholder}
        value={form.instructionId}
        onChange={value => updateForm({ instructionId: value })}
        options={instructions.map(option => ({
          label: strings.instructionOption(option),
          value: option.id,
        }))}
        data-testid={`${testId}-instruction`}
      />

      <Grid gap="sm" data-testid={`${testId}-model-row`}>
        <GridCol span={12} md={6} lg={4}>
          <InputSelectWithHint
            hint={strings.outputFormatHint}
            value={form.outputFormat}
            onChange={value =>
              updateForm({ outputFormat: value === 'json' ? 'json' : 'text' })
            }
            options={[
              { label: strings.outputFormatText, value: 'text' },
              { label: strings.outputFormatJson, value: 'json' },
            ]}
            data-testid={`${testId}-output-format`}
          />
        </GridCol>
        <ModelPreferenceFields
          vendor={form.vendor}
          model={form.model}
          vendors={vendors}
          vendorModels={vendorModels}
          hasLoader={Boolean(getModelsForVendor)}
          disabled={busy}
          thinkingLevel={form.thinkingLevel ?? ''}
          onThinkingLevelChange={level => updateForm({ thinkingLevel: level })}
          onVendorChange={value => {
            updateForm({ vendor: value, model: '' });
            if (value && !(value in vendorModels)) {
              void loadModelsForVendor(value);
            }
          }}
          onModelChange={model => updateForm({ model })}
          strings={strings}
          testId={testId}
        />
      </Grid>

      <div className={styles.templateField}>
        <span className={styles.fieldLabel}>
          {strings.inputTemplateHint}
          <InfoTip
            text={strings.inputTemplatePlaceholder}
            data-testid={`${testId}-input-template-info`}
          />
        </span>
        <TextEditor
          id={`${testId}-input-template`}
          value={form.inputTemplate}
          onChange={value => updateForm({ inputTemplate: value })}
          disableCache={true}
          height="8rem"
          readOnly={busy}
          fullWidth
          data-testid={`${testId}-input-template`}
        />
      </div>

      {variableHints && variableHints.length > 0 && (
        <div className={styles.hints} data-testid={`${testId}-hints`}>
          {strings.hintsTitle}
          {variableHints.map(hint => (
            <div key={hint.action} className={styles.hintRow}>
              <strong>{hint.action}</strong>: {hint.variables.join(', ')}
            </div>
          ))}
        </div>
      )}

      <div className={styles.actions}>
        <PillButton
          label={
            busy
              ? strings.submitting
              : editing
                ? strings.submitEdit
                : strings.submitCreate
          }
          disabled={busy || !form.name.trim() || !form.instructionId}
          onClick={() => void handleSubmit()}
          data-testid={`${testId}-submit`}
        />
        {onCancel && (
          <PillButton
            label={strings.cancel}
            variant="secondary"
            disabled={busy}
            onClick={onCancel}
            data-testid={`${testId}-cancel`}
          />
        )}
      </div>

      {message && (
        <div
          className={`${styles.message} ${
            messageKind === 'error' ? styles.error : styles.success
          }`}
          data-testid={`${testId}-message`}
        >
          {message}
        </div>
      )}
    </>
  );
}

// ───────────────────────────────────────────────────────────────────────────
// Shell
// ───────────────────────────────────────────────────────────────────────────

/**
 * Agent configuration form with two flavors sharing one shell (full-width
 * card, open-in-new-tab):
 *
 * - **Agent flavor** (default): standalone create/edit form for
 *   prompt-template agents — instruction, output format, vendor/model
 *   preference, input template — with a submit lifecycle via `onSubmit`.
 * - **Node flavor** (pass `node`): settings editor for a graph-editor node.
 *   The visible fields adapt to the node's type (`catalogEntry.hasPrompt`,
 *   `configFields`): name, entry point, instruction with version pinning and
 *   preview, input template, model override, output key, type-declared
 *   fields, raw-JSON config, conditional routing, save-as-preset and delete.
 *   Changes apply immediately through the node callbacks.
 *
 * Purely presentational: instruction/model listing and persistence are the
 * caller's job via props and async callbacks.
 */
export default function AgentMaker({
  editing = null,
  instructions = [],
  vendors = [],
  getModelsForVendor,
  variableHints,
  onSubmit,
  onCancel,
  node,
  catalogEntry,
  configFields = [],
  conditionOptions = [],
  onRename,
  onConfigChange,
  onSetEntryPoint,
  onConditionalChange,
  onDeleteNode,
  onRequestCreateInstruction,
  instructionEditHref,
  onRefreshInstructions,
  onSaveAsPreset,
  showInputTemplate = true,
  showName = true,
  modelFromItem = false,
  showOutputKey = true,
  modelFieldsLayout = 'inline',
  modelFieldsExtra,
  newTabHref,
  strings: stringOverrides,
  className = '',
  'data-testid': testId = 'agent-maker',
}: AgentMakerProps) {
  const strings = { ...DEFAULT_STRINGS, ...stringOverrides };

  if (
    node &&
    !nodeHasSettings({
      catalogEntry,
      configFields,
      showName,
      onSetEntryPoint,
      onConditionalChange,
      onSaveAsPreset,
      onDeleteNode,
    })
  ) {
    return null;
  }

  return (
    <div className={`${styles.formCard} ${className}`} data-testid={testId}>
      {(!node || newTabHref) && (
        <div className={styles.header}>
          {!node && (
            <h4 className={styles.title} data-testid={`${testId}-title`}>
              {editing
                ? strings.titleEdit(editing.agentId)
                : strings.titleCreate}
            </h4>
          )}
          <div className={styles.headerActions}>
            {newTabHref && (
              <a
                href={newTabHref}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.iconBtn}
                aria-label={strings.openInNewTab}
                title={strings.openInNewTab}
                data-testid={`${testId}-new-tab`}
              >
                ↗
              </a>
            )}
          </div>
        </div>
      )}

      {node ? (
        <NodeFlavor
          node={node}
          catalogEntry={catalogEntry}
          configFields={configFields}
          instructions={instructions}
          vendors={vendors}
          getModelsForVendor={getModelsForVendor}
          conditionOptions={conditionOptions}
          strings={strings}
          testId={testId}
          onRename={onRename}
          onConfigChange={onConfigChange}
          onSetEntryPoint={onSetEntryPoint}
          onConditionalChange={onConditionalChange}
          onDeleteNode={onDeleteNode}
          onRequestCreateInstruction={onRequestCreateInstruction}
          instructionEditHref={instructionEditHref}
          onRefreshInstructions={onRefreshInstructions}
          onSaveAsPreset={onSaveAsPreset}
          showInputTemplate={showInputTemplate}
          showName={showName}
          modelFromItem={modelFromItem}
          showOutputKey={showOutputKey}
          modelFieldsLayout={modelFieldsLayout}
          modelFieldsExtra={modelFieldsExtra}
        />
      ) : (
        <AgentFlavor
          editing={editing}
          instructions={instructions}
          vendors={vendors}
          getModelsForVendor={getModelsForVendor}
          variableHints={variableHints}
          onSubmit={onSubmit}
          onCancel={onCancel}
          strings={strings}
          testId={testId}
        />
      )}
    </div>
  );
}
