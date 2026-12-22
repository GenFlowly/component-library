import React, { useState } from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import HelperCards, { DEFAULT_HELPER_LABELS } from './HelperCards';
import LlmStepSettings from './LlmStepSettings';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { HelperLibrary, helperIdsOf, LibraryHelper } from './helperLibrary';

const general: LibraryHelper = {
  id: 'HLP_GENERAL',
  name: 'general',
  description:
    'Research and multi-step work over the knowledge base and the web.',
  tools: [
    'search_knowledge_base',
    'web_search',
    'write_todos',
    'fs_write',
    'fs_read',
    'fs_list',
  ],
  maxRounds: 24,
  builtIn: true,
  usedBy: [],
};
const checker: LibraryHelper = {
  id: 'HLP1',
  name: 'Fact checker',
  description: 'Verifies each factual claim in a draft with web search.',
  vendor: 'openai',
  model: 'gpt-5.4-nano',
  tools: ['web_search', 'search_knowledge_base'],
  maxRounds: 8,
  maxTurnTokens: 30000,
  builtIn: false,
  usedBy: [
    { agentId: 'G1', name: 'Agent-1-forked' },
    { agentId: 'G2', name: 'Reviewed support agent' },
  ],
};
const summarizer: LibraryHelper = {
  id: 'HLP2',
  name: 'Summarizer',
  description: 'Turns long sources into a short brief.',
  tools: [],
  builtIn: false,
  usedBy: [{ agentId: 'G3', name: 'Briefs' }],
};

const graph = (
  helperIds?: string[],
  tools = ['web_search', 'spawn_agent']
): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent',
  entryPoint: 'agent',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [{ from: 'tools', to: 'agent' }],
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
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        output_key: 'generated_response',
        tools,
        ...(helperIds ? { helperIds } : {}),
      }),
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: '{"tools":[]}',
    },
  ],
});

function library(overrides: Partial<HelperLibrary> = {}): HelperLibrary {
  return {
    helpers: [general, checker, summarizer],
    vendors: [
      { id: 'openai', label: 'OpenAI', hasKey: true },
      { id: 'xai', label: 'xAI', hasKey: true },
      { id: 'anthropic', label: 'Anthropic', hasKey: false },
    ],
    onSave: jest.fn(),
    onDelete: jest.fn(),
    ...overrides,
  };
}

/** HelperCards over a graph it keeps in state, reporting every change. */
function Harness({
  start,
  lib,
  onGraph,
}: {
  start: AgentGraph;
  lib: HelperLibrary;
  onGraph?: (g: AgentGraph) => void;
}) {
  const [g, setG] = useState(start);
  return (
    <HelperCards
      graph={g}
      id="agent"
      onChange={next => {
        setG(next);
        onGraph?.(next);
      }}
      library={lib}
      instructions={[{ instructionId: 'INS1', name: 'Claim fact-checker' }]}
      labels={DEFAULT_HELPER_LABELS}
    />
  );
}

describe('HelperCards', () => {
  it('shows one card per helper on the step with its badge, tools, model and rounds', () => {
    render(<Harness start={graph(['HLP_GENERAL', 'HLP1'])} lib={library()} />);
    const builtIn = screen.getByTestId('helpers-card-HLP_GENERAL');
    expect(within(builtIn).getByText('Built in')).toBeInTheDocument();
    expect(
      within(builtIn).getByText('Same model as the agent · up to 24 rounds')
    ).toBeInTheDocument();
    const yours = screen.getByTestId('helpers-card-HLP1');
    expect(
      within(yours).getByText('Yours · used by 2 agents')
    ).toBeInTheDocument();
    expect(within(yours).getByText('Web search')).toBeInTheDocument();
    expect(within(yours).getByText('Knowledge search')).toBeInTheDocument();
    expect(
      within(yours).getByText('OpenAI · gpt-5.4-nano · up to 8 rounds')
    ).toBeInTheDocument();
    expect(screen.queryByTestId('helpers-card-HLP2')).not.toBeInTheDocument();
  });

  it('a helper capped at one round reads “up to 1 round”', () => {
    render(
      <Harness
        start={graph(['HLP1'])}
        lib={library({ helpers: [{ ...checker, maxRounds: 1 }] })}
      />
    );
    expect(
      within(screen.getByTestId('helpers-card-HLP1')).getByText(
        'OpenAI · gpt-5.4-nano · up to 1 round'
      )
    ).toBeInTheDocument();
  });

  it('checking a helper in the picker adds its id to helperIds; unchecking removes it (on Done)', () => {
    const seen: AgentGraph[] = [];
    render(
      <Harness
        start={graph(['HLP_GENERAL'])}
        lib={library()}
        onGraph={g => seen.push(g)}
      />
    );
    fireEvent.click(screen.getByTestId('helpers-add'));
    const picker = screen.getByTestId('helpers-picker');
    expect(
      within(picker).getByText('1 of 3 on this agent')
    ).toBeInTheDocument();
    expect(within(picker).getByText('used by 1 agent')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('helpers-picker-check-HLP2'));
    // Nothing moves while picking.
    expect(seen).toHaveLength(0);
    expect(screen.queryByTestId('helpers-card-HLP2')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('helpers-picker-done'));
    expect(helperIdsOf(seen[seen.length - 1], 'agent')).toEqual([
      'HLP_GENERAL',
      'HLP2',
    ]);
    expect(screen.getByTestId('helpers-card-HLP2')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('helpers-add'));
    fireEvent.click(screen.getByTestId('helpers-picker-check-HLP_GENERAL'));
    fireEvent.change(screen.getByTestId('helpers-picker-search'), {
      target: { value: 'brief' },
    });
    expect(
      within(screen.getByTestId('helpers-picker')).queryByText('Fact checker')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('helpers-picker-done'));
    expect(helperIdsOf(seen[seen.length - 1], 'agent')).toEqual(['HLP2']);
    expect(screen.queryByTestId('helpers-picker')).not.toBeInTheDocument();
  });

  it('Escape closes the picker without changing the step', () => {
    const seen: AgentGraph[] = [];
    render(
      <Harness
        start={graph(['HLP_GENERAL'])}
        lib={library()}
        onGraph={g => seen.push(g)}
      />
    );
    fireEvent.click(screen.getByTestId('helpers-add'));
    fireEvent.click(screen.getByTestId('helpers-picker-check-HLP1'));
    fireEvent.keyDown(screen.getByTestId('helpers-picker'), { key: 'Escape' });
    expect(screen.queryByTestId('helpers-picker')).not.toBeInTheDocument();
    expect(seen).toHaveLength(0);
  });

  it('built-in helpers have View but no Edit, and their form has no Delete or Save', () => {
    render(<Harness start={graph(['HLP_GENERAL'])} lib={library()} />);
    expect(
      screen.queryByTestId('helpers-edit-HLP_GENERAL')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('helpers-view-HLP_GENERAL'));
    expect(screen.queryByTestId('helpers-form-delete')).not.toBeInTheDocument();
    expect(screen.queryByTestId('helpers-form-save')).not.toBeInTheDocument();
    expect(screen.getByTestId('helpers-form-name')).toBeDisabled();
    expect(screen.getByTestId('helpers-form-remove')).toBeInTheDocument();
  });

  it('Save calls the library with the draft and the card shows the saved helper', async () => {
    const lib = library();
    const updated = {
      ...checker,
      description: 'Checks every claim against two sources.',
    };
    (lib.onSave as jest.Mock).mockResolvedValue(updated);
    const { rerender } = render(<Harness start={graph(['HLP1'])} lib={lib} />);
    fireEvent.click(screen.getByTestId('helpers-edit-HLP1'));
    expect(screen.getByTestId('helpers-form-saved-note')).toHaveTextContent(
      'Changes apply to both agents that use it: Agent-1-forked and Reviewed support agent.'
    );
    fireEvent.change(screen.getByTestId('helpers-form-description'), {
      target: { value: updated.description },
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId('helpers-form-save'));
    });
    expect(lib.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Fact checker',
        description: updated.description,
        maxTurnTokens: 30000,
      }),
      'HLP1'
    );
    rerender(
      <Harness
        start={graph(['HLP1'])}
        lib={{ ...lib, helpers: [general, updated, summarizer] }}
      />
    );
    expect(screen.getByTestId('helpers-card-HLP1')).toHaveTextContent(
      updated.description
    );
  });

  it('a new helper is saved without an id and added to the step', async () => {
    const lib = library();
    const created: LibraryHelper = {
      ...summarizer,
      id: 'HLPNEW',
      name: 'Translator',
      usedBy: [],
    };
    (lib.onSave as jest.Mock).mockResolvedValue(created);
    const seen: AgentGraph[] = [];
    render(
      <Harness start={graph(['HLP1'])} lib={lib} onGraph={g => seen.push(g)} />
    );
    fireEvent.click(screen.getByTestId('helpers-new'));
    expect(screen.getByTestId('helpers-form-save')).toBeDisabled();
    fireEvent.change(screen.getByTestId('helpers-form-name'), {
      target: { value: 'Translator' },
    });
    fireEvent.change(screen.getByTestId('helpers-form-description'), {
      target: { value: 'Translates text.' },
    });
    fireEvent.click(screen.getByTestId('helpers-form-tool-web'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('helpers-form-save'));
    });
    expect(lib.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Translator',
        description: 'Translates text.',
        tools: ['web_search'],
      }),
      undefined
    );
    expect(helperIdsOf(seen[seen.length - 1], 'agent')).toEqual([
      'HLP1',
      'HLPNEW',
    ]);
  });

  it('a save that resolves after another edit keeps that edit', async () => {
    const lib = library();
    let resolve: (h: LibraryHelper) => void = () => {};
    (lib.onSave as jest.Mock).mockReturnValue(
      new Promise<LibraryHelper>(r => (resolve = r))
    );
    const seen: AgentGraph[] = [];
    render(
      <Harness
        start={graph(['HLP_GENERAL', 'HLP1'])}
        lib={lib}
        onGraph={g => seen.push(g)}
      />
    );
    fireEvent.click(screen.getByTestId('helpers-new'));
    fireEvent.change(screen.getByTestId('helpers-form-name'), {
      target: { value: 'Translator' },
    });
    fireEvent.change(screen.getByTestId('helpers-form-description'), {
      target: { value: 'Translates text.' },
    });
    fireEvent.click(screen.getByTestId('helpers-form-save'));
    // While the save is in flight, another helper comes off the step.
    fireEvent.click(screen.getByTestId('helpers-remove-HLP1'));
    await act(async () => {
      resolve({ ...summarizer, id: 'HLPNEW', name: 'Translator', usedBy: [] });
    });

    expect(helperIdsOf(seen[seen.length - 1], 'agent')).toEqual([
      'HLP_GENERAL',
      'HLPNEW',
    ]);
  });

  it('a save that resolves after its card closed still reaches the agent as it is then', async () => {
    const lib = library();
    let resolve: (h: LibraryHelper) => void = () => {};
    (lib.onSave as jest.Mock).mockReturnValue(
      new Promise<LibraryHelper>(r => (resolve = r))
    );
    let latest: AgentGraph = graph(['HLP1']);
    function Closable() {
      const [g, setG] = useState(latest);
      const [open, setOpen] = useState(true);
      latest = g;
      return (
        <>
          <button data-testid="close" onClick={() => setOpen(false)} />
          <button
            data-testid="rename"
            onClick={() => setG(x => ({ ...x, name: 'Renamed' }))}
          />
          {open && (
            <HelperCards
              graph={g}
              id="agent"
              onChange={setG}
              onUpdate={change => setG(x => change(x))}
              library={lib}
              labels={DEFAULT_HELPER_LABELS}
            />
          )}
        </>
      );
    }
    render(<Closable />);
    fireEvent.click(screen.getByTestId('helpers-new'));
    fireEvent.change(screen.getByTestId('helpers-form-name'), {
      target: { value: 'Translator' },
    });
    fireEvent.change(screen.getByTestId('helpers-form-description'), {
      target: { value: 'Translates text.' },
    });
    fireEvent.click(screen.getByTestId('helpers-form-save'));
    fireEvent.click(screen.getByTestId('close'));
    fireEvent.click(screen.getByTestId('rename'));
    await act(async () => {
      resolve({ ...summarizer, id: 'HLPNEW', name: 'Translator', usedBy: [] });
    });

    expect(latest.name).toBe('Renamed');
    expect(helperIdsOf(latest, 'agent')).toEqual(['HLP1', 'HLPNEW']);
  });

  it('the Model list offers keyed vendors and disables vendors without a key', async () => {
    const lib = library({
      getModelsForVendor: jest.fn(async (v: string) =>
        v === 'openai' ? ['gpt-5.4-nano'] : ['grok-4.3']
      ),
    });
    render(<Harness start={graph(['HLP1'])} lib={lib} />);
    fireEvent.click(screen.getByTestId('helpers-edit-HLP1'));
    const select = screen.getByTestId(
      'helpers-form-model'
    ) as HTMLSelectElement;
    await waitFor(() =>
      expect(within(select).getByText('xAI · grok-4.3')).toBeInTheDocument()
    );
    expect(
      screen.getByTestId('helpers-form-model-nokey-anthropic')
    ).toBeDisabled();
    expect(
      screen.getByTestId('helpers-form-model-nokey-anthropic')
    ).toHaveTextContent('Anthropic · no key');
    expect(
      within(select).getByText('OpenAI · gpt-5.4-nano')
    ).not.toBeDisabled();
    expect(select.value).toContain('gpt-5.4-nano');
  });

  it('the tools list never shows Memories or Helpers', () => {
    render(<Harness start={graph(['HLP1'])} lib={library()} />);
    fireEvent.click(screen.getByTestId('helpers-edit-HLP1'));
    const tools = screen.getByTestId('helpers-form-tools');
    expect(within(tools).queryByText('Memories')).not.toBeInTheDocument();
    expect(within(tools).queryByText('Helpers')).not.toBeInTheDocument();
    expect(
      within(tools).queryByText('search_memories')
    ).not.toBeInTheDocument();
    expect(within(tools).queryByText('spawn_agent')).not.toBeInTheDocument();
    expect(within(tools).getAllByRole('switch')).toHaveLength(5);
  });

  it('deleting a helper in use shows the agents and keeps it', async () => {
    const lib = library({
      onDelete: jest.fn().mockResolvedValue({
        deleted: false,
        usedBy: checker.usedBy,
      }),
    });
    const seen: AgentGraph[] = [];
    render(
      <Harness start={graph(['HLP1'])} lib={lib} onGraph={g => seen.push(g)} />
    );
    fireEvent.click(screen.getByTestId('helpers-edit-HLP1'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('helpers-form-delete'));
    });
    expect(screen.getByTestId('helpers-form-error')).toHaveTextContent(
      'Still used by Agent-1-forked and Reviewed support agent.'
    );
    expect(seen).toHaveLength(0);
    expect(screen.getByTestId('helpers-form')).toBeInTheDocument();
  });

  it('Remove takes the helper off this step only', () => {
    const seen: AgentGraph[] = [];
    render(
      <Harness
        start={graph(['HLP_GENERAL', 'HLP1'])}
        lib={library()}
        onGraph={g => seen.push(g)}
      />
    );
    fireEvent.click(screen.getByTestId('helpers-remove-HLP1'));
    expect(helperIdsOf(seen[0], 'agent')).toEqual(['HLP_GENERAL']);
  });
});

describe('LlmStepSettings with a helper library', () => {
  function Settings({
    start,
    lib,
    onGraph,
  }: {
    start: AgentGraph;
    lib: HelperLibrary;
    onGraph: (g: AgentGraph) => void;
  }) {
    const [g, setG] = useState(start);
    return (
      <LlmStepSettings
        graph={g}
        id="agent"
        onChange={next => {
          setG(next);
          onGraph(next);
        }}
        settings={() => null}
        helperLibrary={lib}
      />
    );
  }

  it('shows the cards under the Helpers switch; turning Helpers off drops the step’s helpers', () => {
    const seen: AgentGraph[] = [];
    render(
      <Settings
        start={graph(['HLP1'])}
        lib={library()}
        onGraph={g => seen.push(g)}
      />
    );
    fireEvent.click(screen.getByTestId('llm-step-tab-tools'));
    expect(
      screen.getByTestId('llm-step-helpers-card-HLP1')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('llm-step-tool-helpers'));
    const last = seen[seen.length - 1];
    expect(helperIdsOf(last, 'agent')).toEqual([]);
    expect(JSON.parse(last.nodes[0].config).tools).toEqual(['web_search']);
    expect(screen.queryByTestId('llm-step-helpers')).not.toBeInTheDocument();
  });
});
