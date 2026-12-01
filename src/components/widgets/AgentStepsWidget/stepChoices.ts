/** A step type "Add a step" offers. */
export interface StepChoice {
  nodeType: string;
  label: string;
  description: string;
  group: 'steps' | 'flow';
  /** Shown but not addable yet. */
  disabled?: boolean;
}

/**
 * What "Add a step" offers, in order: the steps, then the flow steps. Flow
 * steps are listed but can't be added until the Steps view edits what goes
 * inside them.
 */
export const DEFAULT_STEP_CHOICES: StepChoice[] = [
  {
    nodeType: 'GENERATION',
    label: 'LLM step',
    description: 'One model call. Writes the answer or values for later steps.',
    group: 'steps',
  },
  {
    nodeType: 'MEMORY',
    label: 'Memory',
    description: 'Adds what the system knows about this person.',
    group: 'steps',
  },
  {
    nodeType: 'HUMAN_INPUT',
    label: 'Human check',
    description: 'Pauses the run until a person replies.',
    group: 'steps',
  },
  {
    nodeType: 'FOR_EACH',
    label: 'For each',
    description: 'Runs the steps inside once per item, in parallel.',
    group: 'flow',
    disabled: true,
  },
  {
    nodeType: 'PARALLEL',
    label: 'Parallel',
    description: 'Runs branches side by side, then joins.',
    group: 'flow',
    disabled: true,
  },
  {
    nodeType: 'LOOP',
    label: 'Loop',
    description:
      'Repeats the steps inside until an exit route or the pass cap.',
    group: 'flow',
    disabled: true,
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
