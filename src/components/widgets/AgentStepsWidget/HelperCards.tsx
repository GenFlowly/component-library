import React, { useEffect, useMemo, useRef, useState } from 'react';
import styles from './HelperCards.module.scss';
import { Icon } from '../../common/Icon/Icon';
import InfoTip from '../../common/InfoTip/InfoTip';
import PillButton from '../../common/PillButton/PillButton';
import Switch from '../../common/Switch/Switch';
import { ICONS } from '../../../constants/icons';
import type { AgentGraph, InstructionOption } from '../GraphEditorWidget/types';
import {
  draftOf,
  HelperDraft,
  HelperLibrary,
  helperIdsOf,
  helperToolsOf,
  HELPER_TOOLS,
  joinNames,
  LibraryHelper,
  setHelperIds,
} from './helperLibrary';

export interface HelperLabels {
  helperBuiltIn: string;
  helperYours: string;
  helperYoursUsedBy: string;
  helperUsedByOne: string;
  helperUsedByMany: string;
  helperView: string;
  helperEdit: string;
  helperRemove: string;
  helperCanUse: string;
  helperNoTools: string;
  helperSameModel: string;
  helperRounds: string;
  helperRoundsOne: string;
  helperUnknown: string;
  helpersNone: string;
  addFromLibrary: string;
  newHelper: string;
  libraryNote: string;
  libraryTitle: string;
  libraryCount: string;
  searchHelpers: string;
  noHelpersFound: string;
  done: string;
  editHelper: string;
  viewHelper: string;
  newHelperTitle: string;
  helperName: string;
  helperInstruction: string;
  helperNoInstruction: string;
  helperOwnPrompt: string;
  helperModel: string;
  helperModelHint: string;
  helperNoKey: string;
  helperWhenToUse: string;
  helperWhenToUseHint: string;
  helperTools: string;
  helperToolsNote: string;
  helperMaxRounds: string;
  helperTokenBudget: string;
  helperTokenBudgetHint: string;
  helperFinalMessage: string;
  helperSavedNone: string;
  helperSavedOne: string;
  helperSavedTwo: string;
  helperSavedMany: string;
  helperBuiltInNote: string;
  deleteFromLibrary: string;
  removeFromAgent: string;
  helperCancel: string;
  helperClose: string;
  saveHelper: string;
  helperSaving: string;
  helperInUse: string;
  and: string;
}

export const DEFAULT_HELPER_LABELS: HelperLabels = {
  helperBuiltIn: 'Built in',
  helperYours: 'Yours',
  helperYoursUsedBy: 'Yours · {usage}',
  helperUsedByOne: 'used by 1 agent',
  helperUsedByMany: 'used by {count} agents',
  helperView: 'View',
  helperEdit: 'Edit',
  helperRemove: 'Remove',
  helperCanUse: 'Can use',
  helperNoTools: 'No tools',
  helperSameModel: 'Same model as the agent',
  helperRounds: 'up to {count} rounds',
  helperRoundsOne: 'up to 1 round',
  helperUnknown: 'This helper isn’t in your library any more.',
  helpersNone:
    'No helpers from your library yet. Until you add one, it can hand work to general.',
  addFromLibrary: 'Add from library',
  newHelper: 'New helper',
  libraryNote: 'Helpers live in your library. Any agent can use them.',
  libraryTitle: 'Your helper library',
  libraryCount: '{on} of {total} on this agent',
  searchHelpers: 'Search helpers',
  noHelpersFound: 'No helper matches.',
  done: 'Done',
  editHelper: 'Edit helper',
  viewHelper: 'Built-in helper',
  newHelperTitle: 'New helper',
  helperName: 'Name',
  helperInstruction: 'Instruction',
  helperNoInstruction: 'No instruction',
  helperOwnPrompt: 'Its own prompt',
  helperModel: 'Model',
  helperModelHint: 'Any vendor you have a key for.',
  helperNoKey: '{vendor} · no key',
  helperWhenToUse: 'When to use it',
  helperWhenToUseHint:
    'The agent reads this to decide when to call the helper.',
  helperTools: 'Tools it may use',
  helperToolsNote:
    'A helper never gets Memories or Helpers: it runs without the person’s memory and can’t call helpers of its own.',
  helperMaxRounds: 'Max rounds',
  helperTokenBudget: 'Token budget',
  helperTokenBudgetHint: 'Past this, it reports with what it has.',
  helperFinalMessage: 'Its final message goes to the agent, not to the person.',
  helperSavedNone: 'Saved in your helper library. Any agent can use it.',
  helperSavedOne:
    'Saved in your helper library. Changes apply to the agent that uses it: {agents}.',
  helperSavedTwo:
    'Saved in your helper library. Changes apply to both agents that use it: {agents}.',
  helperSavedMany:
    'Saved in your helper library. Changes apply to all {count} agents that use it: {agents}.',
  helperBuiltInNote:
    'Built-in helpers can’t be changed. Make a new helper to work differently.',
  deleteFromLibrary: 'Delete from library',
  removeFromAgent: 'Remove from this agent',
  helperCancel: 'Cancel',
  helperClose: 'Close',
  saveHelper: 'Save helper',
  helperSaving: 'Saving…',
  helperInUse:
    'Still used by {agents}. Remove it from them first; nothing was deleted.',
  and: 'and',
};

function fill(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce(
    (out, [key, value]) => out.split(`{${key}}`).join(String(value)),
    template
  );
}

const MODEL_SEPARATOR = '\u0000';

type Form =
  { mode: 'edit'; id: string } | { mode: 'view'; id: string } | { mode: 'new' };

export interface HelperCardsProps {
  graph: AgentGraph;
  id: string;
  onChange: (graph: AgentGraph) => void;
  /**
   * Applies a change to the agent as it is when the change lands. A helper
   * save or delete resolves after the request, when the agent may have other
   * edits, or this card may be closed.
   */
  onUpdate?: (change: (graph: AgentGraph) => AgentGraph) => void;
  library: HelperLibrary;
  instructions?: InstructionOption[];
  labels: HelperLabels;
  'data-testid'?: string;
}

/** The helpers an LLM step may call: cards, the library picker and the helper form. */
export default function HelperCards({
  graph,
  id,
  onChange,
  onUpdate,
  library,
  instructions = [],
  labels,
  'data-testid': testId = 'helpers',
}: HelperCardsProps): React.ReactElement {
  const ids = helperIdsOf(graph, id);
  const byId = useMemo(
    () => new Map(library.helpers.map(h => [h.id, h])),
    [library.helpers]
  );
  const [form, setForm] = useState<Form | null>(null);
  const [picking, setPicking] = useState(false);
  // A save or delete resolves after the request: by then the agent may have
  // other edits, so its result applies to the agent as it is then.
  const latest = useRef({ graph, onChange });
  useEffect(() => {
    latest.current = { graph, onChange };
  }, [graph, onChange]);
  const updateIds = (change: (current: string[]) => string[]) => {
    const update = (g: AgentGraph) =>
      setHelperIds(g, id, change(helperIdsOf(g, id)));
    if (onUpdate) return onUpdate(update);
    const { graph: current, onChange: apply } = latest.current;
    apply(update(current));
  };

  const setIds = (next: string[]) => onChange(setHelperIds(graph, id, next));
  const remove = (helperId: string) => {
    setIds(ids.filter(h => h !== helperId));
    if (form && form.mode !== 'new' && form.id === helperId) setForm(null);
  };
  const usage = (h: LibraryHelper) =>
    h.usedBy.length === 1
      ? labels.helperUsedByOne
      : fill(labels.helperUsedByMany, { count: h.usedBy.length });
  const badge = (h: LibraryHelper) =>
    h.builtIn
      ? labels.helperBuiltIn
      : h.usedBy.length > 0
        ? fill(labels.helperYoursUsedBy, { usage: usage(h) })
        : labels.helperYours;
  const vendorLabel = (vendor: string) =>
    library.vendors.find(v => v.id === vendor)?.label ?? vendor;
  const modelLine = (h: LibraryHelper) =>
    [
      h.model
        ? h.vendor
          ? `${vendorLabel(h.vendor)} · ${h.model}`
          : h.model
        : labels.helperSameModel,
      ...(h.maxRounds
        ? [
            h.maxRounds === 1
              ? labels.helperRoundsOne
              : fill(labels.helperRounds, { count: h.maxRounds }),
          ]
        : []),
    ].join(' · ');

  const formFor = (helper: LibraryHelper | undefined, mode: Form['mode']) => (
    <HelperForm
      key={helper?.id ?? 'new'}
      helper={helper}
      readOnly={mode === 'view'}
      onAgent={helper ? ids.includes(helper.id) : false}
      library={library}
      instructions={instructions}
      labels={labels}
      badge={helper ? badge(helper) : undefined}
      onCancel={() => setForm(null)}
      onSaved={saved => {
        if (!helper) updateIds(current => [...current, saved.id]);
        setForm(null);
      }}
      onRemove={helper ? () => remove(helper.id) : undefined}
      onDeleted={() => {
        if (helper) updateIds(current => current.filter(h => h !== helper.id));
        setForm(null);
      }}
      data-testid={`${testId}-form`}
    />
  );

  return (
    <div className={styles.helpers} data-testid={testId}>
      {ids.length === 0 && form?.mode !== 'new' && (
        <span className={styles.hint} data-testid={`${testId}-none`}>
          {labels.helpersNone}
        </span>
      )}
      {ids.map(helperId => {
        const helper = byId.get(helperId);
        if (form && form.mode !== 'new' && form.id === helperId && helper) {
          return formFor(helper, form.mode);
        }
        return (
          <div
            key={helperId}
            className={styles.card}
            data-testid={`${testId}-card-${helperId}`}
          >
            <div className={styles.cardHead}>
              <span className={styles.cardName}>
                {helper?.name ?? helperId}
              </span>
              {helper && (
                <span
                  className={`${styles.badge} ${helper.builtIn ? '' : styles.badgeYours}`}
                >
                  {badge(helper)}
                </span>
              )}
              <span className={styles.spacer} />
              {helper && (
                <button
                  type="button"
                  className={styles.link}
                  onClick={() =>
                    setForm({
                      mode: helper.builtIn ? 'view' : 'edit',
                      id: helperId,
                    })
                  }
                  data-testid={`${testId}-${helper.builtIn ? 'view' : 'edit'}-${helperId}`}
                >
                  {helper.builtIn ? labels.helperView : labels.helperEdit}
                </button>
              )}
              <button
                type="button"
                className={styles.linkMuted}
                onClick={() => remove(helperId)}
                data-testid={`${testId}-remove-${helperId}`}
              >
                {labels.helperRemove}
              </button>
            </div>
            {helper ? (
              <>
                <span className={styles.cardText}>{helper.description}</span>
                <div className={styles.cardMeta}>
                  <span className={styles.metaLabel}>
                    {labels.helperCanUse}
                  </span>
                  {helperToolsOf(helper).length === 0 && (
                    <span className={styles.metaText}>
                      {labels.helperNoTools}
                    </span>
                  )}
                  {helperToolsOf(helper).map(tool => (
                    <span key={tool.id} className={styles.toolChip}>
                      {tool.label}
                    </span>
                  ))}
                  <span className={styles.metaText}>{modelLine(helper)}</span>
                </div>
              </>
            ) : (
              <span className={styles.hint}>{labels.helperUnknown}</span>
            )}
          </div>
        );
      })}
      {form?.mode === 'new' && formFor(undefined, 'new')}

      <div className={styles.actions}>
        <div className={styles.pickerAnchor}>
          <PillButton
            label={`+ ${labels.addFromLibrary}`}
            size="sm"
            variant="secondary"
            onClick={() => setPicking(p => !p)}
            aria-expanded={picking}
            data-testid={`${testId}-add`}
          />
          {picking && (
            <LibraryPicker
              library={library}
              selected={ids}
              labels={labels}
              usage={usage}
              onDone={next => {
                setIds(next);
                setPicking(false);
              }}
              onNew={next => {
                setIds(next);
                setPicking(false);
                setForm({ mode: 'new' });
              }}
              onCancel={() => setPicking(false)}
              data-testid={`${testId}-picker`}
            />
          )}
        </div>
        <PillButton
          label={labels.newHelper}
          size="sm"
          variant="secondary"
          onClick={() => {
            setPicking(false);
            setForm({ mode: 'new' });
          }}
          data-testid={`${testId}-new`}
        />
        <InfoTip
          text={labels.libraryNote}
          data-testid={`${testId}-library-info`}
        />
      </div>
    </div>
  );
}

interface LibraryPickerProps {
  library: HelperLibrary;
  /** The step's helper ids when the picker opened. */
  selected: string[];
  labels: HelperLabels;
  usage: (h: LibraryHelper) => string;
  /** The step's helper ids as picked: the ones it had, in order, then the new ones. */
  onDone: (ids: string[]) => void;
  onNew: (ids: string[]) => void;
  onCancel: () => void;
  'data-testid': string;
}

/**
 * Checkboxes over the account's helpers. The picks apply on Done, so the
 * cards above don't move while the person is picking.
 */
function LibraryPicker({
  library,
  selected: initial,
  labels,
  usage,
  onDone,
  onNew,
  onCancel,
  'data-testid': testId,
}: LibraryPickerProps): React.ReactElement {
  const [selected, setSelected] = useState(initial);
  const onToggle = (helperId: string, on: boolean) =>
    setSelected(s => (on ? [...s, helperId] : s.filter(h => h !== helperId)));
  const picked = () => [
    ...initial.filter(h => selected.includes(h)),
    ...selected.filter(h => !initial.includes(h)),
  ];
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = library.helpers.filter(
    h =>
      !q ||
      h.name.toLowerCase().includes(q) ||
      h.description.toLowerCase().includes(q)
  );
  const onCount = library.helpers.filter(h => selected.includes(h.id)).length;
  return (
    <div
      className={styles.picker}
      role="dialog"
      aria-label={labels.libraryTitle}
      onKeyDown={e => {
        if (e.key === 'Escape') onCancel();
      }}
      data-testid={testId}
    >
      <div className={styles.pickerHead}>
        <span className={styles.pickerTitle}>{labels.libraryTitle}</span>
        <span className={styles.metaText}>
          {fill(labels.libraryCount, {
            on: onCount,
            total: library.helpers.length,
          })}
        </span>
      </div>
      <label className={styles.search}>
        <Icon src={ICONS.SEARCH} size={14} />
        <input
          className={styles.searchInput}
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={labels.searchHelpers}
          aria-label={labels.searchHelpers}
          autoFocus
          data-testid={`${testId}-search`}
        />
      </label>
      <div className={styles.pickerList}>
        {shown.length === 0 && (
          <span className={styles.hint}>{labels.noHelpersFound}</span>
        )}
        {shown.map(h => {
          const on = selected.includes(h.id);
          return (
            <label key={h.id} className={styles.pickerRow}>
              <input
                type="checkbox"
                className={styles.checkbox}
                checked={on}
                onChange={e => onToggle(h.id, e.target.checked)}
                data-testid={`${testId}-check-${h.id}`}
              />
              <span className={styles.pickerText}>
                <span className={styles.cardHead}>
                  <span className={styles.cardName}>{h.name}</span>
                  <span className={styles.badge}>
                    {h.builtIn ? labels.helperBuiltIn : labels.helperYours}
                  </span>
                  <span className={styles.spacer} />
                  {h.usedBy.length > 0 && (
                    <span className={styles.metaText}>{usage(h)}</span>
                  )}
                </span>
                <span className={styles.cardText}>{h.description}</span>
              </span>
            </label>
          );
        })}
      </div>
      <div className={styles.pickerFoot}>
        <PillButton
          label={`+ ${labels.newHelper}`}
          size="sm"
          variant="secondary"
          onClick={() => onNew(picked())}
          data-testid={`${testId}-new`}
        />
        <span className={styles.spacer} />
        <PillButton
          label={labels.done}
          size="sm"
          onClick={() => onDone(picked())}
          data-testid={`${testId}-done`}
        />
      </div>
    </div>
  );
}

interface HelperFormProps {
  helper?: LibraryHelper;
  readOnly: boolean;
  /** The helper is on this step, so it can be removed from it. */
  onAgent: boolean;
  library: HelperLibrary;
  instructions: InstructionOption[];
  labels: HelperLabels;
  badge?: string;
  onCancel: () => void;
  onSaved: (helper: LibraryHelper) => void;
  onRemove?: () => void;
  onDeleted: () => void;
  'data-testid': string;
}

const EMPTY_DRAFT: HelperDraft = {
  name: '',
  description: '',
  tools: [],
  vendor: null,
  model: null,
};

function HelperForm({
  helper,
  readOnly,
  onAgent,
  library,
  instructions,
  labels,
  badge,
  onCancel,
  onSaved,
  onRemove,
  onDeleted,
  'data-testid': testId,
}: HelperFormProps): React.ReactElement {
  const [draft, setDraft] = useState<HelperDraft>(
    helper ? draftOf(helper) : EMPTY_DRAFT
  );
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<HelperDraft>) =>
    setDraft(d => ({ ...d, ...patch }));

  const getModels = library.getModelsForVendor;
  useEffect(() => {
    if (!getModels) return;
    let cancelled = false;
    library.vendors
      .filter(v => v.hasKey)
      .forEach(v => {
        getModels(v.id)
          .then(list => {
            if (!cancelled) setModels(m => ({ ...m, [v.id]: list }));
          })
          .catch(() => undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [getModels, library.vendors]);

  const modelValue =
    draft.vendor && draft.model
      ? `${draft.vendor}${MODEL_SEPARATOR}${draft.model}`
      : '';
  const vendorLabel = (vendor: string) =>
    library.vendors.find(v => v.id === vendor)?.label ?? vendor;
  const listed = (vendor: string, model: string) =>
    (models[vendor] ?? []).includes(model);

  const toolOn = (names: string[]) => names.some(n => draft.tools.includes(n));
  const setTool = (names: string[], on: boolean) =>
    set({
      tools: on
        ? [...draft.tools, ...names.filter(n => !draft.tools.includes(n))]
        : draft.tools.filter(n => !names.includes(n)),
    });

  const number = (text: string) => {
    const digits = text.replace(/[^0-9]/g, '');
    return digits ? Number(digits) : null;
  };

  const usedBy = helper?.usedBy ?? [];
  const agents = joinNames(
    usedBy.map(u => u.name),
    labels.and
  );
  const savedNote =
    usedBy.length === 0
      ? labels.helperSavedNone
      : usedBy.length === 1
        ? fill(labels.helperSavedOne, { agents })
        : usedBy.length === 2
          ? fill(labels.helperSavedTwo, { agents })
          : fill(labels.helperSavedMany, { count: usedBy.length, agents });

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await library.onSave(
        {
          ...draft,
          name: draft.name.trim(),
          description: draft.description.trim(),
        },
        helper?.id
      );
      onSaved(saved);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!helper) return;
    setBusy(true);
    setError(null);
    try {
      const result = await library.onDelete(helper.id);
      if (result.deleted) onDeleted();
      else
        setError(
          fill(labels.helperInUse, {
            agents: joinNames(
              result.usedBy.map(u => u.name),
              labels.and
            ),
          })
        );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const title = readOnly
    ? labels.viewHelper
    : helper
      ? labels.editHelper
      : labels.newHelperTitle;

  return (
    <div className={styles.form} data-testid={testId}>
      <div className={styles.cardHead}>
        <span className={styles.formTitle}>
          {title}
          <InfoTip
            text={labels.helperFinalMessage}
            data-testid={`${testId}-final-info`}
          />
        </span>
        <span className={styles.spacer} />
        {badge && (
          <span
            className={`${styles.badge} ${helper?.builtIn ? '' : styles.badgeYours}`}
          >
            {badge}
          </span>
        )}
      </div>
      <div className={styles.formRow}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{labels.helperName}</span>
          <input
            className={styles.input}
            value={draft.name}
            onChange={e => set({ name: e.target.value })}
            disabled={readOnly}
            data-testid={`${testId}-name`}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{labels.helperInstruction}</span>
          <select
            className={styles.input}
            value={draft.instructionId ?? ''}
            onChange={e =>
              set({
                instructionId: e.target.value || null,
                instructionVersion: null,
              })
            }
            disabled={readOnly}
            data-testid={`${testId}-instruction`}
          >
            <option value="">
              {draft.prompt
                ? labels.helperOwnPrompt
                : labels.helperNoInstruction}
            </option>
            {instructions.map(i => (
              <option key={i.instructionId} value={i.instructionId}>
                {i.name}
              </option>
            ))}
            {draft.instructionId &&
              !instructions.some(
                i => i.instructionId === draft.instructionId
              ) && (
                <option value={draft.instructionId}>
                  {draft.instructionId}
                </option>
              )}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>
            {labels.helperModel}
            <InfoTip
              text={labels.helperModelHint}
              data-testid={`${testId}-model-info`}
            />
          </span>
          <select
            className={styles.input}
            value={modelValue}
            onChange={e => {
              const [vendor, model] = e.target.value.split(MODEL_SEPARATOR);
              set({ vendor: vendor || null, model: model || null });
            }}
            disabled={readOnly}
            data-testid={`${testId}-model`}
          >
            <option value="">{labels.helperSameModel}</option>
            {draft.vendor &&
              draft.model &&
              !listed(draft.vendor, draft.model) && (
                <option value={modelValue}>
                  {`${vendorLabel(draft.vendor)} · ${draft.model}`}
                </option>
              )}
            {library.vendors.map(v =>
              v.hasKey ? (
                <optgroup key={v.id} label={v.label}>
                  {(models[v.id] ?? []).map(m => (
                    <option key={m} value={`${v.id}${MODEL_SEPARATOR}${m}`}>
                      {`${v.label} · ${m}`}
                    </option>
                  ))}
                </optgroup>
              ) : (
                <option
                  key={v.id}
                  value={`${v.id}${MODEL_SEPARATOR}`}
                  disabled
                  data-testid={`${testId}-model-nokey-${v.id}`}
                >
                  {fill(labels.helperNoKey, { vendor: v.label })}
                </option>
              )
            )}
          </select>
        </label>
      </div>

      <label className={styles.field}>
        <span className={styles.fieldLabel}>
          {labels.helperWhenToUse}
          <InfoTip
            text={labels.helperWhenToUseHint}
            data-testid={`${testId}-description-info`}
          />
        </span>
        <textarea
          className={styles.textarea}
          value={draft.description}
          onChange={e => set({ description: e.target.value })}
          rows={2}
          disabled={readOnly}
          data-testid={`${testId}-description`}
        />
      </label>

      <div className={styles.field}>
        <span className={styles.fieldLabel}>
          {labels.helperTools}
          <InfoTip
            text={labels.helperToolsNote}
            data-testid={`${testId}-tools-info`}
          />
        </span>
        <div className={styles.toolRows} data-testid={`${testId}-tools`}>
          {HELPER_TOOLS.map(tool => (
            <div key={tool.id} className={styles.toolLine}>
              <span className={styles.toolLabel}>{tool.label}</span>
              <code className={styles.toolCode}>{tool.names.join(' · ')}</code>
              <span className={styles.spacer} />
              <Switch
                checked={toolOn(tool.names)}
                onChange={on => setTool(tool.names, on)}
                label={tool.label}
                disabled={readOnly}
                data-testid={`${testId}-tool-${tool.id}`}
              />
            </div>
          ))}
        </div>
      </div>

      <div className={styles.formRow}>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>{labels.helperMaxRounds}</span>
          <input
            className={styles.input}
            inputMode="numeric"
            value={draft.maxRounds ?? ''}
            onChange={e => set({ maxRounds: number(e.target.value) })}
            disabled={readOnly}
            data-testid={`${testId}-rounds`}
          />
        </label>
        <label className={styles.field}>
          <span className={styles.fieldLabel}>
            {labels.helperTokenBudget}
            <InfoTip
              text={labels.helperTokenBudgetHint}
              data-testid={`${testId}-tokens-info`}
            />
          </span>
          <input
            className={styles.input}
            inputMode="numeric"
            value={
              draft.maxTurnTokens
                ? draft.maxTurnTokens.toLocaleString('en-US')
                : ''
            }
            onChange={e => set({ maxTurnTokens: number(e.target.value) })}
            disabled={readOnly}
            data-testid={`${testId}-tokens`}
          />
        </label>
      </div>

      <div className={styles.note} data-testid={`${testId}-saved-note`}>
        <Icon src={ICONS.DOCUMENT} size={14} />
        <span>{readOnly ? labels.helperBuiltInNote : savedNote}</span>
      </div>
      {error && (
        <div
          className={styles.error}
          role="alert"
          data-testid={`${testId}-error`}
        >
          {error}
        </div>
      )}

      <div className={styles.formButtons}>
        {helper && !helper.builtIn && (
          <PillButton
            label={labels.deleteFromLibrary}
            icon={ICONS.TRASH}
            iconSize={12}
            size="sm"
            variant="danger"
            onClick={del}
            disabled={busy}
            data-testid={`${testId}-delete`}
          />
        )}
        <span className={styles.spacer} />
        {onAgent && onRemove && (
          <PillButton
            label={labels.removeFromAgent}
            size="sm"
            variant="secondary"
            onClick={onRemove}
            disabled={busy}
            data-testid={`${testId}-remove`}
          />
        )}
        <PillButton
          label={readOnly ? labels.helperClose : labels.helperCancel}
          size="sm"
          variant="secondary"
          onClick={onCancel}
          disabled={busy}
          data-testid={`${testId}-cancel`}
        />
        {!readOnly && (
          <PillButton
            label={busy ? labels.helperSaving : labels.saveHelper}
            size="sm"
            onClick={save}
            disabled={busy || !draft.name.trim() || !draft.description.trim()}
            data-testid={`${testId}-save`}
          />
        )}
      </div>
    </div>
  );
}
