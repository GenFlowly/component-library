/** A step type "Add a step" offers. */
export interface StepChoice {
  nodeType: string;
  label: string;
  description: string;
  group: 'steps' | 'flow';
  /** Shown but not addable yet. */
  disabled?: boolean;
  /** Offered only inside the Mac app, and never inside a flow step. */
  desktopOnly?: boolean;
}

/** What "Add a step" offers, in order: the steps, then the flow steps. */
export const DEFAULT_STEP_CHOICES: StepChoice[] = [
  {
    nodeType: 'GENERATION',
    label: 'LLM Loop',
    description:
      'Calls the model. When it asks for tools, runs them and calls it again, until it answers (at most Max rounds). Writes the response or values for later steps.',
    group: 'steps',
  },
  {
    nodeType: 'MEMORY',
    label: 'Memory',
    description: 'Adds what the system knows about this person.',
    group: 'steps',
  },
  {
    nodeType: 'APPROVAL',
    label: 'Approval',
    description:
      'Shows an earlier step’s response and waits: approve, ask for changes, or reject.',
    group: 'steps',
  },
  {
    nodeType: 'CODING_AGENT',
    label: 'Coding agent',
    description:
      "Runs Claude Code, Codex or OpenCode on your Mac, in a folder you choose. Its final answer is the step's response.",
    group: 'steps',
    desktopOnly: true,
  },
  {
    nodeType: 'FOR_EACH',
    label: 'For each',
    description: 'Runs the steps inside once per item, in parallel.',
    group: 'flow',
  },
  {
    nodeType: 'PARALLEL',
    label: 'Parallel',
    description: 'Runs branches side by side, then joins.',
    group: 'flow',
  },
  {
    nodeType: 'LOOP',
    label: 'Loop',
    description:
      'Repeats the steps inside until an exit route or the pass cap.',
    group: 'flow',
  },
  {
    nodeType: 'ROUTE',
    label: 'Route',
    description:
      'Sends the run down one of several paths, by rules on the values so far.',
    group: 'flow',
  },
];

/** `base`, or `base 2`, `base 3`… whichever no step is named yet. */
export function uniqueStepName(base: string, taken: string[]): string {
  const names = new Set(taken);
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}
