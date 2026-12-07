import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { HARNESS_OPENING, WORKING_RULES } from './workingRules';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          props.onChange(e.target.value)
        }
      />
    );
  },
}));

const sentence = (id: string) => WORKING_RULES.find(r => r.id === id)!.sentence;

/** Every rule on but Delegation, as the agent template reads with Helpers off. */
const RULES = [
  HARNESS_OPENING,
  sentence('todos'),
  [
    sentence('knowledge'),
    sentence('refine'),
    sentence('web'),
    sentence('cite'),
  ].join(' '),
  sentence('files'),
  [sentence('skip'), sentence('stop'), sentence('fail')].join(' '),
].join('\n\n');

/** Memory → Agent (answers; tool loop through Tools) → End, plus Classify before it. */
const agent = (
  tools: string[] = [
    'search_knowledge_base',
    'web_search',
    'write_todos',
    'fs_write',
    'fs_read',
    'fs_list',
  ]
): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent-1-forked',
  entryPoint: 'classify',
  maxIterations: 40,
  edges: JSON.stringify({
    edges: [
      { from: 'classify', to: 'agent' },
      { from: 'tools', to: 'agent' },
    ],
    conditional_edges: [
      {
        from: 'agent',
        condition_key: 'tool_calls',
        condition_type: 'tool_route',
        routes: { builtin: 'tools', caller: END_NODE_ID, none: END_NODE_ID },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'classify',
      nodeType: 'GENERATION',
      name: 'Classify',
      config: '{"output_key":"intent"}',
    },
    {
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        output_key: 'generated_response',
        harness_prompt: RULES,
      }),
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: JSON.stringify({ tools }),
    },
  ],
});

function Harness({
  initial,
  latest,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);
const promptOf = (graph: AgentGraph | undefined) =>
  configOf(graph, 'agent').harness_prompt as string;

function openAgent(latest: { graph?: AgentGraph }, initial = agent()) {
  render(<Harness initial={initial} latest={latest} />);
  fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
}

/** The saved text "View as text" shows: everything but the struck rules and the runtime line. */
function shownText(): string {
  const body = screen
    .getByTestId('agent-steps-llm-agent-rules-text-body')
    .cloneNode(true) as HTMLElement;
  body.querySelectorAll('[data-ghost]').forEach(el => el.remove());
  return body.textContent ?? '';
}

describe('LLM step settings', () => {
  test('the answering step opens on its model summary, tool chips, How it works and the loop box', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    expect(
      screen.getByTestId('agent-steps-llm-agent-model-summary')
    ).toHaveTextContent(
      'No instruction · Platform default · Vendor default reasoning · up to 40 rounds'
    );
    expect(screen.getByText('Tools it may call')).toBeInTheDocument();
    expect(screen.getByText('4 of 8 on')).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-tool-chip-knowledge')
    ).toHaveTextContent('✓ Knowledge');
    expect(
      screen.getByTestId('agent-steps-llm-agent-tool-chip-helpers')
    ).toHaveTextContent('Helpers');
    expect(
      screen.getByTestId('agent-steps-llm-agent-rules-count')
    ).toHaveTextContent('9 of 10 rules on');
    expect(screen.getByTestId('agent-steps-llm-agent-loop')).toHaveTextContent(
      'Calls tools while the model asks for them, then answers · up to 40 rounds'
    );
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      'Platform default · 4 tools · 9 rules · up to 40 rounds'
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-model-edit'));
    expect(screen.getByTestId('agent-steps-name-agent')).toHaveValue('Agent');
    expect(
      screen.queryByTestId('agent-steps-settings-name')
    ).not.toBeInTheDocument();
    const persona =
      'The instruction is the agent’s persona. The working rules below are sent before it.';
    expect(screen.queryByText(persona)).not.toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-llm-agent-model-info-icon')
    ).toHaveAttribute('aria-label', persona);
  });

  test('turning a switch on or off changes harness_prompt by exactly one sentence', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-cite'));
    const off = promptOf(latest.graph);
    expect(off).toBe(RULES.replace(` ${sentence('cite')}`, ''));

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-cite'));
    expect(promptOf(latest.graph)).toBe(RULES);

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-stop'));
    expect(promptOf(latest.graph)).toBe(
      RULES.replace(`${sentence('stop')} `, '')
    );
  });

  test('a rule that needs web search is disabled while web search is off', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tools-toggle'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tool-web'));

    expect(configOf(latest.graph, 'tools').tools).not.toContain('web_search');
    const rule = screen.getByTestId('agent-steps-llm-agent-rule-web');
    expect(rule).toBeDisabled();
    expect(rule).toHaveAttribute('aria-checked', 'false');
    expect(
      within(
        screen.getByTestId('agent-steps-llm-agent-rule-row-web')
      ).getByLabelText('Turn on Web search in Tools to use this')
    ).toBeInTheDocument();
    // Its sentence went with the tool.
    expect(promptOf(latest.graph)).not.toContain(sentence('web'));

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tool-web'));
    expect(rule).toBeEnabled();
    expect(
      within(
        screen.getByTestId('agent-steps-llm-agent-rule-row-web')
      ).getByLabelText('Uses Web search')
    ).toBeInTheDocument();
    fireEvent.click(rule);
    expect(promptOf(latest.graph)).toBe(RULES);
  });

  test('"View as text" shows the saved harness_prompt, strikes the off rules and marks the hovered one', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-view-text'));
    expect(shownText()).toBe(RULES);
    const body = screen.getByTestId('agent-steps-llm-agent-rules-text-body');
    expect(body.querySelector('del')).toHaveTextContent(sentence('helpers'));
    expect(body.querySelector('[data-ghost="runtime"]')).toHaveTextContent(
      '[Added by the runtime each round] This is round n of 40.'
    );

    fireEvent.mouseEnter(
      screen.getByTestId('agent-steps-llm-agent-rule-row-web')
    );
    expect(body.querySelector('[data-rule="web"]')!.className).toMatch(
      /hoveredRule/
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-todos'));
    expect(shownText()).toBe(promptOf(latest.graph));
    expect(
      Array.from(body.querySelectorAll('del')).map(d => d.textContent)
    ).toEqual([sentence('todos'), sentence('helpers')]);
    expect(
      screen.getByTestId('agent-steps-llm-agent-view-text')
    ).toHaveTextContent('Hide text');
  });

  test('a custom rule is kept as typed, and Reset to recommended leaves it', () => {
    const latest: { graph?: AgentGraph } = {};
    openAgent(latest);
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-view-text'));
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom')
    );
    fireEvent.change(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom-input'),
      { target: { value: 'Answer in British English.' } }
    );
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-rules-text-custom-add')
    );
    expect(promptOf(latest.graph)).toBe(
      `${RULES}\n\nAnswer in British English.`
    );

    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-rule-stop'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-reset-rules'));
    // Helpers is off, so its rule stays off.
    expect(promptOf(latest.graph)).toBe(
      `${RULES}\n\nAnswer in British English.`
    );
  });

  test("tool switches on a non-answering step save that step's tools list", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={agent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    expect(screen.getByText('Tools this step may call')).toBeInTheDocument();
    expect(screen.queryByText('How it works')).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-tool-chip-similarity')
    );
    expect(configOf(latest.graph, 'classify').tools).toEqual(['similarity']);
    expect(configOf(latest.graph, 'tools')).toEqual(configOf(agent(), 'tools'));

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-tools-toggle')
    );
    fireEvent.click(screen.getByTestId('agent-steps-llm-classify-tool-web'));
    expect(configOf(latest.graph, 'classify').tools).toEqual([
      'similarity',
      'web_search',
    ]);
    fireEvent.change(screen.getByTestId('agent-steps-llm-classify-searches'), {
      target: { value: '2' },
    });
    expect(configOf(latest.graph, 'classify').maxWebSearches).toBe(2);
    expect(
      screen.getByTestId('agent-steps-llm-classify-loop')
    ).toBeInTheDocument();
  });

  test('a routing step says why it has no tools', () => {
    const graph = agent();
    graph.edges = JSON.stringify({
      edges: [{ from: 'tools', to: 'agent' }],
      conditional_edges: [
        {
          from: 'classify',
          condition_key: 'intent',
          condition_type: 'value',
          routes: { billing: 'agent', __default__: 'agent' },
        },
        JSON.parse(agent().edges).conditional_edges[0],
      ],
    });
    render(<AgentSteps graph={graph} onChange={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    expect(
      screen.getByTestId('agent-steps-llm-classify-tools-blocked')
    ).toHaveTextContent('A step that routes by a value can’t call tools.');
  });
});

describe('the editor', () => {
  test('the loop box shows the agent’s Max rounds and follows it, and the text docks on the right', () => {
    render(<AgentEditor graph={agent()} onSave={jest.fn()} />);
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-agent'));
    const loop = screen.getByTestId('agent-editor-steps-llm-agent-loop');
    expect(loop).toHaveTextContent('up to 40 rounds');
    expect(loop).toHaveTextContent('round n of 40');

    fireEvent.change(screen.getByTestId('agent-editor-max-rounds'), {
      target: { value: '12' },
    });
    expect(loop).toHaveTextContent('up to 12 rounds');
    expect(loop).toHaveTextContent('round n of 12');

    const dock = screen.getByTestId('agent-editor-dock');
    expect(dock).toBeEmptyDOMElement();
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-view-text')
    );
    expect(
      within(dock).getByTestId('agent-editor-steps-llm-agent-rules-text')
    ).toHaveTextContent('Working rules · text');
    expect(
      within(dock).getByText(/This is round n of 12\./)
    ).toBeInTheDocument();
  });

  test('a switch makes the draft dirty and Save sends the changed rules', () => {
    const onSave = jest.fn();
    render(<AgentEditor graph={agent()} onSave={onSave} />);
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-agent'));
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-rule-helpers')
    );
    // Helpers is off: the rule can't go on.
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-agent-rule-fail')
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const saved = onSave.mock.calls[0][0] as AgentGraph;
    expect(promptOf(saved)).toBe(RULES.replace(` ${sentence('fail')}`, ''));
  });
});

describe('Response and Creativity', () => {
  const output = (graph?: AgentGraph) => configOf(graph, 'classify').output;
  const id = 'agent-steps-llm-classify-output';

  function openClassify(latest: { graph?: AgentGraph }, initial = agent()) {
    render(<Harness initial={initial} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
  }

  /** The agent, with the answering step reading `template`; classify writes `classify`. */
  const reading = (template: string, classify?: Record<string, unknown>) => {
    const base = agent();
    return {
      ...base,
      nodes: base.nodes.map(n =>
        n.nodeId === 'agent'
          ? {
              ...n,
              config: JSON.stringify({
                ...JSON.parse(n.config),
                input_template: template,
              }),
            }
          : n.nodeId === 'classify' && classify
            ? { ...n, config: JSON.stringify(classify) }
            : n
      ),
    };
  };
  const rename = (testId: string, value: string) => {
    const input = screen.getByTestId(testId);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  };

  test('a step without fields renames what it saves, and the steps that read it follow', () => {
    const latest: { graph?: AgentGraph } = {};
    openClassify(latest, reading('Intent: {intent}'));
    const savedAs = screen.getByTestId('agent-steps-llm-classify-saved-as');
    expect(savedAs).toHaveValue('Intent');
    rename('agent-steps-llm-classify-saved-as', 'User goal');
    expect(configOf(latest.graph, 'classify').output_key).toBe('user_goal');
    expect(configOf(latest.graph, 'agent').input_template).toBe(
      'Intent: {user_goal}'
    );
    expect(screen.getByTestId('agent-steps-llm-classify-saved-as')).toHaveValue(
      'User goal'
    );
  });

  test('Escape or a blank name keeps the name it had', () => {
    const latest: { graph?: AgentGraph } = {};
    openClassify(latest, reading('{intent}'));
    const input = screen.getByTestId('agent-steps-llm-classify-saved-as');
    fireEvent.change(input, { target: { value: 'Something else' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('Intent');
    rename('agent-steps-llm-classify-saved-as', '   ');
    expect(latest.graph).toBeUndefined();
  });

  test('the step that writes the reply has no name to change', () => {
    render(<Harness initial={agent()} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    expect(
      screen.queryByTestId('agent-steps-llm-agent-saved-as')
    ).not.toBeInTheDocument();
  });

  test('renaming a field renames the steps that read it once the name is left', () => {
    const latest: { graph?: AgentGraph } = {};
    openClassify(
      latest,
      reading('Use {answer} and {answer.text}', {
        output: [{ key: 'answer', label: 'Answer', type: 'text' }],
      })
    );
    expect(
      screen.queryByTestId('agent-steps-llm-classify-saved-as')
    ).not.toBeInTheDocument();
    const input = screen.getByTestId(`${id}-field-answer-label`);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'Reply' } });
    // While it is typed the readers keep reading the old name.
    expect(configOf(latest.graph, 'classify').output[0].key).toBe('answer');
    fireEvent.blur(input);
    expect(configOf(latest.graph, 'classify').output).toEqual([
      { key: 'reply', label: 'Reply', type: 'text' },
    ]);
    expect(configOf(latest.graph, 'agent').input_template).toBe(
      'Use {reply} and {reply.text}'
    );
  });

  test('a step with no contract shows an empty "Response" with "+ Add a field"', () => {
    openClassify({});
    const editor = screen.getByTestId(id);
    const note =
      'Checked on every run. If a reply doesn’t fit, the step tries once more.';
    expect(within(editor).queryByText(note)).not.toBeInTheDocument();
    expect(screen.getByTestId(`${id}-info-icon`)).toHaveAttribute(
      'aria-label',
      note
    );
    expect(within(editor).queryAllByLabelText('Name')).toHaveLength(0);
    expect(screen.getByTestId(`${id}-field-add`)).toHaveTextContent(
      '+ Add a field'
    );
  });

  test('the "Answer + claims" contract built in the rows saves as the step\'s output', () => {
    const latest: { graph?: AgentGraph } = {};
    openClassify(latest);
    const type = (key: string, value: string) =>
      fireEvent.change(screen.getByTestId(`${key}-type`), {
        target: { value },
      });
    const name = (key: string, value: string) => {
      const input = screen.getByTestId(`${key}-label`);
      fireEvent.focus(input);
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
    };

    fireEvent.click(screen.getByTestId(`${id}-field-add`));
    name(`${id}-field-field`, 'Answer');
    fireEvent.change(screen.getByTestId(`${id}-field-answer-description`), {
      target: { value: 'the vendor’s full answer' },
    });
    fireEvent.click(screen.getByTestId(`${id}-field-add`));
    name(`${id}-field-field`, 'Claims');
    type(`${id}-field-claims`, 'list');

    const claims = `${id}-field-claims`;
    fireEvent.click(screen.getByTestId(`${claims}-add`));
    name(`${claims}-field`, 'Claim');
    fireEvent.click(screen.getByTestId(`${claims}-add`));
    name(`${claims}-field`, 'Confidence');
    type(`${claims}-confidence`, 'number');
    fireEvent.click(screen.getByTestId(`${claims}-add`));
    name(`${claims}-field`, 'Source');
    type(`${claims}-source`, 'choice');
    fireEvent.change(screen.getByTestId(`${claims}-source-choices`), {
      target: { value: 'Training, Web, Unknown' },
    });

    expect(output(latest.graph)).toEqual([
      {
        key: 'answer',
        label: 'Answer',
        type: 'text',
        description: 'the vendor’s full answer',
      },
      {
        key: 'claims',
        label: 'Claims',
        type: 'list',
        fields: [
          { key: 'claim', label: 'Claim', type: 'text' },
          { key: 'confidence', label: 'Confidence', type: 'number' },
          {
            key: 'source',
            label: 'Source',
            type: 'choice',
            choices: ['Training', 'Web', 'Unknown'],
          },
        ],
      },
    ]);
    expect(
      screen.getByTestId('agent-steps-summary-classify')
    ).toHaveTextContent('Formatted Response');

    fireEvent.click(screen.getByTestId(`${id}-field-answer-remove`));
    fireEvent.click(screen.getByTestId(`${id}-field-claims-remove`));
    // No fields, no contract.
    expect(output(latest.graph)).toBeUndefined();
  });

  test('"Edit as JSON" edits both ways; invalid JSON shows an error and keeps the last valid rows', () => {
    const latest: { graph?: AgentGraph } = {};
    const initial = agent();
    initial.nodes[0] = {
      ...initial.nodes[0],
      config: JSON.stringify({
        output_key: 'intent',
        output: [
          {
            key: 'intent',
            label: 'Intent',
            type: 'choice',
            choices: ['billing', 'other'],
          },
        ],
      }),
    };
    openClassify(latest, initial);
    fireEvent.click(screen.getByTestId(`${id}-json-toggle`));
    const json = screen.getByTestId(`${id}-json`) as HTMLTextAreaElement;
    expect(JSON.parse(json.value)).toEqual({
      type: 'object',
      properties: {
        intent: { title: 'Intent', type: 'string', enum: ['billing', 'other'] },
      },
      required: ['intent'],
      additionalProperties: false,
    });

    fireEvent.change(json, { target: { value: '{"type": "object", "prop' } });
    expect(screen.getByTestId(`${id}-json-error`)).toHaveTextContent(
      'Not applied:'
    );
    expect(latest.graph).toBeUndefined();
    expect(screen.getByTestId(`${id}-field-intent-label`)).toHaveValue(
      'Intent'
    );

    fireEvent.change(json, {
      target: {
        value: JSON.stringify({
          type: 'object',
          properties: {
            intent: {
              title: 'Intent',
              type: 'string',
              enum: ['billing', 'other'],
            },
            reason: { title: 'Reason', type: 'string', description: 'why' },
          },
        }),
      },
    });
    expect(screen.queryByTestId(`${id}-json-error`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`${id}-field-reason-description`)).toHaveValue(
      'why'
    );
    expect(output(latest.graph)).toEqual([
      {
        key: 'intent',
        label: 'Intent',
        type: 'choice',
        choices: ['billing', 'other'],
      },
      { key: 'reason', label: 'Reason', type: 'text', description: 'why' },
    ]);

    // A row edit shows in the JSON.
    fireEvent.change(screen.getByTestId(`${id}-field-reason-description`), {
      target: { value: 'why it was picked' },
    });
    expect(
      JSON.parse(
        (screen.getByTestId(`${id}-json`) as HTMLTextAreaElement).value
      ).properties.reason.description
    ).toBe('why it was picked');
  });

  test('each Creativity preset saves its number; a stored 0.4 shows "Custom (0.4)"', () => {
    const latest: { graph?: AgentGraph } = {};
    const initial = agent();
    initial.nodes[0] = {
      ...initial.nodes[0],
      config: '{"output_key":"intent","temperature":0.4}',
    };
    openClassify(latest, initial);
    const select = screen.getByTestId(
      'agent-steps-llm-classify-creativity'
    ) as HTMLSelectElement;
    expect(select.selectedOptions[0]).toHaveTextContent('Custom (0.4)');
    expect(
      screen.getByTestId('agent-steps-summary-classify')
    ).toHaveTextContent('creativity 0.4');

    (
      [
        ['none', 0],
        ['low', 0.2],
        ['medium', 0.7],
        ['high', 1],
      ] as const
    ).forEach(([preset, value]) => {
      fireEvent.change(select, { target: { value: preset } });
      expect(configOf(latest.graph, 'classify').temperature).toBe(value);
    });
    expect(
      screen.getByTestId('agent-steps-summary-classify')
    ).toHaveTextContent('high creativity');
    expect(Array.from(select.options).map(o => o.textContent)).not.toContain(
      'Custom (0.4)'
    );

    fireEvent.change(select, { target: { value: 'default' } });
    expect(configOf(latest.graph, 'classify')).toEqual({
      output_key: 'intent',
    });
  });
});

describe('variables in the Steps view', () => {
  const readableKeys = {
    classify: [
      { key: 'original_query', label: 'Question', sourceType: 'BUILTIN' },
    ],
    agent: [
      { key: 'original_query', label: 'Question', sourceType: 'BUILTIN' },
      {
        key: 'intent',
        label: 'Intent',
        sourceStepId: 'classify',
        sourceType: 'GENERATION',
      },
    ],
  };

  test('"Prompt" shows the template as tags from the agent check and saves the placeholders', () => {
    const latest: { graph?: AgentGraph } = {};
    const initial = agent();
    initial.nodes[1] = {
      ...initial.nodes[1],
      config: JSON.stringify({
        output_key: 'generated_response',
        input_template: 'Answer {original_query} for {intent}.',
      }),
    };
    function WithKeys() {
      const [graph, setGraph] = useState(initial);
      return (
        <AgentSteps
          graph={graph}
          readableKeys={readableKeys}
          onChange={next => {
            latest.graph = next;
            setGraph(next);
          }}
        />
      );
    }
    render(<WithKeys />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    const editor = screen.getByTestId('agent-steps-llm-agent-reads-editor');
    expect(
      Array.from(editor.querySelectorAll<HTMLElement>('[data-key]')).map(
        t => t.textContent
      )
    ).toEqual(['Question', 'Intent']);
    expect(editor).not.toHaveTextContent('{');
    // The step settings form doesn't show the template a second time.
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-model-edit'));
    expect(
      screen.queryByTestId('agent-steps-settings-input-template')
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByTestId('agent-steps-llm-agent-reads-use-original_query')
    );
    expect(configOf(latest.graph, 'agent').input_template).toBe(
      'Answer {original_query} for {intent}.{original_query}'
    );
  });

  test('step summaries show tags, not braces', () => {
    const graph = agent();
    graph.nodes.push({
      nodeId: 'check',
      nodeType: 'HUMAN_INPUT',
      name: 'Check',
      config: JSON.stringify({ prompt: 'Send {intent}?' }),
    });
    graph.entryPoint = 'check';
    graph.edges = JSON.stringify({
      ...JSON.parse(graph.edges),
      edges: [
        ...JSON.parse(graph.edges).edges,
        { from: 'check', to: 'classify' },
      ],
    });
    render(
      <AgentSteps
        graph={graph}
        readableKeys={readableKeys}
        onChange={jest.fn()}
      />
    );
    const summary = screen.getByTestId('agent-steps-summary-check');
    expect(summary).toHaveTextContent('Asks: Send Intent?');
    expect(summary).not.toHaveTextContent('{');
  });
});

describe('a step’s instructions, history and what it sends', () => {
  const withClassify = (config: Record<string, unknown>): AgentGraph => {
    const graph = agent();
    return {
      ...graph,
      nodes: graph.nodes.map(n =>
        n.nodeId === 'classify'
          ? {
              ...n,
              config: JSON.stringify({ output_key: 'intent', ...config }),
            }
          : n
      ),
    };
  };
  const configOf = (graph: AgentGraph | undefined, id: string) =>
    JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);

  test('a saved instruction opens its edit page in a new tab and refreshes from the host', async () => {
    const onRefresh = jest.fn();
    render(
      <AgentEditor
        graph={withClassify({ instruction_id: 'inst-a' })}
        onSave={jest.fn()}
        instructions={[
          {
            instructionId: 'inst-a',
            name: 'Balanced Take',
            latestVersion: 2,
            text: 'Weigh every side.',
          },
        ]}
        instructionEditHref={id => `/instructions/${id}/edit`}
        onRefreshInstructions={onRefresh}
      />
    );
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-classify'));
    fireEvent.click(
      screen.getByTestId('agent-editor-steps-llm-classify-model-edit')
    );
    const edit = screen.getByTestId(
      'agent-editor-steps-settings-instruction-edit'
    );
    expect(edit).toHaveAttribute('href', '/instructions/inst-a/edit');
    expect(edit).toHaveAttribute('target', '_blank');
    await act(async () => {
      fireEvent.click(
        screen.getByTestId('agent-editor-steps-settings-instruction-refresh')
      );
    });
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  test('an inline instruction is picked, written and named in the one instruction dropdown', () => {
    const latest: { graph?: AgentGraph } = {};
    render(
      <Harness
        initial={withClassify({ system_prompt: 'Sort it.' })}
        latest={latest}
      />
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    expect(
      screen.getByTestId('agent-steps-llm-classify-model-summary')
    ).toHaveTextContent(/^Inline instruction · /);
    fireEvent.click(screen.getByTestId('agent-steps-llm-classify-model-edit'));
    const dropdown = screen.getByTestId('agent-steps-settings-instruction');
    expect(dropdown).toHaveValue('__inline__');
    expect(within(dropdown).getAllByRole('option')[1]).toHaveTextContent(
      '＋ Create new inline instruction'
    );
    const text = screen.getByTestId('agent-steps-settings-inline-instruction');
    expect(text).toHaveValue('Sort it.');
    fireEvent.change(text, { target: { value: 'Sort it carefully.' } });
    expect(configOf(latest.graph, 'classify').system_prompt).toBe(
      'Sort it carefully.'
    );
    expect(screen.queryByText('Instructions for this step')).toBeNull();
  });

  test('the answering step offers no inline instruction', () => {
    render(<Harness initial={withClassify({})} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-model-edit'));
    expect(
      screen.queryByText('＋ Create new inline instruction')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-steps-settings-inline-instruction')
    ).not.toBeInTheDocument();
  });

  test('a step’s sections read System Prompt, Prompt and Response', () => {
    render(<Harness initial={withClassify({})} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-classify-model-edit'));
    expect(
      screen.getByTestId('agent-steps-settings-instruction-hint')
    ).toHaveTextContent('System Prompt');
    expect(
      screen.getByTestId('agent-steps-llm-classify-reads-toggle')
    ).toHaveTextContent(/^Prompt/);
    expect(
      screen.getByTestId('agent-steps-llm-classify-output-toggle')
    ).toHaveTextContent(/^Response/);
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-preview-toggle')
    );
    const preview = screen.getByTestId('agent-steps-llm-classify-preview');
    expect(preview).toHaveTextContent('System Prompt');
    expect(preview).not.toHaveTextContent('System message');
    expect(preview).toHaveTextContent('Sample prompt');
    expect(preview).not.toHaveTextContent(/question/i);
  });

  test('the earlier chat switch turns history off and back on', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={withClassify({})} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    const history = screen.getByTestId('agent-steps-llm-classify-history');
    expect(history).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(history);
    expect(
      configOf(latest.graph, 'classify').include_conversation_history
    ).toBe(false);
    fireEvent.click(screen.getByTestId('agent-steps-llm-classify-history'));
    expect(
      'include_conversation_history' in configOf(latest.graph, 'classify')
    ).toBe(false);
  });

  test('“See what’s sent” shows the system message and the message for a sample question', () => {
    render(
      <Harness
        initial={withClassify({
          system_prompt: 'Sort it.',
          input_template: 'Sort: {original_query}',
        })}
        latest={{}}
      />
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-preview-toggle')
    );
    expect(
      screen.getByTestId('agent-steps-llm-classify-preview-system')
    ).toHaveTextContent('Sort it.');
    const message = screen.getByTestId(
      'agent-steps-llm-classify-preview-message'
    );
    expect(message).toHaveTextContent('<conversation_context>');
    expect(message).toHaveTextContent(
      'Sort: What is the boiling point of water at sea level?'
    );
    fireEvent.change(
      screen.getByTestId('agent-steps-llm-classify-preview-sample'),
      { target: { value: 'Is it raining?' } }
    );
    expect(message).toHaveTextContent('Sort: Is it raining?');
  });

  test('without instructions, the preview shows the runtime’s own system message', () => {
    render(<Harness initial={withClassify({})} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-classify'));
    fireEvent.click(
      screen.getByTestId('agent-steps-llm-classify-preview-toggle')
    );
    expect(
      screen.getByTestId('agent-steps-llm-classify-preview-system')
    ).toHaveTextContent('You are a helpful assistant.');
  });
});
