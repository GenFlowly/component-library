import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ActivityEvent } from './activity.models';
import { reduceActivity } from './activity.reduce';
import { thinkingRun } from './thinking';
import ActivityPanel from './ActivityPanel';
import changesThenApproved from './fixtures/approval_changes_then_approved.json';
import rejected from './fixtures/approval_rejected.json';
import noReply from './fixtures/approval_no_reply.json';
import stoppedWaiting from './fixtures/approval_stopped_while_waiting.json';
import toolApproval from './fixtures/tool_approval_mixed.json';

const events = (f: { events: unknown[] }) => f.events as ActivityEvent[];
const run = (f: { events: unknown[] }, live = false) =>
  thinkingRun(events(f), reduceActivity(events(f), { isLive: live }), {
    isLive: live,
  });
const openPanel = (f: {
  events: unknown[];
  live?: boolean;
  stop_reason?: string | null;
}) => {
  render(
    <ActivityPanel
      events={events(f)}
      isLive={!!f.live}
      stopReason={f.stop_reason}
      defaultOpen
    />
  );
  return screen.getAllByTestId('thinking-step');
};
const rowNamed = (rows: HTMLElement[], text: string) =>
  rows.find(r => r.textContent?.includes(text))!;
const toggle = (row: HTMLElement) =>
  fireEvent.click(within(row).getByTestId('thinking-step-toggle'));

describe('an Approval step in the thinking panel', () => {
  test('each answered round is a row with its decision; the wait folds into it', () => {
    const rows = run(changesThenApproved).rows.filter(
      r => r.kind === 'approval'
    );
    expect(rows.map(r => r.approval)).toEqual([
      {
        outcome: 'changes',
        round: 1,
        maxRounds: 3,
        question: 'Send this email?',
        shown: 'Draft',
        note: 'Suggest 10am on Thursday, and make it a bit shorter.',
        sentBack: 'Draft',
      },
      {
        outcome: 'approved',
        round: 2,
        maxRounds: 3,
        question: 'Send this email?',
        shown: 'Draft',
        note: undefined,
        sentBack: undefined,
      },
    ]);
  });

  test('its rows say the answer, and open on what was asked, shown and answered', () => {
    const rows = openPanel(changesThenApproved);
    const first = rows.find(
      r =>
        r.textContent?.includes('Approval') &&
        r.textContent?.includes('you asked for changes')
    )!;
    toggle(first);
    const detail = within(first).getByTestId('activity-approval-detail');
    expect(detail).toHaveTextContent('AskedSend this email?');
    expect(detail).toHaveTextContent('Showed Draft’s response');
    expect(detail).toHaveTextContent('Your answerAsk for changes');
    expect(
      within(first).getByTestId('activity-approval-note')
    ).toHaveTextContent(
      '“Suggest 10am on Thursday, and make it a bit shorter.”'
    );
    expect(detail).toHaveTextContent('Sent back to Draft');

    const second = rowNamed(rows, 'Approval · round 2');
    expect(second).toHaveTextContent('approved');
    toggle(second);
    expect(
      within(second).getByTestId('activity-approval-detail')
    ).toHaveTextContent('Showed Draft’s response, round 2');
    expect(
      within(second).getByTestId('activity-approval-detail')
    ).toHaveTextContent('Passed on unchanged as approved');
  });

  test('while the live run waits for the person, the header says so', () => {
    const all = events(changesThenApproved);
    const firstPause = all.findIndex(
      e => e.type === 'step.end' && (e as any).interrupted
    );
    render(
      <ActivityPanel events={all.slice(0, firstPause + 1)} isLive defaultOpen />
    );
    expect(screen.getByText('Waiting for you')).toBeInTheDocument();
    expect(screen.queryByText('Thinking')).not.toBeInTheDocument();
  });

  test('the clock stands still while the run waits on the person', () => {
    jest.useFakeTimers();
    const all = events(changesThenApproved);
    const firstPause = all.findIndex(
      e => e.type === 'step.end' && (e as any).interrupted
    );
    const paused = all.slice(0, firstPause + 1);
    render(<ActivityPanel events={paused} isLive defaultOpen />);
    const time = () => screen.getByTestId('activity-panel').textContent;
    const before = time();
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(time()).toBe(before);
    jest.useRealTimers();
  });

  test('rejected, no reply and stopped while waiting each read as such', () => {
    expect(rowNamed(openPanel(rejected), 'Approval')).toHaveTextContent(
      'rejected'
    );
    document.body.innerHTML = '';
    expect(rowNamed(openPanel(noReply), 'Approval')).toHaveTextContent(
      'no reply in time'
    );
    document.body.innerHTML = '';
    expect(rowNamed(openPanel(stoppedWaiting), 'Approval')).toHaveTextContent(
      'you stopped it'
    );
  });
});

describe('a tool call that asked first', () => {
  test('only the calls the person approved count as searches', () => {
    const view = reduceActivity(events(toolApproval), { isLive: false });
    expect(view.searches.used).toBe(1);
  });

  test('each card says what the person answered; a note shows under it', () => {
    const agent = openPanel(toolApproval).find(r =>
      r.textContent?.startsWith('Agent')
    )!;
    toggle(agent);
    const cards = within(agent).getAllByTestId('tool-card');
    const lines = cards.map(c => c.textContent ?? '');
    expect(lines.filter(l => l.includes('Asked you · Approved'))).toHaveLength(
      1
    );
    expect(
      lines.filter(l => l.includes('Asked you · You asked for changes'))
    ).toHaveLength(1);
    expect(lines.filter(l => l.includes('Asked you · Rejected'))).toHaveLength(
      1
    );
    expect(screen.getByTestId('tool-card-asked-note')).toHaveTextContent(
      '“Search homedepot.com only, and look for solid-color stain, not paint.”'
    );
  });
});
