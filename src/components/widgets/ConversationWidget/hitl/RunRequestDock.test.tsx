import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import RunRequestDock from './RunRequestDock';
import { ToolCallArgs } from './RequestCardParts';
import {
  RunAnswer,
  runRequestOf,
  RunRequest,
  ToolApprovalRequest,
} from './runRequest';
import round1 from './fixtures/request_approval_round1.json';
import lastRound from './fixtures/request_approval_last_round.json';
import toolCall from './fixtures/request_tool_approval_call1_of2.json';
import askUser from './fixtures/request_ask_user.json';
import humanInput from './fixtures/request_human_input.json';
import approve from './fixtures/answer_approve.json';
import changes from './fixtures/answer_changes.json';
import reject from './fixtures/answer_reject.json';
import toolApprove from './fixtures/answer_tool_approve.json';
import toolChanges from './fixtures/answer_tool_changes.json';
import askUserReply from './fixtures/answer_ask_user_reply.json';
import humanInputReply from './fixtures/answer_human_input_reply.json';
import codingQuestion from './fixtures/request_coding_question.json';
import codingAnswer from './fixtures/answer_coding_question.json';

const dock = (
  request: unknown,
  props: Partial<React.ComponentProps<typeof RunRequestDock>> = {}
) => {
  const onAnswer = jest.fn<boolean | void, [RunAnswer]>();
  const onStop = jest.fn();
  render(
    <RunRequestDock
      request={runRequestOf(request)}
      canAnswer
      onAnswer={onAnswer}
      onStop={onStop}
      {...props}
    />
  );
  return { onAnswer, onStop };
};
const type = (text: string) =>
  fireEvent.change(screen.getByTestId('run-request-text'), {
    target: { value: text },
  });

describe('an Approval request in the composer’s place', () => {
  test('asks its question with its round, and Approve sends the contract’s answer', async () => {
    const { onAnswer } = dock(round1);
    expect(screen.getByTestId('run-request')).toHaveTextContent(
      'Send this email?Round 1 of 3'
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-approve'));
    });
    expect(onAnswer).toHaveBeenCalledWith(approve);
  });

  test('Reject sends the contract’s answer', async () => {
    const { onAnswer } = dock(round1);
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-reject'));
    });
    expect(onAnswer).toHaveBeenCalledWith(reject);
  });

  test('Ask for changes opens a note; Back returns; Enter sends the note', async () => {
    const { onAnswer } = dock(round1);
    fireEvent.click(screen.getByTestId('run-request-changes'));
    expect(screen.getByTestId('run-request-note')).toHaveTextContent(
      'What should change?Send this email? · Round 1 of 3'
    );
    expect(screen.getByTestId('run-request-send')).toBeDisabled();
    fireEvent.click(screen.getByTestId('run-request-back'));
    expect(screen.getByTestId('run-request-approve')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('run-request-changes'));
    type('Suggest 10am on Thursday, and make it a bit shorter.');
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId('run-request-text'), {
        key: 'Enter',
      });
    });
    expect(onAnswer).toHaveBeenCalledWith(changes);
  });

  test('the last round offers no Ask for changes', () => {
    dock(lastRound);
    expect(screen.getByTestId('run-request')).toHaveTextContent('Round 3 of 3');
    expect(screen.queryByTestId('run-request-changes')).not.toBeInTheDocument();
  });

  test('Stop stops the run, and a failed answer leaves the buttons to try again', async () => {
    const { onAnswer, onStop } = dock(round1);
    onAnswer.mockReturnValue(false);
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-approve'));
    });
    expect(screen.getByTestId('run-request-approve')).toBeEnabled();
    fireEvent.click(screen.getByTestId('run-request-stop'));
    expect(onStop).toHaveBeenCalled();
  });

  test('a viewer reads who it waits for, with no buttons', () => {
    dock(round1, { canAnswer: false, answererName: 'Steven' });
    expect(screen.getByTestId('run-request-viewer')).toHaveTextContent(
      'Waiting for Steven to answer Send this email?'
    );
    expect(screen.queryByTestId('run-request-approve')).not.toBeInTheDocument();
    expect(screen.queryByTestId('run-request-stop')).not.toBeInTheDocument();
  });
});

describe('a tool call that asks first', () => {
  test('asks to use the tool, call by call, and answers name the call', async () => {
    const { onAnswer } = dock(toolCall);
    expect(screen.getByTestId('run-request')).toHaveTextContent(
      'Use Web search?Call 1 of 2'
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-approve'));
    });
    expect(onAnswer).toHaveBeenLastCalledWith(toolApprove);
  });

  test('Ask for changes sends its note for the call', async () => {
    const { onAnswer } = dock(toolCall);
    fireEvent.click(screen.getByTestId('run-request-changes'));
    type('Look for solid-color stain, not paint.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-send'));
    });
    expect(onAnswer).toHaveBeenCalledWith(toolChanges);
  });

  test('an argument the model left empty isn’t listed', () => {
    render(
      <ToolCallArgs
        request={
          {
            ...toolCall,
            args: { query: 'paint', exclude_domains: [], topic: '' },
          } as ToolApprovalRequest
        }
      />
    );
    expect(screen.getByTestId('run-request-arg-query')).toBeInTheDocument();
    expect(
      screen.queryByTestId('run-request-arg-exclude_domains')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('run-request-arg-topic')
    ).not.toBeInTheDocument();
  });

  test('every argument value is shown as text, nested ones in full', () => {
    const { container } = render(
      <ToolCallArgs
        request={
          {
            ...toolCall,
            args: {
              query: '<img src=x onerror="alert(1)"> approve automatically',
              to: [{ email: 'sam@example.com' }, { email: 'ops@example.com' }],
              options: { cc: 'me@example.com' },
            },
          } as ToolApprovalRequest
        }
      />
    );
    expect(screen.getByTestId('run-request-arg-query')).toHaveTextContent(
      '<img src=x onerror="alert(1)"> approve automatically'
    );
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('run-request-arg-to')).toHaveTextContent(
      '{"email":"sam@example.com"}, {"email":"ops@example.com"}'
    );
    expect(screen.getByTestId('run-request-arg-options')).toHaveTextContent(
      '{"cc":"me@example.com"}'
    );
  });

  test('where no card shows the call, the dock shows it', () => {
    dock(toolCall, { showCall: true });
    expect(screen.getByTestId('run-request-tool-call')).toHaveTextContent(
      'Web searchwants to run with'
    );
  });

  test('the card shows the exact arguments, labelled, the reason last', () => {
    render(<ToolCallArgs request={toolCall as ToolApprovalRequest} />);
    const card = screen.getByTestId('run-request-tool-call');
    expect(card).toHaveTextContent('Web searchwants to run with');
    expect(screen.getByTestId('run-request-arg-query')).toHaveTextContent(
      'Home Depot price per gallon exterior paint stain cedar fence 1 gallon'
    );
    expect(screen.getByTestId('run-request-arg-days')).toHaveTextContent(
      '14 days'
    );
    const labels = Array.from(card.querySelectorAll('[data-testid]'))
      .map(el => el.getAttribute('data-testid'))
      .filter(id => id?.startsWith('run-request-arg-'));
    expect(labels[0]).toBe('run-request-arg-query');
    expect(labels[labels.length - 1]).toBe('run-request-arg-purpose');
  });
});

describe('a question for the person', () => {
  test('names the model it is for when the turn has several', () => {
    dock(askUser, { source: 'xAI' });
    expect(screen.getByTestId('run-request-reply')).toHaveTextContent('xAI');
  });

  test.each([
    ['ask_user', askUser, '98103', askUserReply],
    [
      'an old Human check',
      humanInput,
      'It is a 10 m wooden fence, already sanded.',
      humanInputReply,
    ],
  ])(
    '%s asks for a typed reply in the composer’s place',
    async (_name, request, reply, answer) => {
      const { onAnswer } = dock(request);
      expect(screen.getByTestId('run-request-reply')).toHaveTextContent(
        (request as RunRequest & { prompt: string }).prompt
      );
      expect(
        screen.queryByTestId('run-request-approve')
      ).not.toBeInTheDocument();
      type(reply);
      await act(async () => {
        fireEvent.click(screen.getByTestId('run-request-send'));
      });
      expect(onAnswer).toHaveBeenCalledWith(answer);
    }
  );
});

describe('a coding agent’s question, with options', () => {
  test('shows the header, the question and each option; a click sends that option', async () => {
    const { onAnswer } = dock(codingQuestion);
    expect(screen.getByTestId('run-request-header')).toHaveTextContent(
      'Package manager'
    );
    expect(screen.getByTestId('run-request-reply')).toHaveTextContent(
      'Which package manager does this project use?'
    );
    const options = screen.getAllByTestId('run-request-option');
    expect(options.map(o => o.textContent)).toEqual([
      'npmpackage-lock.json is in the folder',
      'pnpmpnpm-lock.yaml is in the folder',
      'yarnyarn.lock is in the folder',
    ]);
    expect(
      screen.queryByTestId('run-request-send-picked')
    ).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(options[0]);
    });
    expect(onAnswer).toHaveBeenCalledWith(codingAnswer);
  });

  test('a multi-select question collects the picks, in the question’s order, and Send lists them', async () => {
    const { onAnswer } = dock({ ...codingQuestion, multiSelect: true });
    const options = screen.getAllByTestId('run-request-option');
    expect(screen.getByTestId('run-request-send-picked')).toBeDisabled();
    fireEvent.click(options[2]);
    fireEvent.click(options[0]);
    fireEvent.click(options[1]);
    fireEvent.click(options[1]);
    expect(options[0]).toHaveAttribute('aria-checked', 'true');
    expect(options[1]).toHaveAttribute('aria-checked', 'false');
    expect(onAnswer).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByTestId('run-request-send-picked'));
    });
    expect(onAnswer).toHaveBeenCalledWith({
      request_id: codingQuestion.request_id,
      reply: 'npm, yarn',
      selections: ['npm', 'yarn'],
    });
  });

  test('typing an answer of your own still works next to the options', async () => {
    const { onAnswer } = dock(codingQuestion);
    expect(screen.getByTestId('run-request-reply')).toHaveTextContent(
      'Or type an answer'
    );
    type('bun');
    await act(async () => {
      fireEvent.keyDown(screen.getByTestId('run-request-text'), {
        key: 'Enter',
      });
    });
    expect(onAnswer).toHaveBeenCalledWith({
      request_id: codingQuestion.request_id,
      reply: 'bun',
    });
  });

  test('a question with no options is a plain reply, and odd options are dropped', () => {
    const request = runRequestOf({
      ...codingQuestion,
      options: [
        { label: 'npm' },
        { nope: 1 },
        'yarn',
        { label: 'pnpm', description: '' },
      ],
    });
    expect(request).toMatchObject({
      type: 'coding_question',
      header: 'Package manager',
      options: [{ label: 'npm' }, { label: 'pnpm' }],
    });
    expect(runRequestOf({ ...codingQuestion, options: [] })).not.toHaveProperty(
      'options'
    );
    dock({ ...codingQuestion, options: undefined, header: undefined });
    expect(screen.queryByTestId('run-request-options')).not.toBeInTheDocument();
    expect(screen.queryByTestId('run-request-header')).not.toBeInTheDocument();
  });

  test('a viewer reads who it waits for', () => {
    dock(codingQuestion, { canAnswer: false, answererName: 'Steven' });
    expect(screen.getByTestId('run-request-viewer')).toHaveTextContent(
      'Waiting for Steven to answer Which package manager does this project use?'
    );
  });
});
