import type { NodeTypeInfo } from './types';

/**
 * CSS custom property carrying a node type's accent color. Set as an inline
 * style on canvas nodes and palette items; the stylesheet derives the left
 * accent border, the type-badge tint and the palette accents from it.
 */
export const TYPE_COLOR_CSS_VAR = '--graph-editor-type-color';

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
        min: 1,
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
        placeholder: '20',
        hint: 'How many of the newest CORE memories are injected every turn.',
      },
      {
        key: 'recall_top_k',
        label: 'Recalled memories',
        type: 'number',
        min: 0,
        max: 20,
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
    hasPrompt: false,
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
