import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import GraphEditor from '../GraphEditorWidget/GraphEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { OPENCODE_MODELS } from '../GraphEditorWidget/nodeTypeInfo';
import {
  CodingAgentModels,
  codingAgentNodeTypes,
} from '../GraphEditorWidget/codingModels';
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
  models,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
  models?: CodingAgentModels;
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      readableKeys={readableKeys}
      nodeTypes={codingAgentNodeTypes(models)}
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

      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-model-family'),
        { target: { value: 'gpt-6.2-sol' } }
      );
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.2-sol');
      fireEvent.change(screen.getByTestId('agent-steps-settings-field-model'), {
        target: { value: 'gpt-6.1-sol' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.1-sol');
      fireEvent.change(
        screen.getByTestId('agent-steps-settings-field-model-suffix'),
        { target: { value: 'low' } }
      );
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.1-sol low');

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
      ).toHaveTextContent(
        "It edits files in the folder with patches. It runs no commands, so it can't read or test files first."
      );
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

  describe("each agent's levels and model", () => {
    beforeEach(() => useAgent(MAC_APP));

    const CLAUDE_HINTS = [
      ['Read only', 'It reads the folder and answers. Nothing is changed.'],
      ['Edit files', 'It reads and edits files. It runs no commands.'],
      [
        'Edit files and run commands',
        "It edits files and runs commands, such as tests. Commands can change files only in the folder and connect only to package registries and GitHub. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Claude Code.",
      ],
    ];
    const CODEX_HINTS = [
      [
        'Read only',
        "It reads files in the folder and elsewhere on this Mac, except personal and credential folders, and answers. Nothing is changed: its commands can't change files or connect anywhere. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Codex.",
      ],
      [
        'Edit files',
        "It edits files in the folder with patches. It runs no commands, so it can't read or test files first.",
      ],
      [
        'Edit files and run commands',
        "It edits files and runs commands, such as tests. Commands can change files only in the folder (not its .git folder) and connect only to package registries and GitHub. Commands can also read what other programs on this Mac were started with, which can include a local MCP server's secrets or an API key you set for Codex.",
      ],
    ];
    const OPENCODE_HINTS = [
      ['Read only', 'It reads the folder and answers. Nothing is changed.'],
      [
        'Edit files',
        'It reads and edits files in the folder (not its .git folder). It runs no commands.',
      ],
      [
        'Edit files and run commands',
        "It edits files and runs commands, such as tests. Commands can change files only in the folder (not its .git folder) and connect only to package registries, GitHub and OpenCode's model service; they can read files elsewhere on this Mac, except personal and credential folders.",
      ],
    ];

    const open = (config: Record<string, unknown>) => {
      const latest: { graph?: AgentGraph } = {};
      render(<Harness initial={withCoding(config)} latest={latest} />);
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));
      return latest;
    };
    const field = (key: string) =>
      screen.getByTestId(`agent-steps-settings-field-${key}`);
    const explained = () =>
      screen.queryByTestId('agent-steps-settings-field-max_level-explained');
    const note = () =>
      screen.queryByTestId('agent-steps-settings-field-max_level-note');
    /** Each level the picker offers, picked in turn, with the line under it. */
    const levelsWithHints = () =>
      Array.from(field('max_level').querySelectorAll('option'))
        .filter(option => option.value)
        .map(option => {
          fireEvent.change(field('max_level'), {
            target: { value: option.value },
          });
          return [option.textContent, explained()?.textContent];
        });
    const modelHint = () =>
      screen
        .getByTestId('agent-steps-settings-field-model-info-icon')
        .getAttribute('aria-label');
    /** A picker's choices, as value and wording. */
    const choices = (select: HTMLElement) =>
      Array.from(select.querySelectorAll('option')).map(option => [
        option.value,
        option.textContent,
      ]);
    /** The Model picker's choices (the family's models, or OpenCode's one list). */
    const modelChoices = () => choices(field('model'));
    const familyChoices = () => choices(field('model-family'));
    const explainedModel = () =>
      screen.queryByTestId('agent-steps-settings-field-model-explained');
    const effort = () =>
      screen.queryByTestId('agent-steps-settings-field-model-suffix');

    it('Claude Code: its three levels, worded as before, and its families, each with Latest and its versions', () => {
      const latest = open({ agent: 'claude-code' });
      expect(levelsWithHints()).toEqual(CLAUDE_HINTS);
      expect(note()).not.toBeInTheDocument();
      expect(familyChoices()).toEqual([
        ['', "Claude Code's default"],
        ['opus', 'Opus'],
        ['sonnet', 'Sonnet'],
        ['haiku', 'Haiku'],
        ['fable', 'Fable'],
        ['opusplan', 'Opus to plan, Sonnet to do'],
      ]);
      expect(modelHint()).toBe(
        'The models Claude Code offers, by family. Latest follows the newest model in the family. Leave it on the default to run on what Claude Code is set to.'
      );
      expect(
        screen.queryByTestId('agent-steps-settings-field-model')
      ).not.toBeInTheDocument();
      expect(effort()).not.toBeInTheDocument();

      fireEvent.change(field('model-family'), { target: { value: 'fable' } });
      expect(configOf(latest.graph, 'code').model).toBe('fable');
      expect(modelChoices()).toEqual([
        ['fable', 'Latest'],
        ['claude-fable-5-2', 'Fable 5.2'],
        ['claude-fable-5-1', 'Fable 5.1'],
        ['claude-fable-5', 'Fable 5'],
      ]);
      expect(field('model')).toHaveValue('fable');
      expect(explainedModel()).toHaveTextContent(
        "Claude Code's newest Fable, whichever that is when the step runs."
      );

      fireEvent.change(field('model'), {
        target: { value: 'claude-fable-5-1' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('claude-fable-5-1');
      expect(field('model-family')).toHaveValue('fable');
      expect(explainedModel()).not.toBeInTheDocument();

      fireEvent.change(field('model-family'), { target: { value: 'haiku' } });
      expect(configOf(latest.graph, 'code').model).toBe('haiku');
      expect(modelChoices().map(([value]) => value)).toEqual([
        'haiku',
        'claude-haiku-5-5',
        'claude-haiku-4-5-20251001',
      ]);

      fireEvent.change(field('model-family'), {
        target: { value: 'opusplan' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('opusplan');
      expect(
        screen.queryByTestId('agent-steps-settings-field-model')
      ).not.toBeInTheDocument();
      expect(explainedModel()).toHaveTextContent(
        'Opus while it plans, then Sonnet for the work.'
      );

      fireEvent.change(field('model-family'), { target: { value: '' } });
      expect(configOf(latest.graph, 'code').model).toBeUndefined();
    });

    it('Claude Code: a saved version opens on its family', () => {
      open({ agent: 'claude-code', model: 'claude-haiku-5-5' });
      expect(field('model-family')).toHaveValue('haiku');
      expect(field('model')).toHaveValue('claude-haiku-5-5');
    });

    it("Codex: its three levels in Codex's own words, and its families", () => {
      open({ agent: 'codex' });
      expect(levelsWithHints()).toEqual(CODEX_HINTS);
      expect(note()).not.toBeInTheDocument();
      expect(familyChoices()).toEqual([
        ['', "Codex's default"],
        ['gpt-6.3-astra', 'Astra'],
        ['gpt-6.2-sol', 'Sol'],
        ['gpt-6.1-terra', 'Terra'],
        ['gpt-6-luna', 'Luna'],
      ]);
      expect(modelHint()).toBe(
        'The models Codex offers, by family. Pick one to choose its effort too. Leave it on the default to run on what Codex is set to.'
      );
      expect(modelHint()).not.toContain('haiku');
      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6.3-astra' },
      });
      expect(modelChoices()).toEqual([
        ['gpt-6.3-astra', 'GPT-6.3 Astra'],
        ['gpt-6.2-astra', 'GPT-6.2 Astra'],
        ['gpt-6-astra', 'GPT-6 Astra'],
      ]);
    });

    it('Codex: the effort is offered once a model is chosen, only the ones the model has, saved after it the way Codex reads it, and dropped with the model', () => {
      const latest = open({ agent: 'codex' });
      expect(effort()).not.toBeInTheDocument();

      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6.2-sol' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.2-sol');
      expect(effort()).toHaveValue('');
      expect(choices(effort()!)).toEqual([
        ['', "Codex's default"],
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
        ['xhigh', 'Extra high'],
        ['max', 'Max'],
        ['ultra', 'Ultra'],
      ]);
      expect(
        screen
          .getByTestId('agent-steps-settings-field-model-suffix-info-icon')
          .getAttribute('aria-label')
      ).toBe(
        'How hard Codex thinks on each turn. Each model lists the efforts it has.'
      );

      fireEvent.change(effort()!, { target: { value: 'ultra' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.2-sol ultra');

      fireEvent.change(field('model'), { target: { value: 'gpt-6-sol' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6-sol ultra');

      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6-luna' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6-luna');
      expect(choices(effort()!).map(([value]) => value)).toEqual([
        '',
        'low',
        'medium',
        'high',
        'xhigh',
        'max',
      ]);

      fireEvent.change(effort()!, { target: { value: 'high' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6-luna high');
      expect(
        screen.getByTestId('agent-steps-settings-field-model-suffix-explained')
      ).toHaveTextContent('Greater reasoning depth for complex problems.');

      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6.2-sol' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.2-sol high');

      fireEvent.change(effort()!, { target: { value: '' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.2-sol');

      fireEvent.change(field('model-family'), { target: { value: '' } });
      expect(configOf(latest.graph, 'code').model).toBeUndefined();
      expect(effort()).not.toBeInTheDocument();
    });

    it('a saved model the list no longer offers shows as itself among the families, its effort read off the end, and stays until changed', () => {
      const latest = open({ agent: 'codex', model: 'gpt-5.6-sol low' });
      expect(field('model-family')).toHaveValue('gpt-5.6-sol');
      expect(familyChoices()[1]).toEqual(['gpt-5.6-sol', 'gpt-5.6-sol']);
      expect(
        screen.queryByTestId('agent-steps-settings-field-model')
      ).not.toBeInTheDocument();
      expect(effort()).toHaveValue('low');
      expect(explainedModel()).not.toBeInTheDocument();

      fireEvent.change(effort()!, { target: { value: 'medium' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-5.6-sol medium');

      fireEvent.change(field('agent'), { target: { value: 'claude-code' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-5.6-sol medium');
      expect(field('model-family')).toHaveValue('gpt-5.6-sol medium');
      expect(effort()).not.toBeInTheDocument();

      fireEvent.change(field('model-family'), { target: { value: 'haiku' } });
      expect(configOf(latest.graph, 'code').model).toBe('haiku');
      expect(familyChoices().map(([value]) => value)).not.toContain(
        'gpt-5.6-sol medium'
      );
    });

    it("Claude Code's old 1M-context names still show, and run, as they are", () => {
      open({ agent: 'claude-code', model: 'opus[1m]' });
      expect(field('model-family')).toHaveValue('opus[1m]');
      expect(familyChoices()[1]).toEqual(['opus[1m]', 'opus[1m]']);
    });

    it("OpenCode: its three levels in OpenCode's own words, and its free default model", () => {
      open({ agent: 'opencode' });
      expect(levelsWithHints()).toEqual(OPENCODE_HINTS);
      expect(note()).not.toBeInTheDocument();
      expect(modelChoices()).toEqual([
        ['', "OpenCode's free default"],
        ['opencode/big-pickle', 'Big Pickle'],
        ['opencode/deepseek-v4.1-flash-free', 'DeepSeek V4.1 Flash'],
        ['opencode/flint-v1.1-free', 'Flint 1.1'],
        ['opencode/hy4-flash-free', 'Hy4 Flash'],
        ['opencode/iceman-free', 'Iceman'],
        ['opencode/mimo-v2.6-flash-free', 'MiMo V2.6 Flash'],
        ['opencode/muse-ember-1.1-free', 'Muse Ember 1.1'],
        ['opencode/nemotron-3.5-lightning-free', 'Nemotron 3.5 Lightning'],
        ['opencode/nemotron-3.5-super-vl-free', 'Nemotron 3.5 Super VL'],
        ['opencode/subq-savant-1.4-free', 'SubQ Savant 1.4'],
      ]);
      expect(modelHint()).toBe(
        "OpenCode's own free models, which need no sign-in. Providers you connected in OpenCode aren't used."
      );
      expect(modelHint()).not.toContain('haiku');
      expect(
        screen.queryByTestId('agent-steps-settings-field-model-suffix')
      ).not.toBeInTheDocument();
    });

    it('every agent shows a saved "Edit files and run commands" as it is, in its own words, and switching agents keeps it', () => {
      const latest = open({ agent: 'opencode', max_level: 'edit_and_run' });
      expect(field('max_level')).toHaveValue('edit_and_run');
      expect(explained()).toHaveTextContent(OPENCODE_HINTS[2][1]);
      expect(latest.graph).toBeUndefined();

      fireEvent.change(field('agent'), { target: { value: 'claude-code' } });
      expect(configOf(latest.graph, 'code').max_level).toBe('edit_and_run');
      expect(explained()).toHaveTextContent(CLAUDE_HINTS[2][1]);

      fireEvent.change(field('agent'), { target: { value: 'codex' } });
      expect(field('max_level')).toHaveValue('edit_and_run');
      expect(explained()).toHaveTextContent(CODEX_HINTS[2][1]);
    });
  });

  describe('with the lists the CLIs on the Mac keep', () => {
    beforeEach(() => useAgent(MAC_APP));

    const MODELS: CodingAgentModels = {
      'claude-code': {
        models: [
          { id: 'claude-opus-5-6', name: 'Opus 5.6', family: 'Opus' },
          { id: 'claude-fable-5-3', name: 'Fable 5.3', family: 'Fable' },
          { id: 'claude-fable-5-2', name: 'Fable 5.2', family: 'Fable' },
          { id: 'claude-sonnet-5-6', name: 'Sonnet 5.6', family: 'Sonnet' },
        ],
        latest: [
          { family: 'Opus', alias: 'opus', model: 'claude-opus-5-6' },
          { family: 'Fable', alias: 'fable', model: 'claude-fable-5-3' },
        ],
      },
      codex: {
        models: [
          {
            id: 'gpt-6.4-nova',
            name: 'GPT-6.4 Nova',
            family: 'Nova',
            efforts: ['low', 'medium', 'minimal'],
          },
          {
            id: 'gpt-6.3-astra',
            name: 'GPT-6.3 Astra',
            family: 'Astra',
            efforts: ['low', 'high'],
          },
        ],
      },
      opencode: {
        models: [
          { id: 'opencode/big-pickle', name: 'Big Pickle' },
          { id: 'opencode/new-one-free', name: 'New One' },
        ],
      },
    };
    const open = (config: Record<string, unknown>) => {
      const latest: { graph?: AgentGraph } = {};
      render(
        <Harness initial={withCoding(config)} latest={latest} models={MODELS} />
      );
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));
      return latest;
    };
    const field = (key: string) =>
      screen.getByTestId(`agent-steps-settings-field-${key}`);
    const values = (select: HTMLElement) =>
      Array.from(select.querySelectorAll('option')).map(option => [
        option.value,
        option.textContent,
      ]);

    it("Claude Code: its families in the CLI's order, Latest where the CLI has a name for it, saying which model it means now", () => {
      const latest = open({ agent: 'claude-code' });
      expect(values(field('model-family'))).toEqual([
        ['', "Claude Code's default"],
        ['opus', 'Opus'],
        ['fable', 'Fable'],
        ['claude-sonnet-5-6', 'Sonnet'],
        ['opusplan', 'Opus to plan, Sonnet to do'],
      ]);
      fireEvent.change(field('model-family'), { target: { value: 'fable' } });
      expect(configOf(latest.graph, 'code').model).toBe('fable');
      expect(values(field('model'))).toEqual([
        ['fable', 'Latest'],
        ['claude-fable-5-3', 'Fable 5.3'],
        ['claude-fable-5-2', 'Fable 5.2'],
      ]);
      expect(
        screen.getByTestId('agent-steps-settings-field-model-explained')
      ).toHaveTextContent(
        "Claude Code's newest Fable, whichever that is when the step runs. Now Fable 5.3."
      );
      fireEvent.change(field('model-family'), {
        target: { value: 'claude-sonnet-5-6' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('claude-sonnet-5-6');
    });

    it("Codex: its families and models, each model with the efforts it has, a new one in Codex's word for it", () => {
      const latest = open({ agent: 'codex' });
      expect(values(field('model-family'))).toEqual([
        ['', "Codex's default"],
        ['gpt-6.4-nova', 'Nova'],
        ['gpt-6.3-astra', 'Astra'],
      ]);
      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6.4-nova' },
      });
      expect(values(field('model-suffix'))).toEqual([
        ['', "Codex's default"],
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['minimal', 'Minimal'],
      ]);
      fireEvent.change(field('model-suffix'), { target: { value: 'minimal' } });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.4-nova minimal');
      fireEvent.change(field('model-family'), {
        target: { value: 'gpt-6.3-astra' },
      });
      expect(configOf(latest.graph, 'code').model).toBe('gpt-6.3-astra');
      expect(values(field('model-suffix')).map(([value]) => value)).toEqual([
        '',
        'low',
        'high',
      ]);
    });

    it('OpenCode: one list, the free models it knows in their own words, a new one in its CLI name', () => {
      open({ agent: 'opencode' });
      expect(
        screen.queryByTestId('agent-steps-settings-field-model-family')
      ).not.toBeInTheDocument();
      expect(values(field('model'))).toEqual([
        ['', "OpenCode's free default"],
        ['opencode/big-pickle', 'Big Pickle'],
        ['opencode/new-one-free', 'New One'],
      ]);
    });

    it('an agent the Mac has no list for keeps the built-in one', () => {
      expect(codingAgentNodeTypes({})).toEqual([]);
      expect(codingAgentNodeTypes(null)).toEqual([]);
      const latest: { graph?: AgentGraph } = {};
      render(
        <Harness
          initial={withCoding({ agent: 'codex' })}
          latest={latest}
          models={{ opencode: MODELS.opencode }}
        />
      );
      fireEvent.click(screen.getByTestId('agent-steps-toggle-code'));
      expect(values(field('model-family')).map(([, label]) => label)).toEqual([
        "Codex's default",
        'Astra',
        'Sol',
        'Terra',
        'Luna',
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
      expect(
        screen.getByTestId('graph-editor-config-field-model-family')
      ).toHaveValue('m');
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

    it('gives OpenCode its own levels there too, a saved top level as it is', () => {
      useAgent(MAC_APP);
      render(
        <GraphEditor
          {...props}
          graph={withCoding({
            agent: 'opencode',
            workspace: 'site',
            max_level: 'edit_and_run',
          })}
        />
      );
      fireEvent.click(screen.getByTestId('graph-editor-node-code'));
      const level = screen.getByTestId('graph-editor-config-field-max_level');
      expect(level).toHaveValue('edit_and_run');
      expect(
        Array.from(level.querySelectorAll('option')).map(o => o.value)
      ).toEqual(['', 'read', 'edit', 'edit_and_run']);
      expect(
        screen.getByTestId('graph-editor-config-field-max_level-explained')
      ).toHaveTextContent(
        "connect only to package registries, GitHub and OpenCode's model service"
      );
      expect(
        screen.queryByTestId('graph-editor-config-field-max_level-note')
      ).not.toBeInTheDocument();
      const model = screen.getByTestId('graph-editor-config-field-model');
      expect(model).toHaveValue('');
      expect(
        Array.from(model.querySelectorAll('option')).map(o => o.value)
      ).toEqual(['', ...OPENCODE_MODELS.map(option => option.value)]);
      expect(model.querySelector('option[value=""]')).toHaveTextContent(
        "OpenCode's free default"
      );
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
