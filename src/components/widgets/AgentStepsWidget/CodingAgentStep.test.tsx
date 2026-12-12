import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import GraphEditor from '../GraphEditorWidget/GraphEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { ReadableKeys } from './variables';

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

const BROWSER = navigator.userAgent;
const MAC_APP = `${BROWSER} GenflowlyDesktop/0.1.0 runner/r-1`;
const useAgent = (agent: string) =>
  Object.defineProperty(window.navigator, 'userAgent', {
    value: agent,
    configurable: true,
  });

const plain = (): AgentGraph => ({
  graphId: 'g1',
  name: 'Fixer',
  entryPoint: 'plan',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [{ from: 'plan', to: END_NODE_ID }],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'plan',
      nodeType: 'GENERATION',
      name: 'Plan',
      config: JSON.stringify({ output_key: 'plan' }),
    },
  ],
});

const withCoding = (config: Record<string, unknown>): AgentGraph => ({
  ...plain(),
  edges: JSON.stringify({
    edges: [
      { from: 'plan', to: 'code' },
      { from: 'code', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    ...plain().nodes,
    {
      nodeId: 'code',
      nodeType: 'CODING_AGENT',
      name: 'Fix it on the Mac',
      config: JSON.stringify(config),
    },
  ],
});

const readableKeys: ReadableKeys = {
  code: [
    { key: 'original_query', label: 'Question', sourceType: 'BUILTIN' },
    {
      key: 'plan',
      label: 'Plan',
      sourceStepId: 'plan',
      sourceType: 'GENERATION',
    },
  ],
};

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
      readableKeys={readableKeys}
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);

describe('the Coding agent step', () => {
  afterEach(() => useAgent(BROWSER));

  describe('"Add a step"', () => {
    it('offers it inside the Mac app, with its description', () => {
      useAgent(MAC_APP);
      render(<AgentSteps graph={plain()} onChange={jest.fn()} />);
      fireEvent.click(screen.getByTestId('agent-steps-add-plan'));
      const choice = screen.getByTestId('agent-steps-add-plan-CODING_AGENT');
      expect(choice).toBeEnabled();
      expect(choice).toHaveTextContent('Coding agent');
      expect(choice).toHaveTextContent(
        'Runs Claude Code, Codex or OpenCode on your Mac'
      );
    });

    it('does not offer it in a browser', () => {
      render(<AgentSteps graph={plain()} onChange={jest.fn()} />);
      fireEvent.click(screen.getByTestId('agent-steps-add-plan'));
      expect(
        screen.getByTestId('agent-steps-add-plan-GENERATION')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('agent-steps-add-plan-CODING_AGENT')
      ).not.toBeInTheDocument();
    });

    it.each(['FOR_EACH', 'PARALLEL', 'LOOP'])(
      'does not offer it inside %s, even in the Mac app',
      flowType => {
        useAgent(MAC_APP);
        render(<Harness initial={plain()} latest={{}} />);
        fireEvent.click(screen.getByTestId('agent-steps-add-plan'));
        fireEvent.click(screen.getByTestId(`agent-steps-add-plan-${flowType}`));
        const inner = screen
          .getAllByRole('button')
          .filter(b =>
            (b.getAttribute('data-testid') ?? '').match(
              /^agent-steps-add-in-[^-]+(-\d+)+$/
            )
          );
        expect(inner.length).toBeGreaterThan(0);
        for (const button of inner) {
          fireEvent.click(button);
          const id = button.getAttribute('data-testid')!;
          expect(screen.getByTestId(`${id}-GENERATION`)).toBeInTheDocument();
          expect(
            screen.queryByTestId(`${id}-CODING_AGENT`)
          ).not.toBeInTheDocument();
          fireEvent.keyDown(document, { key: 'Escape' });
        }
      }
    );

    it('adds it with its defaults and opens it', () => {
      useAgent(MAC_APP);
      const latest: { graph?: AgentGraph } = {};
      render(<Harness initial={plain()} latest={latest} />);
      fireEvent.click(screen.getByTestId('agent-steps-add-plan'));
      fireEvent.click(screen.getByTestId('agent-steps-add-plan-CODING_AGENT'));
      const added = latest.graph!.nodes.find(
        n => n.nodeType === 'CODING_AGENT'
      )!;
      expect(added.name).toBe('Coding agent');
      expect(JSON.parse(added.config)).toEqual({
        agent: 'claude-code',
        input_template: '{original_query}',
        time_limit_minutes: 30,
        output_key: 'coding_result',
      });
      expect(
        screen.getByTestId(`agent-steps-toggle-${added.nodeId}`)
      ).toHaveAttribute('aria-expanded', 'true');
    });
  });

  describe('its card in the Mac app', () => {
    beforeEach(() => useAgent(MAC_APP));

    it('writes each setting to its key in the step config', () => {
      const latest: { graph?: AgentGraph } = {};
      render(
        <Harness
          initial={withCoding({
            agent: 'claude-code',
            input_template: 'Fix {plan}',
            output_key: 'coding_result',
          })}
          latest={latest}
        />
      );
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));

      fireEvent.change(screen.getByTestId('agent-steps-settings-field-agent'), {
        target: { value: 'codex' },
      });
      expect(configOf(latest.graph, 'code').agent).toBe('codex');

      fireEvent.change(screen.getByTestId('agent-steps-settings-field-model'), {
        target: { value: 'gpt-5.4-codex' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-5.4-codex');

      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-workspace'),
        { target: { value: 'genai-proxy-service' } }
      );
      expect(configOf(latest.graph, 'code').workspace).toBe(
        'genai-proxy-service'
      );

      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-max_level'),
        { target: { value: 'edit' } }
      );
      expect(configOf(latest.graph, 'code').max_level).toBe('edit');
      expect(
        screen.getByTestId('agent-steps-settings-field-max_level-explained')
      ).toHaveTextContent('It reads and edits files. It runs no commands.');
      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-max_level'),
        { target: { value: '' } }
      );
      expect(configOf(latest.graph, 'code')).not.toHaveProperty('max_level');

      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-time_limit_minutes'),
        { target: { value: '45' } }
      );
      expect(configOf(latest.graph, 'code').time_limit_minutes).toBe(45);

      fireEvent.click(
        screen.getByTestId('agent-steps-coding-prompt-code-picker-toggle')
      );
      fireEvent.click(
        screen.getByTestId('agent-steps-coding-prompt-code-pick-original_query')
      );
      expect(configOf(latest.graph, 'code').input_template).toBe(
        'Fix {plan}{original_query}'
      );

      const name = screen.getByTestId('agent-steps-reply-name-code');
      expect(screen.getByText('Saves its answer as')).toBeInTheDocument();
      fireEvent.change(name, { target: { value: 'Fix report' } });
      fireEvent.blur(name);
      fireEvent.keyDown(name, { key: 'Enter' });
      expect(configOf(latest.graph, 'code').output_key).toBe('fix_report');
    });

    it('fills the card from an existing config', () => {
      render(
        <Harness
          initial={withCoding({
            agent: 'opencode',
            model: 'qwen',
            workspace: 'site',
            max_level: 'read',
            time_limit_minutes: 12,
            input_template: 'Do {plan}',
            output_key: 'coding_result',
          })}
          latest={{}}
        />
      );
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));
      expect(
        screen.getByTestId('agent-steps-settings-field-agent')
      ).toHaveValue('opencode');
      expect(
        screen.getByTestId('agent-steps-settings-field-model')
      ).toHaveValue('qwen');
      expect(
        screen.getByTestId('agent-steps-settings-field-workspace')
      ).toHaveValue('site');
      expect(
        screen.getByTestId('agent-steps-settings-field-max_level')
      ).toHaveValue('read');
      expect(
        screen.getByTestId('agent-steps-settings-field-time_limit_minutes')
      ).toHaveValue(12);
      const prompt = screen.getByTestId(
        'agent-steps-coding-prompt-code-editor'
      );
      expect(
        Array.from(prompt.querySelectorAll('[data-key]')).map(
          t => t.textContent
        )
      ).toEqual(['Plan']);
      // Prompt and Response are drawn once, above the fields, not again by the settings form.
      expect(
        screen.queryByTestId('agent-steps-settings-input-template')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('agent-steps-settings-output-key')
      ).not.toBeInTheDocument();
    });

    it('offers the three agents and the three levels, each level explained', () => {
      render(
        <Harness initial={withCoding({ agent: 'claude-code' })} latest={{}} />
      );
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));
      const options = (id: string) =>
        Array.from(screen.getByTestId(id).querySelectorAll('option')).map(
          o => o.textContent
        );
      expect(options('agent-steps-settings-field-agent')).toEqual([
        'Claude Code',
        'Codex',
        'OpenCode',
      ]);
      expect(options('agent-steps-settings-field-max_level')).toEqual([
        "No limit: the chat's or project's choice",
        'Read only',
        'Edit files',
        'Edit files and run commands',
      ]);
    });
  });

  describe('its summary line', () => {
    it.each([
      [
        { agent: 'claude-code', workspace: 'genai-proxy-service' },
        'Claude Code in genai-proxy-service',
      ],
      [
        {
          agent: 'claude-code',
          model: 'haiku',
          workspace: 'genai-proxy-service',
        },
        'Claude Code (haiku) in genai-proxy-service',
      ],
      [{ agent: 'codex' }, 'Codex · no workspace yet'],
    ])('%j reads "%s"', (config, line) => {
      render(<AgentSteps graph={withCoding(config)} onChange={jest.fn()} />);
      expect(screen.getByTestId('agent-steps-summary-code')).toHaveTextContent(
        line
      );
    });
  });

  describe('outside the Mac app', () => {
    it('shows read-only, with the note', () => {
      render(
        <Harness
          initial={withCoding({ agent: 'claude-code', workspace: 'site' })}
          latest={{}}
        />
      );
      expect(screen.getByTestId('agent-steps-summary-code')).toHaveTextContent(
        'Claude Code in site'
      );
      expect(
        screen.getByTestId('agent-steps-desktop-only-code')
      ).toHaveTextContent('Runs only in the Mac app.');
      expect(
        screen.queryByTestId('agent-steps-toggle-code')
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('agent-steps-header-code'));
      expect(
        screen.queryByTestId('agent-steps-settings-field-agent')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('agent-steps-desktop-only-plan')
      ).not.toBeInTheDocument();
    });

    it('has no note in the Mac app', () => {
      useAgent(MAC_APP);
      render(
        <Harness
          initial={withCoding({ agent: 'claude-code', workspace: 'site' })}
          latest={{}}
        />
      );
      expect(
        screen.queryByTestId('agent-steps-desktop-only-code')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('agent-steps-toggle-code')).toBeInTheDocument();
    });
  });

  describe("the editor's palette", () => {
    const renderEditor = () =>
      render(
        <AgentEditor
          graph={plain()}
          breadcrumbs={[{ label: 'Agents' }]}
          category="CONVERSATION"
          onSave={jest.fn()}
        />
      );

    it('lists Coding agent in the Mac app, and adds it at the end when clicked', () => {
      useAgent(MAC_APP);
      renderEditor();
      const item = screen.getByTestId('agent-editor-palette-CODING_AGENT');
      expect(item).toHaveTextContent('Coding agent');
      fireEvent.click(item);
      expect(screen.getByTestId('agent-editor-steps')).toHaveTextContent(
        'Claude Code · no workspace yet'
      );
    });

    it('does not list it in a browser', () => {
      renderEditor();
      expect(
        screen.getByTestId('agent-editor-palette-GENERATION')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('agent-editor-palette-CODING_AGENT')
      ).not.toBeInTheDocument();
    });
  });

  describe("the Graph view's side panel", () => {
    const props = {
      nodeCatalog: [],
      instructions: [],
      conditionOptions: [],
      onSave: jest.fn(),
    };

    it('shows the same settings in the Mac app, and the palette offers the step', () => {
      useAgent(MAC_APP);
      render(
        <GraphEditor
          {...props}
          graph={withCoding({
            agent: 'codex',
            model: 'm',
            workspace: 'site',
            max_level: 'edit',
            time_limit_minutes: 20,
            input_template: 'Do {plan}',
            output_key: 'fix',
          })}
        />
      );
      expect(
        screen.getByTestId('graph-editor-palette-type-CODING_AGENT')
      ).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('graph-editor-node-code'));
      expect(screen.getByTestId('graph-editor-config-field-agent')).toHaveValue(
        'codex'
      );
      expect(screen.getByTestId('graph-editor-config-field-model')).toHaveValue(
        'm'
      );
      expect(
        screen.getByTestId('graph-editor-config-field-workspace')
      ).toHaveValue('site');
      expect(
        screen.getByTestId('graph-editor-config-field-max_level')
      ).toHaveValue('edit');
      expect(
        screen.getByTestId('graph-editor-config-field-time_limit_minutes')
      ).toHaveValue(20);
      expect(
        screen.getByTestId('graph-editor-config-input-template')
      ).toHaveValue('Do {plan}');
      expect(
        screen.getByTestId('graph-editor-config-output-key')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('graph-editor-config-instruction')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('graph-editor-config-model-row')
      ).not.toBeInTheDocument();
    });

    it('shows the note in a browser, and the palette does not offer the step', () => {
      render(
        <GraphEditor
          {...props}
          graph={withCoding({ agent: 'codex', workspace: 'site' })}
        />
      );
      expect(
        screen.queryByTestId('graph-editor-palette-type-CODING_AGENT')
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('graph-editor-node-code'));
      expect(screen.getByTestId('graph-editor-desktop-only')).toHaveTextContent(
        'Runs only in the Mac app.'
      );
      expect(
        screen.queryByTestId('graph-editor-config-field-agent')
      ).not.toBeInTheDocument();
    });
  });
});
