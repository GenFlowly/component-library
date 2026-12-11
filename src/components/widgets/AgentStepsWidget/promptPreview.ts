/**
 * "See what's sent": what an LLM step sends its model, assembled the way the
 * runtime does (retrieval-server routes/retrieve.py and graph/nodes/llm_node.py):
 * a saved instruction replaces the step's own instructions, which replace the
 * runtime's "You are a helpful assistant."; the step that writes the answer
 * gets the chat's persona when it has neither. The message is "Prompt" with
 * each value filled in, after the earlier chat when the step includes it.
 */
import type { InstructionOption } from '../GraphEditorWidget/types';
import { savedInstructionText } from '../AgentMakerWidget/savedInstructionText';
import { parseTemplate, ReadableKey, variableLabel } from './variables';

/** The runtime's system message for a step with no instructions. */
export const DEFAULT_SYSTEM_PROMPT = 'You are a helpful assistant.';

/** "Prompt" when a step sets none. */
export const DEFAULT_INPUT_TEMPLATE = '{original_query}';

/** Where a step's system message comes from. */
export type SystemSource = 'persona' | 'saved' | 'own' | 'default';

export type PreviewPart =
  { kind: 'text'; text: string } | { kind: 'value'; label: string };

export interface PromptPreview {
  source: SystemSource;
  /** The system message; for a saved instruction, its name and preview. */
  system: string;
  /** The earlier chat goes first. */
  history: boolean;
  message: PreviewPart[];
}

/** Whether a step includes the earlier chat: on unless the config says false. */
export function includesHistory(config: Record<string, unknown>): boolean {
  return config.include_conversation_history !== false;
}

export function previewOf({
  config,
  answering,
  instructions,
  known,
  sample,
  today,
}: {
  config: Record<string, unknown>;
  answering: boolean;
  instructions: InstructionOption[];
  known: ReadableKey[];
  sample: string;
  /** YYYY-MM-DD, as the runtime fills {current_date}. */
  today: string;
}): PromptPreview {
  const instructionId =
    typeof config.instruction_id === 'string' ? config.instruction_id : '';
  const own =
    typeof config.system_prompt === 'string' ? config.system_prompt : '';
  let source: SystemSource;
  let system: string;
  if (answering && !instructionId && !own.trim()) {
    source = 'persona';
    system = '';
  } else if (instructionId) {
    const saved = instructions.find(i => i.instructionId === instructionId);
    const pinned =
      typeof config.instruction_version === 'number'
        ? config.instruction_version
        : null;
    source = 'saved';
    system =
      savedInstructionText(saved, saved?.latestVersion, pinned) ??
      saved?.name ??
      instructionId;
  } else if (own.trim()) {
    source = 'own';
    system = own;
  } else {
    source = 'default';
    system = DEFAULT_SYSTEM_PROMPT;
  }

  const template =
    typeof config.input_template === 'string' && config.input_template
      ? config.input_template
      : DEFAULT_INPUT_TEMPLATE;
  const message: PreviewPart[] = parseTemplate(template).map(part => {
    if (part.kind === 'text') return part;
    if (part.key === 'original_query' || part.key === 'query')
      return { kind: 'text', text: sample };
    if (part.key === 'current_date') return { kind: 'text', text: today };
    return { kind: 'value', label: variableLabel(part.key, known) };
  });
  return { source, system, history: includesHistory(config), message };
}
