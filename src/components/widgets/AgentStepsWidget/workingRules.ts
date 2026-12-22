/**
 * "How it works": the answering step's working rules (`harness_prompt`), as
 * switches. Each rule is one sentence of the text; turning a switch on or off
 * adds or removes exactly that sentence and leaves everything else (the
 * opening line, custom rules) as written.
 */

export type RuleGroup = 'before' | 'while' | 'stop' | 'answer';

/** A tool switch of "Tools it may call", by its {@link STEP_TOOLS} id. */
export type ToolId =
  | 'knowledge'
  | 'web'
  | 'pdf'
  | 'todos'
  | 'files'
  | 'helpers'
  | 'memories'
  | 'turns'
  | 'similarity'
  | 'askUser';

export interface WorkingRule {
  id: string;
  group: RuleGroup;
  label: string;
  sentence: string;
  /** The tool the rule is about; off and disabled while that tool is off. */
  needs?: ToolId;
  /** Rules of one paragraph are joined by a space, paragraphs by a blank line. */
  paragraph: string;
}

export const HARNESS_OPENING =
  'You are an autonomous agent. Work in a loop: plan, act with your tools, observe the results, and continue until the task is complete — then give one final, complete answer.';

/** In the order they appear in the text. */
export const WORKING_RULES: WorkingRule[] = [
  {
    id: 'todos',
    group: 'while',
    label: 'Plan tasks with three or more steps as a todo list',
    sentence:
      'Planning: for any task with three or more steps, write your plan with write_todos before starting, keep exactly one item in_progress, and mark items completed the moment they are done.',
    needs: 'todos',
    paragraph: 'planning',
  },
  {
    id: 'knowledge',
    group: 'before',
    label: 'Check the user’s knowledge base first',
    sentence:
      "Knowledge: when the answer may depend on the user's own data, search the knowledge base with search_knowledge_base before answering.",
    needs: 'knowledge',
    paragraph: 'knowledge',
  },
  {
    id: 'refine',
    group: 'while',
    label: 'Search again with a better query when results fall short',
    sentence:
      'Refine the query and search again if the first results do not cover the question.',
    paragraph: 'knowledge',
  },
  {
    id: 'web',
    group: 'before',
    label: 'Use web search for current information',
    sentence: 'Use web_search for current public information.',
    needs: 'web',
    paragraph: 'knowledge',
  },
  {
    id: 'cite',
    group: 'answer',
    label: 'Cite sources with [n] markers',
    sentence: 'Cite sources inline with their [n] markers.',
    paragraph: 'knowledge',
  },
  {
    id: 'files',
    group: 'while',
    label: 'Keep notes and big results in scratch files',
    sentence:
      'Working files: fs_write/fs_read/fs_list are your private scratch space for notes and large intermediate results. Oversized tool outputs are saved there automatically — re-read them with fs_read instead of re-running the tool.',
    needs: 'files',
    paragraph: 'files',
  },
  {
    id: 'helpers',
    group: 'while',
    label: 'Hand big subtasks to a helper',
    sentence:
      'Delegation: for substantial self-contained subtasks, spawn_agent runs a subagent that works autonomously and returns one report. Its prompt must be complete and self-contained (it sees nothing of this conversation). Prefer several spawn_agent calls in one turn for independent subtasks. Never delegate trivial work.',
    needs: 'helpers',
    paragraph: 'helpers',
  },
  {
    id: 'skip',
    group: 'stop',
    label: 'Skip tools for things it already knows',
    sentence: 'Discipline: do not call tools for things you already know.',
    paragraph: 'discipline',
  },
  {
    id: 'stop',
    group: 'stop',
    label: 'Stop as soon as it can answer well',
    sentence: 'Stop as soon as you can answer well.',
    paragraph: 'discipline',
  },
  {
    id: 'fail',
    group: 'stop',
    label: 'If tools keep failing, say what it tried and answer anyway',
    sentence:
      'If tools fail repeatedly, say what you tried and answer with what you have, stating what is unverified.',
    paragraph: 'discipline',
  },
];

/** The groups as "How it works" lays them out, in two columns. */
export const RULE_COLUMNS: RuleGroup[][] = [
  ['before', 'while'],
  ['stop', 'answer'],
];

/**
 * Agents saved before the rules were switches carry the knowledge and refine
 * rules as one sentence; it reads as both rules on, and is split into the two
 * sentences when either switch changes.
 */
const JOINED_KNOWLEDGE_RULES =
  "Knowledge: when the answer may depend on the user's own data, search the knowledge base with search_knowledge_base before answering, and refine the query and search again if the first results do not cover the question.";

const SPLIT_KNOWLEDGE_RULES = `${WORKING_RULES[1].sentence} ${WORKING_RULES[2].sentence}`;

function ruleById(id: string): WorkingRule {
  const rule = WORKING_RULES.find(r => r.id === id);
  if (!rule) throw new Error(`Unknown working rule "${id}".`);
  return rule;
}

export function isRuleOn(prompt: string, id: string): boolean {
  if (
    (id === 'knowledge' || id === 'refine') &&
    prompt.includes(JOINED_KNOWLEDGE_RULES)
  ) {
    return true;
  }
  return prompt.includes(ruleById(id).sentence);
}

export function rulesOn(prompt: string): string[] {
  return WORKING_RULES.filter(r => isRuleOn(prompt, r.id)).map(r => r.id);
}

function removeSentence(prompt: string, sentence: string): string {
  const start = prompt.indexOf(sentence);
  if (start < 0) return prompt;
  const end = start + sentence.length;
  if (prompt[end] === ' ')
    return prompt.slice(0, start) + prompt.slice(end + 1);
  const before = prompt.slice(0, start).match(/\s*$/)?.[0].length ?? 0;
  if (before > 0) return prompt.slice(0, start - before) + prompt.slice(end);
  const after = prompt.slice(end).match(/^\s*/)?.[0].length ?? 0;
  return prompt.slice(0, start) + prompt.slice(end + after);
}

/** Where a present rule sits in the text, or -1. */
function at(prompt: string, rule: WorkingRule): number {
  return prompt.indexOf(rule.sentence);
}

function addSentence(prompt: string, rule: WorkingRule): string {
  const index = WORKING_RULES.indexOf(rule);
  const previous = WORKING_RULES.slice(0, index)
    .reverse()
    .find(r => at(prompt, r) >= 0);
  const next = WORKING_RULES.slice(index + 1).find(r => at(prompt, r) >= 0);
  if (previous && previous.paragraph === rule.paragraph) {
    const end = at(prompt, previous) + previous.sentence.length;
    return `${prompt.slice(0, end)} ${rule.sentence}${prompt.slice(end)}`;
  }
  if (next && next.paragraph === rule.paragraph) {
    const start = at(prompt, next);
    return `${prompt.slice(0, start)}${rule.sentence} ${prompt.slice(start)}`;
  }
  const anchor = previous
    ? { end: at(prompt, previous) + previous.sentence.length }
    : prompt.includes(HARNESS_OPENING)
      ? { end: prompt.indexOf(HARNESS_OPENING) + HARNESS_OPENING.length }
      : null;
  if (anchor) {
    return `${prompt.slice(0, anchor.end)}\n\n${rule.sentence}${prompt.slice(anchor.end)}`;
  }
  if (next) {
    const start = at(prompt, next);
    return `${prompt.slice(0, start)}${rule.sentence}\n\n${prompt.slice(start)}`;
  }
  return prompt.trim() ? `${prompt}\n\n${rule.sentence}` : rule.sentence;
}

/** The text with rule `id` on or off; unchanged when it already is. */
export function setRule(prompt: string, id: string, on: boolean): string {
  if (isRuleOn(prompt, id) === on) return prompt;
  const text = prompt.includes(JOINED_KNOWLEDGE_RULES)
    ? prompt.replace(JOINED_KNOWLEDGE_RULES, SPLIT_KNOWLEDGE_RULES)
    : prompt;
  const rule = ruleById(id);
  return on ? addSentence(text, rule) : removeSentence(text, rule.sentence);
}

/** Every rule whose tool is on, on; the rest off. */
export function recommendedRules(
  prompt: string,
  toolOn: (tool: ToolId) => boolean
): string {
  return WORKING_RULES.reduce(
    (text, rule) => setRule(text, rule.id, !rule.needs || toolOn(rule.needs)),
    prompt
  );
}

/** Turns off the rules that need `tool`, for when that tool goes off. */
export function dropRulesOf(prompt: string, tool: ToolId): string {
  return WORKING_RULES.filter(r => r.needs === tool).reduce(
    (text, rule) => setRule(text, rule.id, false),
    prompt
  );
}

export type RuleTextPart =
  | { kind: 'text'; text: string }
  | { kind: 'rule'; ruleIds: string[]; text: string }
  | { kind: 'off'; ruleId: string; text: string };

/**
 * The text as "View as text" shows it: the saved text in order, its rule
 * sentences marked, and each rule that is off placed where it would go.
 * Joining the `text` and `rule` parts gives back the saved text exactly.
 */
export function ruleTextParts(prompt: string): RuleTextPart[] {
  const joined = prompt.indexOf(JOINED_KNOWLEDGE_RULES);
  const found = [
    ...WORKING_RULES.map(rule => ({
      rule,
      ruleIds: [rule.id],
      text: rule.sentence,
      start: at(prompt, rule),
    })),
    {
      rule: WORKING_RULES[2],
      ruleIds: ['knowledge', 'refine'],
      text: JOINED_KNOWLEDGE_RULES,
      start: joined,
    },
  ]
    .filter(f => f.start >= 0)
    .sort((a, b) => a.start - b.start);
  const parts: RuleTextPart[] = [];
  const offBefore = (rule: WorkingRule | undefined) => {
    const upTo = rule ? WORKING_RULES.indexOf(rule) : WORKING_RULES.length;
    WORKING_RULES.slice(0, upTo).forEach(r => {
      if (
        !isRuleOn(prompt, r.id) &&
        !parts.some(p => p.kind === 'off' && p.ruleId === r.id)
      ) {
        parts.push({ kind: 'off', ruleId: r.id, text: r.sentence });
      }
    });
  };
  let cursor = 0;
  found.forEach(({ rule, ruleIds, text, start }) => {
    if (start < cursor) return;
    if (start > cursor)
      parts.push({ kind: 'text', text: prompt.slice(cursor, start) });
    offBefore(rule);
    parts.push({ kind: 'rule', ruleIds, text });
    cursor = start + text.length;
  });
  if (cursor < prompt.length)
    parts.push({ kind: 'text', text: prompt.slice(cursor) });
  offBefore(undefined);
  return parts;
}
