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
});
