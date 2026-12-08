import { stepRunsOf } from './stepRuns';
import { ActivityEvent } from '../ActivityPanel/activity.models';

const start = (at: number): ActivityEvent =>
  ({
    v: 2,
    at,
    type: 'step.start',
    id: `check:${at}`,
    kind: 'llm',
    node: 'check',
    name: 'Check',
  }) as ActivityEvent;
const end = (at: number, interrupted?: boolean): ActivityEvent =>
  ({
    v: 2,
    at,
    type: 'step.end',
    id: `check:${at - 100}`,
    kind: 'llm',
    node: 'check',
    name: 'Check',
    duration_ms: 100,
    ...(interrupted ? { interrupted: true } : {}),
  }) as ActivityEvent;

describe('stepRunsOf', () => {
  test('a step the run paused in shows stopped, not done', () => {
    const runs = stepRunsOf(
      {
        events: [
          { v: 2, at: 0, type: 'turn.start' } as ActivityEvent,
          start(100),
          end(200, true),
        ],
        isLive: true,
      },
      {}
    );
    expect(runs.steps.check.status).toBe('stopped');
  });

  test('after the reply, the same step ends done', () => {
    const runs = stepRunsOf(
      {
        events: [
          { v: 2, at: 0, type: 'turn.start' } as ActivityEvent,
          start(100),
          end(200, true),
          start(300),
          end(400),
        ],
        isLive: true,
      },
      {}
    );
    expect(runs.steps.check.status).toBe('done');
  });

  test('a step carries what it gave back, and how long it was when cut', () => {
    const gave = (developer: object, forEach?: string): ActivityEvent =>
      ({
        ...end(200),
        developer,
        ...(forEach ? { forEach } : {}),
      }) as ActivityEvent;
    const output = (developer: object, forEach?: string) =>
      stepRunsOf(
        { events: [start(100), gave(developer, forEach)], isLive: false },
        {}
      ).steps[forEach ?? 'check']?.output;
    expect(output({ response_excerpt: '{"verdict":"ok"}' })).toEqual({
      text: '{"verdict":"ok"}',
      chars: undefined,
    });
    expect(
      output({ response_excerpt: 'Draft…', response_chars: 4000 })
    ).toEqual({ text: 'Draft…', chars: 4000 });
    expect(output({ prompt_excerpt: 'p' })).toBeUndefined();
    expect(output({ response_excerpt: 'branch' }, 'each')).toBeUndefined();
  });
});
