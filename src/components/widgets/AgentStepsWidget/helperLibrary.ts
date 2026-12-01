import type { AgentGraph } from '../GraphEditorWidget/types';
import { parseConfig, setStepConfig } from './stepsModel';
import { StepTool, STEP_TOOLS } from './stepTools';
import { ToolId } from './workingRules';

/** An agent of the account that lists a helper. */
export interface HelperUsage {
  agentId: string;
  name: string;
}

/** A helper from the account's library (GET /api/v1/helpers). */
export interface LibraryHelper {
  id: string;
  name: string;
  /** When to use it: the calling agent reads this to decide. */
  description: string;
  prompt?: string | null;
  instructionId?: string | null;
  instructionVersion?: number | null;
  /** Null: the calling agent's vendor and model. */
  vendor?: string | null;
  model?: string | null;
  tools: string[];
  maxRounds?: number | null;
  maxTurnTokens?: number | null;
  builtIn: boolean;
  usedBy: HelperUsage[];
}

/** What Save sends (POST or PUT /api/v1/helpers). */
export interface HelperDraft {
  name: string;
  description: string;
  prompt?: string | null;
  instructionId?: string | null;
  instructionVersion?: number | null;
  vendor?: string | null;
  model?: string | null;
  tools: string[];
  maxRounds?: number | null;
  maxTurnTokens?: number | null;
}

/** A delete either went through, or the helper is still used by these agents (409). */
export type HelperDeleteResult =
  { deleted: true } | { deleted: false; usedBy: HelperUsage[] };

/** The account's helper library, as the web app loads and saves it. */
export interface HelperLibrary {
  helpers: LibraryHelper[];
  /** Every vendor; one without a key is shown but can't be picked. */
  vendors: { id: string; label: string; hasKey: boolean }[];
  getModelsForVendor?: (vendor: string) => Promise<string[]>;
  /** Creates a helper (no id) or updates one; rejects with the server's message. */
  onSave: (draft: HelperDraft, id?: string) => Promise<LibraryHelper>;
  onDelete: (id: string) => Promise<HelperDeleteResult>;
}

/**
 * The tools a helper may use, in the form's order. Never Memories (it runs
 * without the person's memory) or Helpers (helpers can't call helpers).
 */
export const HELPER_TOOL_IDS: ToolId[] = [
  'knowledge',
  'web',
  'todos',
  'files',
  'pdf',
];

export const HELPER_TOOLS: StepTool[] = HELPER_TOOL_IDS.map(
  id => STEP_TOOLS.find(t => t.id === id) as StepTool
);

/** The helper ids the step lists. */
export function helperIdsOf(graph: AgentGraph, id: string): string[] {
  const listed = parseConfig(graph.nodes.find(n => n.nodeId === id)).helperIds;
  return Array.isArray(listed)
    ? listed.filter((v): v is string => typeof v === 'string')
    : [];
}

/** Sets the helper ids the step lists; none removes the key. */
export function setHelperIds(
  graph: AgentGraph,
  id: string,
  ids: string[]
): AgentGraph {
  const config = { ...parseConfig(graph.nodes.find(n => n.nodeId === id)) };
  const unique = ids.filter((v, i) => ids.indexOf(v) === i);
  if (unique.length > 0) config.helperIds = unique;
  else delete config.helperIds;
  return setStepConfig(graph, id, JSON.stringify(config));
}

/** The helper's tools as the switches name them, in the form's order. */
export function helperToolsOf(
  helper: Pick<LibraryHelper, 'tools'>
): StepTool[] {
  return HELPER_TOOLS.filter(tool =>
    tool.names.some(name => helper.tools.includes(name))
  );
}

export function draftOf(helper: LibraryHelper): HelperDraft {
  return {
    name: helper.name,
    description: helper.description,
    prompt: helper.prompt ?? null,
    instructionId: helper.instructionId ?? null,
    instructionVersion: helper.instructionVersion ?? null,
    vendor: helper.vendor ?? null,
    model: helper.model ?? null,
    tools: [...helper.tools],
    maxRounds: helper.maxRounds ?? null,
    maxTurnTokens: helper.maxTurnTokens ?? null,
  };
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: string[], and = 'and'): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
}
