import React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { AgentSpecApi, SpecGraph } from './agentSpec';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        onChange={() => undefined}
      />
    );
  },
}));

const graph: AgentGraph = {
  graphId: 'g1',
  name: 'Simple',
  entryPoint: 'n1',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [{ from: 'n1', to: END_NODE_ID }],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'n1',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: '{"output_key":"generated_response"}',
    },
  ],
};

const YAML = [
  'specVersion: 1',
  'name: Simple',
  'category: conversation',
  'maxRounds: 10',
  'steps:',
  '  - id: agent',
  '    type: RESPONSE_GENERATOR',
  '    name: Agent',
  '    config:',
  '      output_key: generated_response',
  'routes:',
  '  - { from: START, to: agent }',
  '  - { from: agent, to: END }',
  'helpers: []',
  'instructions: []',
  '',
].join('\n');

const specGraph = (name: string): SpecGraph => ({
  name: 'Simple',
  category: 'CONVERSATION',
  maxIterations: 10,
  entryPoint: 'n1',
  edges: graph.edges,
  nodes: [{ ...graph.nodes[0], name }],
});

function api(overrides: Partial<AgentSpecApi> = {}): AgentSpecApi {
  return {
    render: jest.fn(async (_g, _c, format) => ({
      spec: format === 'json' ? '{\n  "specVersion": 1\n}\n' : YAML,
      stepIds: { agent: 'n1' },
    })),
    check: jest.fn(async (text: string) => {
      const renamed = /name: (.+)\n {4}config/.exec(text)?.[1];
      if (text.includes('type: NOPE')) {
        return {
          valid: false,
          issues: [
            {
              stepId: 'agent',
              field: 'type',
              message: "Step 'agent' has type 'NOPE'.",
              line: 7,
            },
          ],
        };
      }
      return { valid: true, issues: [], graph: specGraph(renamed ?? 'Agent') };
    }),
    exportFile: jest.fn(),
    importFile: jest.fn(),
    ...overrides,
  };
}

async function openCode(spec: AgentSpecApi) {
  const onSave = jest.fn();
  render(
    <AgentEditor
      graph={graph}
      category="CONVERSATION"
      onSave={onSave}
      specApi={spec}
    />
  );
  fireEvent.click(screen.getByTestId('agent-editor-view-code'));
  await screen.findByTestId('agent-editor-code-text');
  return onSave;
}

function edit(text: string) {
  fireEvent.change(screen.getByTestId('agent-editor-code-text'), {
    target: { value: text },
  });
}

describe('AgentCodeView in the editor', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('shows the agent as its spec, with line numbers and the spec version', async () => {
    const spec = api();
    await openCode(spec);
    expect(spec.render).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Simple' }),
      'CONVERSATION',
      'yaml'
    );
    expect(screen.getByTestId('agent-editor-code-text')).toHaveValue(YAML);
    expect(screen.getByTestId('agent-editor-code-version')).toHaveValue('1');
    expect(
      within(screen.getByTestId('agent-editor-code-status')).getByText('Valid')
    ).toBeInTheDocument();
  });

  it('editing a step name in Code changes it in Steps', async () => {
    const spec = api();
    await openCode(spec);
    edit(YAML.replace('    name: Agent\n', '    name: Answerer\n'));
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(spec.check).toHaveBeenCalledWith(
      expect.stringContaining('name: Answerer'),
      'yaml',
      { agent: 'n1' }
    );
    fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    expect(screen.getByText('Answerer')).toBeInTheDocument();
    expect(screen.getByTestId('agent-editor-save')).not.toBeDisabled();
  });

  it('an edit made just before switching views still becomes the agent', async () => {
    const spec = api();
    await openCode(spec);
    edit(YAML.replace('    name: Agent\n', '    name: Answerer\n'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    });
    expect(spec.check).toHaveBeenCalledWith(
      expect.stringContaining('name: Answerer'),
      'yaml',
      { agent: 'n1' }
    );
    expect(await screen.findByText('Answerer')).toBeInTheDocument();
  });

  it('an edit made just before switching to Graph shows on the canvas', async () => {
    const spec = api();
    await openCode(spec);
    edit(YAML.replace('    name: Agent\n', '    name: Answerer\n'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    });
    await waitFor(() =>
      expect(screen.getByTestId('graph-editor-node-n1')).toHaveTextContent(
        'Answerer'
      )
    );
  });

  it("a category set in the side panel isn't set back by the next edit in Code", async () => {
    const spec = api();
    const onCategoryChange = jest.fn();
    const editor = (category: string) => (
      <AgentEditor
        graph={graph}
        category={category}
        categoryOptions={[
          { value: 'CONVERSATION', label: 'Conversation' },
          { value: 'MEMORY', label: 'Memory' },
        ]}
        onCategoryChange={onCategoryChange}
        onSave={jest.fn()}
        specApi={spec}
      />
    );
    const { rerender } = render(editor('CONVERSATION'));
    fireEvent.click(screen.getByTestId('agent-editor-view-code'));
    await screen.findByTestId('agent-editor-code-text');
    edit(YAML.replace('    name: Agent\n', '    name: Answerer\n'));
    // Set in the side panel while the text holds an edit: the text keeps its own.
    rerender(editor('MEMORY'));
    edit(YAML.replace('    name: Agent\n', '    name: Answerer 2\n'));
    await act(async () => {
      jest.advanceTimersByTime(600);
    });

    expect(spec.check).toHaveBeenCalled();
    expect(onCategoryChange).not.toHaveBeenCalled();
  });

  it('an untouched text shows a category set elsewhere, and a saved agent again', async () => {
    const spec = api();
    const editor = (g: AgentGraph, category: string) => (
      <AgentEditor
        graph={g}
        category={category}
        onSave={jest.fn()}
        specApi={spec}
      />
    );
    const { rerender } = render(editor(graph, 'CONVERSATION'));
    fireEvent.click(screen.getByTestId('agent-editor-view-code'));
    await screen.findByTestId('agent-editor-code-text');

    await act(async () => {
      rerender(editor(graph, 'MEMORY'));
    });
    expect(spec.render).toHaveBeenLastCalledWith(
      expect.anything(),
      'MEMORY',
      'yaml'
    );

    // Saved: a step added in Code now has its stored id.
    const saved = {
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          nodeId: 'NODsaved',
          nodeType: 'MEMORY',
          name: 'Memory',
          config: '{}',
        },
      ],
    };
    await act(async () => {
      rerender(editor(saved, 'MEMORY'));
    });
    expect(spec.render).toHaveBeenLastCalledWith(
      expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({ nodeId: 'NODsaved' }),
        ]),
      }),
      'MEMORY',
      'yaml'
    );
  });

  it('a check that lands after the editor is gone changes nothing', async () => {
    const spec = api();
    const onCategoryChange = jest.fn();
    const { unmount } = render(
      <AgentEditor
        graph={graph}
        category="MEMORY"
        onCategoryChange={onCategoryChange}
        onSave={jest.fn()}
        specApi={spec}
      />
    );
    fireEvent.click(screen.getByTestId('agent-editor-view-code'));
    await screen.findByTestId('agent-editor-code-text');
    edit(YAML.replace('    name: Agent\n', '    name: Answerer\n'));

    await act(async () => {
      unmount();
    });

    expect(spec.check).toHaveBeenCalled();
    expect(onCategoryChange).not.toHaveBeenCalled();
  });

  it('an invalid edit shows the issue on its line and disables Save', async () => {
    const spec = api();
    await openCode(spec);
    edit(YAML.replace('    name: Agent\n', '    name: Renamed\n'));
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('agent-editor-save')).not.toBeDisabled();
    edit(YAML.replace('type: RESPONSE_GENERATOR', 'type: NOPE'));
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    const issues = screen.getByTestId('agent-editor-code-issues');
    expect(within(issues).getByText('Line 7')).toBeInTheDocument();
    expect(within(issues).getByText('agent')).toBeInTheDocument();
    expect(
      screen.getByTestId('agent-editor-code-bad-line-7')
    ).toBeInTheDocument();
    expect(screen.getByTestId('agent-editor-status')).toHaveTextContent(
      '1 issue'
    );
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    // Steps keep the last valid agent.
    fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    expect(screen.getByText('Renamed')).toBeInTheDocument();
  });

  it('putting the text back as it was shown clears the issue', async () => {
    await openCode(api());
    edit(YAML.replace('type: RESPONSE_GENERATOR', 'type: NOPE'));
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('agent-editor-status')).toHaveTextContent(
      '1 issue'
    );
    edit(YAML);
    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.getByTestId('agent-editor-status')).toHaveTextContent(
      'Valid'
    );
    expect(
      screen.queryByTestId('agent-editor-code-issues')
    ).not.toBeInTheDocument();
  });

  it('an invalid import lists its issues in Code; nothing changes', async () => {
    const spec = api({
      importFile: jest.fn().mockResolvedValue({
        issues: [
          {
            stepId: 'report',
            message: "Step 'report' reads 'verdicts', which no step writes.",
            line: 32,
          },
        ],
      }),
    });
    const onSave = jest.fn();
    render(<AgentEditor graph={graph} onSave={onSave} specApi={spec} />);
    const file = new File(['specVersion: 1'], 'claims.yaml', {
      type: 'application/yaml',
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('agent-editor-import-file'), {
        target: { files: [file] },
      });
    });
    expect(spec.importFile).toHaveBeenCalledWith(file);
    await screen.findByTestId('agent-editor-code-issues');
    expect(
      screen.getByText('claims.yaml wasn’t imported. Nothing was written.')
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('agent-editor-code-issues')).getByText(
        'Line 32'
      )
    ).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('a valid import leaves the editor to the app (which opens the new agent)', async () => {
    const spec = api({ importFile: jest.fn().mockResolvedValue(undefined) });
    render(<AgentEditor graph={graph} onSave={jest.fn()} specApi={spec} />);
    const file = new File(['specVersion: 1'], 'ok.yaml');
    await act(async () => {
      fireEvent.change(screen.getByTestId('agent-editor-import-file'), {
        target: { files: [file] },
      });
    });
    expect(spec.importFile).toHaveBeenCalledWith(file);
    expect(
      screen.queryByTestId('agent-editor-code-issues')
    ).not.toBeInTheDocument();
  });

  it('Export in the header and the panel downloads through the export endpoint', async () => {
    const spec = api();
    await openCode(spec);
    fireEvent.click(screen.getByTestId('agent-editor-export'));
    expect(spec.exportFile).toHaveBeenCalledWith('yaml');
    fireEvent.click(screen.getByTestId('agent-editor-code-export-json'));
    expect(spec.exportFile).toHaveBeenCalledWith('json');
  });

  it('the format switch shows the spec as JSON', async () => {
    const spec = api();
    await openCode(spec);
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-editor-code-format-json'));
    });
    await waitFor(() =>
      expect(screen.getByTestId('agent-editor-code-text')).toHaveValue(
        '{\n  "specVersion": 1\n}\n'
      )
    );
    expect(spec.render).toHaveBeenLastCalledWith(
      expect.anything(),
      'CONVERSATION',
      'json'
    );
  });

  it('text inside a block value reads as plain text, not keys', async () => {
    const withPrompt = YAML.replace(
      '      output_key: generated_response\n',
      '      output_key: generated_response\n      harness_prompt: |-\n        Planning: write a plan.\n\n        Knowledge: search first.\n'
    );
    await openCode(
      api({
        render: jest.fn(async () => ({
          spec: withPrompt,
          stepIds: { agent: 'n1' },
        })),
      })
    );
    const pre = screen
      .getByTestId('agent-editor-code')
      .querySelector('pre') as HTMLElement;
    const spans = Array.from(pre.querySelectorAll('span'));
    expect(
      spans.some(
        s => s.textContent === 'harness_prompt' && /nestedKey/.test(s.className)
      )
    ).toBe(true);
    expect(spans.some(s => s.textContent === 'Planning')).toBe(false);
    expect(spans.some(s => s.textContent === 'Knowledge')).toBe(false);
    expect(spans.some(s => s.textContent === 'routes')).toBe(true);
  });

  it('keys, nested keys and list dashes are marked in the coloured copy', async () => {
    await openCode(api());
    const layout = screen.getByTestId('agent-editor-code');
    const pre = layout.querySelector('pre') as HTMLElement;
    const nested = Array.from(pre.querySelectorAll('span')).filter(
      s => s.textContent === 'type'
    );
    expect(nested.length).toBeGreaterThan(0);
    expect(nested[0].className).toMatch(/nestedKey/);
    expect(
      Array.from(pre.querySelectorAll('span')).some(
        s => s.textContent === '- ' && /dash/.test(s.className)
      )
    ).toBe(true);
  });
});
