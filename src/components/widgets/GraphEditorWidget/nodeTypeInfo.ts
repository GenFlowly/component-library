import { APPROVAL_NODE_TYPE } from './types';
import type { NodeTypeInfo } from './types';

/**
 * CSS custom property carrying a node type's accent color. Set as an inline
 * style on canvas nodes and palette items; the stylesheet derives the left
 * accent border, the type-badge tint and the palette accents from it.
 */
export const TYPE_COLOR_CSS_VAR = '--graph-editor-type-color';

/** The step that runs a coding CLI on the person's Mac (retrieval graph/nodes/coding_agent.py). */
export const CODING_AGENT_NODE_TYPE = 'CODING_AGENT';

/** The coding CLIs the Mac app runs. */
export const CODING_AGENTS = [
  { value: 'claude-code', label: 'Claude Code' },
  { value: 'codex', label: 'Codex' },
  { value: 'opencode', label: 'OpenCode' },
];

/**
 * What a coding agent may do, lowest first: the same levels the Mac app's run
 * dialog offers, worded for Claude Code.
 */
export const CODING_LEVELS = [
  {
    value: 'read',
    label: 'Read only',
    hint: 'It reads the folder and answers. Nothing is changed.',
  },
  {
    value: 'edit',
    label: 'Edit files',
    hint: 'It reads and edits files. It runs no commands.',
  },
  {
    value: 'edit_and_run',
    label: 'Edit files and run commands',
    hint: "It edits files and runs commands, such as tests. Commands can change files only in the folder and connect only to package registries and GitHub. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Claude Code.",
  },
];

/**
 * Codex's levels, worded as the Mac app's run dialog words them (its Codex
 * adapter's LEVEL_DETAILS). Codex reads files only with commands, so at Edit
 * files, which has no commands, it edits without reading first.
 */
const CODEX_LEVEL_HINTS: Record<string, string> = {
  read: "It reads files in the folder and elsewhere on this Mac, except personal and credential folders, and answers. Nothing is changed: its commands can't change files or connect anywhere. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Codex.",
  edit: "It edits files in the folder with patches. It runs no commands, so it can't read or test files first.",
  edit_and_run:
    "It edits files and runs commands, such as tests. Commands can change files only in the folder (not its .git folder) and connect only to package registries and GitHub. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Codex.",
};
export const CODEX_LEVELS = CODING_LEVELS.map(level => ({
  ...level,
  hint: CODEX_LEVEL_HINTS[level.value],
}));

/**
 * OpenCode's levels, worded as the Mac app's run dialog words them (its
 * OpenCode adapter's LEVEL_DETAILS). All of OpenCode runs in the Mac app's
 * sandbox, its commands included: they reach the network only through the
 * app's proxy, which lets OpenCode's model service through too.
 */
const OPENCODE_LEVEL_HINTS: Record<string, string> = {
  read: 'It reads the folder and answers. Nothing is changed.',
  edit: 'It reads and edits files in the folder (not its .git folder). It runs no commands.',
  edit_and_run:
    "It edits files and runs commands, such as tests. Commands can change files only in the folder (not its .git folder) and connect only to package registries, GitHub and OpenCode's model service; they can read files elsewhere on this Mac, except personal and credential folders.",
};
export const OPENCODE_LEVELS = CODING_LEVELS.map(level => ({
  ...level,
  hint: OPENCODE_LEVEL_HINTS[level.value],
}));

/** Accent colour of the LLM primitive — shared by every LLM-backed type alias. */
const LLM_COLOR = 'var(--color-accent-violet)';

/**
 * Library defaults for the node types the runtime executes (the backend's
 * graph-node-types.json): LLM (stored as GENERATION) · Memory · Tools ·
 * Human input are offered in the palette's "Node types" section.
 *
 * The remaining entries are `paletteHidden`: legacy aliases of the LLM
 * primitive, kept so existing graphs render with the LLM label and accent,
 * and the flow steps (Parallel, For each, Loop), which the Steps view edits.
 * A type outside this list renders as an error, never with an invented colour.
 *
 * Used whenever `GraphEditorProps.nodeTypes` is absent; entries passed by the
 * app merge field-by-field over these by `nodeType`
 * (see {@link mergeNodeTypeInfos}).
 */
export const DEFAULT_NODE_TYPE_INFOS: NodeTypeInfo[] = [
  // ── Step types offered in the palette ──────────────────────────────────────
  {
    nodeType: 'GENERATION',
    label: 'LLM',
    kind: 'llm',
    color: LLM_COLOR,
    hasPrompt: true,
    description:
      'The LLM primitive: one model call, driven entirely by config. Every prompt-style node is this primitive with a different config.',
    requiredAttributes: [
      'Prompt via instruction',
      'input_template renders {state} and {scratch} fields',
      'output_key: a first-class field, or any custom key (lands in scratch — usable as {key} in later templates and as a condition key)',
      'response_format: text | json (+ json_output_mapping) | json_indices',
      "thinking_level (reasoning effort) maps to the serving vendor's native control",
    ],
    defaultConfig: JSON.stringify({
      input_template: '{original_query}',
      response_format: 'text',
    }),
    configFields: [
      {
        key: 'max_tokens',
        label: 'Max output tokens',
        type: 'number',
        min: 16,
        max: 200000,
        integer: true,
        placeholder: '4096',
        hint: "Cap on the call's output; on reasoning models this budget is shared with reasoning tokens.",
      },
    ],
  },
  {
    nodeType: 'MEMORY',
    label: 'Memory',
    kind: 'memory',
    color: 'var(--color-accent-amber)',
    hasPrompt: false,
    description:
      'Injects what the system has learned about this user: core memories on every turn, plus episodic memories semantically recalled for the current message.',
    requiredAttributes: [
      'No model call',
      'Always injects the newest CORE memories',
      'Recalls EPISODIC memories related to the current message (vector search)',
      'Appends them to the response persona and writes {memories} to scratch',
      "Inert unless the request grants memory consent (user's settings)",
    ],
    defaultConfig: '{}',
    configFields: [
      {
        key: 'max_memories',
        label: 'Max core memories',
        type: 'number',
        min: 1,
        max: 100,
        integer: true,
        placeholder: '20',
        hint: 'How many of the newest CORE memories are injected every turn.',
      },
      {
        key: 'recall_top_k',
        label: 'Recalled memories',
        type: 'number',
        min: 0,
        max: 20,
        integer: true,
        placeholder: '4',
        hint: 'How many related EPISODIC memories one message may recall. 0 turns recall off.',
      },
      {
        key: 'recall_min_score',
        label: 'Recall similarity floor',
        type: 'number',
        min: 0,
        max: 1,
        placeholder: '0.5',
        hint: 'Minimum similarity a recalled memory must reach to be injected.',
      },
      {
        key: 'recall_recency_weight',
        label: 'Recency weight',
        type: 'number',
        min: 0,
        max: 5,
        placeholder: '0.2',
        hint: 'How much a newer memory counts over an older one when recalling, from 0 to 5. 0 ranks by meaning alone.',
      },
      {
        key: 'recall_half_life_days',
        label: 'Recency half-life (days)',
        type: 'number',
        min: 0.1,
        max: 3650,
        placeholder: '30',
        hint: 'After this many days, a memory’s boost for being recent is halved.',
      },
    ],
  },
  {
    nodeType: 'TOOL_EXECUTOR',
    label: 'Tools',
    kind: 'tools',
    color: 'var(--color-danger)',
    hasPrompt: false,
    description:
      'Runs the built-in tools an LLM step calls (e.g. generate_pdf, web_search), then loops back to that step for its response.',
    requiredAttributes: [
      'No model call',
      'Wire: LLM step → (Tool calls condition, "builtin" route) → this node → the LLM step',
      'tools: optional list of enabled built-in tool names (default: all)',
      'Produced files are attached to the assistant message',
      'The only step a cycle may run through (to repeat steps, use a Loop step)',
    ],
    defaultConfig: '{}',
  },
  {
    nodeType: 'HUMAN_INPUT',
    label: 'Human input',
    kind: 'human_input',
    color: 'var(--color-accent-teal)',
    hasPrompt: false,
    paletteHidden: true,
    description:
      'Pauses the run to ask the person a question, then continues with their reply.',
    requiredAttributes: [
      'No model call',
      'prompt: the question shown to the person ({key} fields render)',
      'Writes the reply to output_key (default human_response)',
    ],
    defaultConfig: JSON.stringify({ prompt: 'Input is needed to continue.' }),
    configFields: [
      {
        key: 'prompt',
        label: 'Question for the person',
        type: 'text',
        placeholder: 'Input is needed to continue.',
      },
      {
        key: 'output_key',
        label: 'Saves the reply as',
        type: 'text',
        placeholder: 'human_response',
      },
    ],
  },
  {
    nodeType: APPROVAL_NODE_TYPE,
    label: 'Approval',
    kind: 'approval',
    color: 'var(--color-accent-teal)',
    hasPrompt: false,
    description:
      'Shows an earlier step’s response and waits: approve, ask for changes, or reject.',
    requiredAttributes: [
      'No model call',
      'show: the earlier step whose response the person reads',
      'question: what the person is asked ({key} fields render)',
      'send_back: the earlier LLM step that rewrites on Ask for changes (optional)',
      'max_rounds: 1 to 5 (default 3)',
      'Routes: approved, not_approved, and changes back to send_back',
      'Writes approved (the shown text) and approval (decision, note, round)',
    ],
    defaultConfig: JSON.stringify({ question: 'Approve this?', max_rounds: 3 }),
  },

  {
    nodeType: CODING_AGENT_NODE_TYPE,
    label: 'Coding agent',
    kind: 'coding',
    color: 'var(--color-accent-fuchsia)',
    hasPrompt: false,
    desktopOnly: true,
    description:
      'Runs Claude Code, Codex or OpenCode on your Mac, in a folder you choose, and writes its final answer for later steps.',
    requiredAttributes: [
      'Runs only from the Mac app, which runs the coding agent on that Mac',
      'input_template: the Prompt ({key} fields render)',
      'workspace: a name; the Mac app asks once which folder it is',
      'max_level: the most it may do; the level itself comes from the chat or project',
      'Writes the final answer to output_key (default coding_result)',
    ],
    defaultConfig: JSON.stringify({
      agent: 'claude-code',
      input_template: '{original_query}',
      time_limit_minutes: 30,
      output_key: 'coding_result',
    }),
    configFields: [
      {
        key: 'agent',
        label: 'Agent',
        type: 'select',
        options: CODING_AGENTS,
      },
      {
        key: 'model',
        label: 'Model',
        type: 'text',
        placeholder: "The coding agent's default",
        hint: 'A model name the coding agent knows, such as haiku. Leave it empty to use its default.',
        variants: {
          key: 'agent',
          byValue: {
            codex: {
              placeholder: "Codex's default",
              hint: "A model name Codex knows, such as gpt-5.6-sol. An effort may follow it, such as gpt-5.6-sol low. Leave it empty to use Codex's default.",
            },
            opencode: {
              placeholder: "OpenCode's free default",
              hint: "Leave it empty to use OpenCode's free default. For another of its free models, write opencode/<name>. Providers you connected in OpenCode aren't used.",
            },
          },
        },
      },
      {
        key: 'workspace',
        label: 'Workspace',
        type: 'text',
        placeholder: 'genai-proxy-service',
        hint: 'A name for a folder. The Mac app asks which folder it is the first time, then remembers.',
      },
      {
        key: 'max_level',
        label: 'At most',
        type: 'select',
        placeholder: "No limit: the chat's or project's choice",
        options: CODING_LEVELS,
        hint: "The level itself comes from the chat's or project's coding preferences. This caps it.",
        variants: {
          key: 'agent',
          byValue: {
            codex: { options: CODEX_LEVELS },
            opencode: { options: OPENCODE_LEVELS },
          },
        },
      },
      {
        key: 'time_limit_minutes',
        label: 'Time limit (minutes)',
        type: 'number',
        min: 1,
        max: 60,
        integer: true,
        placeholder: '30',
        hint: 'The step fails if the coding agent takes longer. 30 by default, 60 at most.',
      },
    ],
  },

  // ── Legacy aliases of the LLM primitive (hidden from the palette) ─────────
  {
    nodeType: 'QUERY_ANALYZER',
    label: 'LLM',
    kind: 'llm',
    color: LLM_COLOR,
    hasPrompt: true,
    paletteHidden: true,
  },
  {
    nodeType: 'QUERY_REWRITER',
    label: 'LLM',
    kind: 'llm',
    color: LLM_COLOR,
    hasPrompt: true,
    paletteHidden: true,
  },
  {
    nodeType: 'RESULT_RANKER',
    label: 'LLM',
    kind: 'llm',
    color: LLM_COLOR,
    hasPrompt: true,
    paletteHidden: true,
  },
  {
    nodeType: 'RESPONSE_GENERATOR',
    label: 'LLM',
    kind: 'llm',
    color: LLM_COLOR,
    hasPrompt: true,
    paletteHidden: true,
  },

  // ── Flow steps (edited in the Steps view; rendered here) ──────────────────
  {
    nodeType: 'PARALLEL',
    label: 'Parallel',
    kind: 'flow',
    color: 'var(--color-accent-green)',
    hasPrompt: false,
    paletteHidden: true,
    description: 'Runs branches side by side, then joins.',
  },
  {
    nodeType: 'FOR_EACH',
    label: 'For each',
    kind: 'flow',
    color: 'var(--color-primary)',
    hasPrompt: false,
    paletteHidden: true,
    description: 'Runs the steps inside once per item, in parallel.',
  },
  {
    nodeType: 'LOOP',
    label: 'Loop',
    kind: 'flow',
    color: 'var(--color-accent-green)',
    hasPrompt: false,
    paletteHidden: true,
    description:
      'Repeats the steps inside until an exit route or the pass cap.',
  },
  {
    nodeType: 'ROUTE',
    label: 'Route',
    kind: 'route',
    color: 'var(--color-accent-green)',
    hasPrompt: false,
    paletteHidden: true,
    description:
      'Sends the run down the first path whose rule holds, else down Otherwise. No model call.',
  },
];

/**
 * Merges app-provided type infos over {@link DEFAULT_NODE_TYPE_INFOS} by
 * `nodeType`. Known types are merged field-by-field (fields left undefined in
 * the override keep the default value); unknown types are appended in the
 * order given. `undefined` (or absent) overrides therefore never erase a
 * default field.
 */
export function mergeNodeTypeInfos(overrides?: NodeTypeInfo[]): NodeTypeInfo[] {
  if (!overrides || overrides.length === 0) return DEFAULT_NODE_TYPE_INFOS;
  const byType = new Map<string, NodeTypeInfo>(
    DEFAULT_NODE_TYPE_INFOS.map(info => [info.nodeType, info])
  );
  overrides.forEach(override => {
    const definedFields = Object.fromEntries(
      Object.entries(override).filter(([, value]) => value !== undefined)
    ) as unknown as NodeTypeInfo;
    const base = byType.get(override.nodeType);
    byType.set(
      override.nodeType,
      base ? { ...base, ...definedFields } : definedFields
    );
  });
  return Array.from(byType.values());
}

/**
 * Accent color of a node type: the (merged) info's `color`. Undefined for a
 * type the editor doesn't know — the canvas shows that node as an error
 * rather than inventing a colour for it.
 */
export function colorForNodeType(
  nodeType: string,
  info?: NodeTypeInfo
): string | undefined {
  return info?.color;
}
