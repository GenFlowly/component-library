import fs from 'fs';
import path from 'path';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ActivityPanel from './ActivityPanel';
import { ActivityCodingEvent, ActivityEvent } from './activity.models';
import { reduceActivity } from './activity.reduce';
import { thinkingRun } from './thinking';
import codingStep from './fixtures/coding_step.json';

const golden = codingStep.events as ActivityEvent[];

const START = {
  v: 2,
  at: 0,
  type: 'step.start',
  id: 'C:1',
  kind: 'coding',
  node: 'C',
  name: 'Fix it',
  node_type: 'CODING_AGENT',
  agent: 'claude-code',
  workspace: 'genai-proxy-service',
};
const batch = (events: ActivityCodingEvent[], at = 500) => ({
  v: 2,
  at,
  type: 'step.coding',
  id: 'C:1',
  node: 'C',
  events,
});
const end = (extra: Record<string, unknown> = {}) => ({
  v: 2,
  at: 6000,
  type: 'step.end',
  id: 'C:1',
  kind: 'coding',
  node: 'C',
  name: 'Fix it',
  duration_ms: 6000,
  agent: 'claude-code',
  ...extra,
});
const log = (...events: object[]) =>
  [{ v: 2, at: 0, type: 'turn.start' }, START, ...events] as ActivityEvent[];

/** Every kind of thing a coding agent does, as the runner reports it. */
const EVERYTHING: ActivityCodingEvent[] = [
  { seq: 1, type: 'message', text: 'Looking at the failing test.' },
  { seq: 2, type: 'file_read', path: 'src/pricing.test.ts' },
  { seq: 3, type: 'command', status: 'started', command: 'npm test' },
  {
    seq: 4,
    type: 'command',
    status: 'finished',
    command: 'npm test',
    exitCode: 1,
    text: '1 failing',
  },
  { seq: 5, type: 'file_edit', path: 'src/pricing.test.ts' },
  {
    seq: 6,
    type: 'command',
    status: 'refused',
    command: 'rm -rf build',
    text: 'not allowed at Edit files',
  },
  {
    seq: 7,
    type: 'command',
    command: 'npm test',
    exitCode: 0,
    text: '214 passing',
  },
  {
    seq: 8,
    type: 'tool',
    tool: 'mcp__linear__get_issue',
    status: 'used',
    text: 'UA-12: Pricing label',
  },
  { seq: 9, type: 'usage', text: '18200 tokens in, 950 out, $0.0600' },
  {
    seq: 10,
    type: 'final',
    text: 'Changed the label to Team; all tests pass.',
  },
];
const FINISHED_END = end({
  exit_status: 0,
  files_changed: [
    { path: 'src/pricing.test.ts', added: 1, removed: 1 },
    { path: 'src/plans.ts', added: 4, removed: 0 },
  ],
  usage: {
    inputTokens: 200,
    cacheReadTokens: 18000,
    outputTokens: 950,
    costUsd: 0.06,
  },
  response: 'Changed the label to Team; all tests pass.',
});

function openPanel(
  events: ActivityEvent[],
  options: { isLive?: boolean; stopReason?: string } = {}
) {
  render(
    <ActivityPanel
      events={events}
      isLive={options.isLive ?? false}
      stopReason={options.stopReason}
      defaultOpen
    />
  );
  const row = screen
    .getAllByTestId('thinking-step')
    .find(r => r.getAttribute('data-kind') === 'coding')!;
  return row;
}

function openRow(row: HTMLElement) {
  if (!within(row).queryByTestId('thinking-step-detail'))
    fireEvent.click(within(row).getByTestId('thinking-step-toggle'));
  return within(row).getByTestId('coding-detail');
}

describe('a coding step in the thinking panel', () => {
  it('the golden log reduces to one row titled for its agent and workspace, with its duration and lane', () => {
    const view = reduceActivity(golden, {});
    const run = thinkingRun(golden, view, { isLive: false });
    const coding = run.rows.filter(r => r.kind === 'coding');
    expect(coding).toHaveLength(1);
    expect(coding[0]).toMatchObject({
      status: 'done',
      durationMs: 9800,
      coding: {
        agent: 'claude-code',
        workspace: 'website',
        ending: 'finished',
      },
    });
    expect(coding[0].coding!.events.map(e => e.type)).toEqual([
      'message',
      'file_read',
      'file_edit',
      'command',
    ]);
    expect(run.timeline!.legend.map(l => l.lane)).toContain('coding');
    expect(view.phases.find(p => p.id === 'coding')?.ms).toBe(9800);
    expect(view.beats.some(b => b.id === 'NODCODER001:1')).toBe(false);

    const row = openPanel(golden);
    expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
      'Claude Code in website'
    );
    expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
      'changed 1 file · +1 −1'
    );
    expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
      '9.8s'
    );
  });

  it('shows each thing it did: messages, commands with exit codes, files, an MCP call, the answer, files changed and usage', () => {
    const row = openPanel(
      log(batch(EVERYTHING), FINISHED_END, {
        v: 2,
        at: 6100,
        type: 'turn.end',
        outcome: 'completed',
      })
    );
    const detail = openRow(row);
    expect(within(detail).getByTestId('coding-message')).toHaveTextContent(
      'Looking at the failing test.'
    );
    expect(within(detail).getByTestId('coding-read')).toHaveTextContent(
      'Read src/pricing.test.ts'
    );
    expect(within(detail).getByTestId('coding-edit')).toHaveTextContent(
      'Edited src/pricing.test.ts'
    );
    const commands = within(detail).getAllByTestId('coding-command');
    // A started command is replaced by its finish.
    expect(commands.map(c => c.textContent)).toEqual([
      '$ npm test exit 11 failing',
      '$ rm -rf build not allowednot allowed at Edit files',
      '$ npm test exit 0214 passing',
    ]);
    expect(commands.map(c => c.getAttribute('data-failed'))).toEqual([
      'true',
      'true',
      null,
    ]);
    expect(within(detail).getByTestId('coding-mcp')).toHaveTextContent(
      'get_issue on linear'
    );
    expect(within(detail).getByTestId('coding-mcp')).toHaveTextContent(
      'UA-12: Pricing label'
    );
    expect(within(detail).getByTestId('coding-answer')).toHaveTextContent(
      'Changed the label to Team; all tests pass.'
    );
    const files = within(detail).getByTestId('coding-files');
    expect(files).toHaveTextContent('src/pricing.test.ts +1 −1');
    expect(files).toHaveTextContent('src/plans.ts +4 −0');
    const usage = within(detail).getByTestId('coding-usage');
    expect(usage).toHaveTextContent('18,200 tokens in · 950 out · $0.06');
    expect(usage).toHaveTextContent(
      'Billed to your own Claude login or Anthropic API key, not to Unbiase AI.'
    );
    expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
      'changed 2 files · +5 −1'
    );
  });

  it.each([
    [
      'claude-code',
      'Claude Code',
      'Billed to your own Claude login or Anthropic API key, not to Unbiase AI.',
    ],
    [
      'codex',
      'Codex',
      'Billed to your own ChatGPT login or OpenAI API key, not to Unbiase AI.',
    ],
    [
      'opencode',
      'OpenCode',
      'Not billed to you or to Unbiase AI: OpenCode runs only its free models.',
    ],
    ['aider', 'aider', 'Billed to your own account, not to Unbiase AI.'],
  ])('says who %s usage is billed to', (agent, name, billed) => {
    const row = openPanel([
      { v: 2, at: 0, type: 'turn.start' },
      { ...START, agent },
      batch([]),
      end({ agent, usage: { inputTokens: 1, outputTokens: 1 } }),
    ] as ActivityEvent[]);
    expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
      `${name} in genai-proxy-service`
    );
    const usage = within(openRow(row)).getByTestId('coding-usage');
    expect(usage).toHaveTextContent(billed);
    expect(usage.textContent).not.toMatch(/ChatGPT login,/);
  });

  describe('each state', () => {
    it('running: the row ticks, and says what the agent is doing now', () => {
      const row = openPanel(log(batch(EVERYTHING.slice(0, 3))), {
        isLive: true,
      });
      expect(row).toHaveAttribute('data-status', 'running');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'running npm test'
      );
      expect(
        within(openRow(row)).getAllByTestId('coding-command')[0]
      ).toHaveTextContent('$ npm test running');
    });

    it('running: editing a file', () => {
      const row = openPanel(
        log(
          batch([
            { seq: 1, type: 'file_edit', path: '/Users/a/site/src/app.ts' },
          ])
        ),
        { isLive: true }
      );
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'editing app.ts'
      );
    });

    it('before any Mac takes the job: waiting for your Mac', () => {
      const row = openPanel(log(batch([])), { isLive: true });
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'waiting for your Mac'
      );
      expect(
        within(row).getByTestId('thinking-step-toggle')
      ).not.toHaveTextContent('working');
    });

    it('claimed by the Mac, before the person approves the run there', () => {
      const row = openPanel(
        log(batch([{ seq: -1, type: 'phase', phase: 'claimed' }])),
        { isLive: true }
      );
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'waiting for your approval in Unbiase Code'
      );
    });

    it('started after approval, with nothing done yet: working', () => {
      const row = openPanel(
        log(
          batch([
            { seq: -1, type: 'phase', phase: 'claimed' },
            { seq: 0, type: 'phase', phase: 'started' },
          ])
        ),
        { isLive: true }
      );
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'working'
      );
      expect(
        within(openRow(row)).queryByTestId('coding-command')
      ).not.toBeInTheDocument();
    });

    it('asking the person a question, until it is answered', () => {
      const asked = {
        seq: 2,
        type: 'question',
        status: 'asked',
        text: 'Which package manager does this project use?',
      };
      const row = openPanel(
        log(
          batch([{ seq: 1, type: 'file_read', path: 'package.json' }, asked])
        ),
        { isLive: true }
      );
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'asking: Which package manager does this project use?'
      );
      expect(
        within(openRow(row)).getByTestId('coding-question')
      ).toHaveTextContent(
        'Asked: Which package manager does this project use?'
      );
    });

    it('a question answered: the line shows the answer, and the row moves on', () => {
      const asked = {
        seq: 2,
        type: 'question',
        status: 'asked',
        text: 'Which package manager does this project use?',
      };
      const answered = openPanel(
        log(
          batch([
            { seq: 1, type: 'file_read', path: 'package.json' },
            asked,
            { ...asked, seq: 3, status: 'answered', answer: 'npm' },
            { seq: 4, type: 'file_edit', path: 'package.json' },
          ])
        ),
        { isLive: true }
      );
      expect(
        within(answered).getByTestId('thinking-step-toggle')
      ).toHaveTextContent('editing package.json');
      const questions = within(openRow(answered)).getAllByTestId(
        'coding-question'
      );
      expect(questions[1]).toHaveTextContent('Answered: npm');
    });

    it('finished with no change', () => {
      const row = openPanel(
        log(batch([]), end({ exit_status: 0, files_changed: [] }), {
          v: 2,
          at: 6100,
          type: 'turn.end',
          outcome: 'completed',
        })
      );
      expect(row).toHaveAttribute('data-status', 'done');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'changed no files'
      );
    });

    it('failed, with its message', () => {
      const row = openPanel(
        log(
          end({
            error: "Claude Code isn't installed on this Mac.",
            error_code: 'CODING_AGENT_CLI_MISSING',
            error_params: { agent: 'Claude Code' },
          })
        )
      );
      expect(row).toHaveAttribute('data-status', 'failed');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        "Claude Code isn't installed on this Mac."
      );
      expect(
        within(openRow(row)).getByTestId('coding-ending')
      ).toHaveTextContent("Claude Code isn't installed on this Mac.");
    });

    it('stopped on the Mac', () => {
      const row = openPanel(
        log(
          batch(EVERYTHING.slice(0, 2)),
          end({
            error: 'The coding agent was stopped on the Mac.',
            error_code: 'CODING_AGENT_STOPPED',
          })
        )
      );
      expect(row).toHaveAttribute('data-status', 'stopped');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'stopped'
      );
      expect(
        within(openRow(row)).getByTestId('coding-ending')
      ).toHaveTextContent('Stopped before it finished.');
    });

    it('stopped by the person (Stop): the open step reads stopped', () => {
      const row = openPanel(log(batch(EVERYTHING.slice(0, 2))), {
        stopReason: 'cancelled',
      });
      expect(row).toHaveAttribute('data-status', 'stopped');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'stopped'
      );
    });

    it('disconnected', () => {
      const row = openPanel(
        log(
          end({
            error:
              'The Mac app stopped responding while the coding agent worked.',
            error_code: 'CODING_AGENT_DISCONNECTED',
          })
        )
      );
      expect(row).toHaveAttribute('data-status', 'failed');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'the Mac app disconnected'
      );
      expect(
        within(openRow(row)).getByTestId('coding-ending')
      ).toHaveTextContent('The Mac app stopped responding');
    });

    it('time limit reached', () => {
      const row = openPanel(
        log(
          end({
            error:
              "The coding agent didn't finish within its 20-minute time limit.",
            error_code: 'CODING_AGENT_TIME_LIMIT',
            error_params: { minutes: '20' },
          })
        )
      );
      expect(row).toHaveAttribute('data-status', 'failed');
      expect(within(row).getByTestId('thinking-step-toggle')).toHaveTextContent(
        'time limit reached'
      );
      expect(
        within(openRow(row)).getByTestId('coding-ending')
      ).toHaveTextContent('20-minute time limit');
    });
  });

  it('the last message, when it is the answer, shows once, as the answer', () => {
    const answer = 'Changed the label to Team; all tests pass.';
    const row = openPanel(
      log(
        batch([
          { seq: 1, type: 'message', text: 'Looking at it.' },
          { seq: 2, type: 'message', text: answer },
          { seq: 3, type: 'final', text: answer },
        ]),
        end({ exit_status: 0, files_changed: [], response: answer })
      )
    );
    const detail = openRow(row);
    expect(
      within(detail)
        .getAllByTestId('coding-message')
        .map(m => m.textContent)
    ).toEqual(['Looking at it.']);
    expect(within(detail).getByTestId('coding-answer')).toHaveTextContent(
      answer
    );
  });

  it('a batch sent twice shows each event once', () => {
    const row = openPanel(
      log(
        batch(EVERYTHING.slice(0, 2)),
        batch(EVERYTHING.slice(0, 2)),
        FINISHED_END
      )
    );
    expect(within(openRow(row)).getAllByTestId('coding-read')).toHaveLength(1);
  });

  it('has its Coding colour in both themes, for its lane and its phase', () => {
    const styles = (file: string) =>
      fs.readFileSync(path.join(__dirname, file), 'utf8');
    const themes = fs.readFileSync(
      path.join(__dirname, '../../../styles/themes.scss'),
      'utf8'
    );
    expect(themes.match(/--color-accent-fuchsia: #[0-9a-f]{6};/g)).toHaveLength(
      2
    );
    expect(styles('Thinking.module.scss')).toMatch(
      /\.lane-coding \{\s+--lane: #\{\$color-accent-fuchsia\};/
    );
    expect(styles('ActivityPanel.module.scss')).toMatch(
      /\.phase-coding \{\s+background: var\(--color-accent-fuchsia\);/
    );
  });

  it('keeps long commands and paths inside a phone-width row', () => {
    const scss = fs.readFileSync(
      path.join(__dirname, 'Thinking.module.scss'),
      'utf8'
    );
    for (const rule of ['codingCommand', 'codingOutput', 'codingMessage']) {
      const block = new RegExp(
        `\\.${rule}[^{]*\\{[^}]*overflow-wrap: anywhere`
      );
      expect(scss).toMatch(block);
    }
    expect(scss).toMatch(
      /\.codingHead \{[^}]*flex-wrap: wrap;[^}]*min-width: 0;/
    );
    expect(scss).toMatch(
      /\.codingOutput \{[^}]*max-height: 7\.5em;[^}]*overflow: auto;/
    );
  });
});
