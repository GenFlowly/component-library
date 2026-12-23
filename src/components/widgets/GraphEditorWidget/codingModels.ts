import {
  CLAUDE_CODE_MODES,
  CODEX_EFFORTS,
  CODING_AGENT_NODE_TYPE,
  DEFAULT_NODE_TYPE_INFOS,
  OPENCODE_MODELS,
  latestOf,
} from './nodeTypeInfo';
import type {
  NodeConfigField,
  NodeConfigFieldOption,
  NodeConfigFieldVariant,
  NodeTypeInfo,
} from './types';

/** A model a coding CLI offers, as the Mac app reads it from the CLI's own list. */
export interface CodingAgentModel {
  /** What the CLI takes on its command line, such as "claude-fable-5-1". */
  id: string;
  /** The CLI's name for it, such as "Fable 5.1". */
  name: string;
  family?: string;
  /** Codex: the efforts it has, the ones the Mac app can pass. */
  efforts?: string[];
}

/** The CLI's own name for the newest model of a family (Claude Code's "fable"), and the model it means now. */
export interface CodingAgentLatest {
  family: string;
  alias: string;
  model?: string;
}

export interface CodingAgentModelList {
  models: CodingAgentModel[];
  latest?: CodingAgentLatest[];
}

/** Each coding CLI's list, by agent ("claude-code", "codex", "opencode"); an agent without one keeps the built-in list. */
export type CodingAgentModels = Partial<Record<string, CodingAgentModelList>>;

const effortLabel = (effort: string) =>
  effort.charAt(0).toUpperCase() + effort.slice(1);

/**
 * A CLI's list as the Model field's choices: each family's Latest first, when
 * the CLI has one, then its models in the CLI's order; OpenCode's free models
 * keep their own names.
 */
export function codingModelOptions(
  agent: string,
  list: CodingAgentModelList
): NodeConfigFieldOption[] {
  const latest = new Map(
    (list.latest ?? []).map(entry => [entry.family, entry])
  );
  const nameOf = (id?: string) =>
    list.models.find(model => model.id === id)?.name;
  const opened = new Set<string>();
  const options: NodeConfigFieldOption[] = [];
  list.models.forEach(model => {
    const family = model.family;
    const alias = family ? latest.get(family) : undefined;
    if (family && alias && !opened.has(family)) {
      options.push(latestOf(alias.alias, family, nameOf(alias.model)));
    }
    if (family) opened.add(family);
    options.push({
      value: model.id,
      label:
        (agent === 'opencode' &&
          OPENCODE_MODELS.find(known => known.value === model.id)?.label) ||
        model.name,
      ...(family && { family }),
      ...(model.efforts && { suffixes: model.efforts }),
    });
  });
  return agent === 'claude-code' ? [...options, ...CLAUDE_CODE_MODES] : options;
}

/** Codex's efforts: its known ones with their wording, then any other a model has. */
function codexEfforts(list: CodingAgentModelList): NodeConfigFieldOption[] {
  const known = new Set(CODEX_EFFORTS.map(effort => effort.value));
  const others = Array.from(
    new Set(list.models.flatMap(model => model.efforts ?? []))
  ).filter(effort => !known.has(effort));
  return [
    ...CODEX_EFFORTS,
    ...others.map(effort => ({ value: effort, label: effortLabel(effort) })),
  ];
}

function withLists(
  field: NodeConfigField,
  models: CodingAgentModels
): NodeConfigField {
  if (field.key !== 'model' || !field.variants) return field;
  const byValue: Record<string, NodeConfigFieldVariant> = {
    ...field.variants.byValue,
  };
  Object.entries(models).forEach(([agent, list]) => {
    if (!list?.models.length) return;
    const variant = byValue[agent] ?? {};
    byValue[agent] = {
      ...variant,
      options: codingModelOptions(agent, list),
      ...(variant.suffix && {
        suffix: { ...variant.suffix, options: codexEfforts(list) },
      }),
    };
  });
  return { ...field, variants: { ...field.variants, byValue } };
}

/**
 * The Coding agent step with the Model choices each CLI on this Mac lists,
 * for the editors' `nodeTypes`: a model the vendor adds shows up as soon as
 * the CLI knows it. Empty when there are none, so the built-in lists stand.
 */
export function codingAgentNodeTypes(
  models: CodingAgentModels | null | undefined
): NodeTypeInfo[] {
  const base = DEFAULT_NODE_TYPE_INFOS.find(
    info => info.nodeType === CODING_AGENT_NODE_TYPE
  );
  if (
    !base?.configFields ||
    !models ||
    !Object.values(models).some(list => list?.models.length)
  ) {
    return [];
  }
  return [
    {
      ...base,
      configFields: base.configFields.map(field => withLists(field, models)),
    },
  ];
}
