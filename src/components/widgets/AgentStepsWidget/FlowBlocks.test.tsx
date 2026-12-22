import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { parseConfig } from './stepsModel';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        readOnly
      />
    );
  },
}));

/** Extract → Report (answers) → End. */
const twoSteps = (): AgentGraph => ({
  name: 'Claims',
  entryPoint: 'extract',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'extract', to: 'report' },
      { from: 'report', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'extract',
      nodeType: 'GENERATION',
      name: 'Extract',
      config: '{"output_key":"claims"}',
    },
    {
      nodeId: 'report',
      nodeType: 'GENERATION',
      name: 'Report',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

const vendors = [
  { id: 'OPENAI', label: 'OpenAI' },
  { id: 'XAI', label: 'xAI' },
];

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
      vendors={vendors}
      getModelsForVendor={vendor =>
        Promise.resolve(vendor === 'OPENAI' ? ['gpt-5.4-nano'] : ['grok-4.3'])
      }
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const flowOf = (graph: AgentGraph | undefined, type: string) =>
  graph!.nodes.find(n => n.nodeType === type)!;

function addFlowAtStart(type: string) {
  fireEvent.click(screen.getByTestId('agent-steps-add-start'));
  fireEvent.click(screen.getByTestId(`agent-steps-add-start-${type}`));
}

describe('flow blocks in the Steps view', () => {
  test('a For each is a container with its step inside and its join line', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    const inner = parseConfig(flow).steps as string[];
    const block = screen.getByTestId(`agent-steps-flow-${flow.nodeId}`);
    expect(within(block).getByText('For each of')).toBeInTheDocument();
    expect(
      within(block).getByTestId(`agent-steps-step-${inner[0]}`)
    ).toBeInTheDocument();
    expect(
      within(block).getByText('When all 0 finish, their results become')
    ).toBeInTheDocument();
    expect(screen.getByTestId(`agent-steps-saves-${flow.nodeId}`)).toHaveValue(
      'Results'
    );
    // Everything a For each sets is in its own card: no settings below it.
    expect(
      within(block).queryByTestId('agent-steps-settings')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Node settings')).not.toBeInTheDocument();
    // "Add a step" inside offers only LLM Loops and Memory.
    fireEvent.click(screen.getByTestId(`agent-steps-add-in-${flow.nodeId}-0`));
    const menu = screen.getByTestId(`agent-steps-add-in-${flow.nodeId}-0-menu`);
    expect(within(menu).queryByText('Flow')).not.toBeInTheDocument();
    expect(within(menu).queryByText('Human check')).not.toBeInTheDocument();
    expect(within(menu).getByText('LLM Loop')).toBeInTheDocument();
  });

  test('adding a vendor item adds an object to the items list', async () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const id = flowOf(latest.graph, 'FOR_EACH').nodeId;
    fireEvent.click(screen.getByTestId(`agent-steps-add-item-${id}`));
    await act(async () => {
      fireEvent.change(screen.getByTestId(`agent-steps-item-vendor-${id}`), {
        target: { value: 'OPENAI' },
      });
    });
    fireEvent.change(screen.getByTestId(`agent-steps-item-model-${id}`), {
      target: { value: 'gpt-5.4-nano' },
    });
    fireEvent.click(screen.getByTestId(`agent-steps-item-add-${id}`));
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).items).toEqual([
      { vendor: 'OPENAI', model: 'gpt-5.4-nano' },
    ]);
    expect(screen.getByTestId(`agent-steps-item-${id}-0`)).toHaveTextContent(
      'OpenAI · gpt-5.4-nano'
    );
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      '1 item · 1 step inside'
    );
    expect(
      screen.getByText('When it finishes, its result becomes')
    ).toBeInTheDocument();
  });

  test('the arrows move a step into and out of a For each', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    fireEvent.click(screen.getByTestId('agent-steps-up-extract'));
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).steps).toContain(
      'extract'
    );
    expect(
      within(screen.getByTestId(`agent-steps-flow-${flow.nodeId}`)).getByTestId(
        'agent-steps-step-extract'
      )
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-steps-down-extract'));
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).steps).not.toContain(
      'extract'
    );
    expect(JSON.parse(latest.graph!.edges).edges).toContainEqual({
      from: flow.nodeId,
      to: 'extract',
    });
  });

  test('a Loop shows "Repeat until … up to N passes"; without a cap the issue is on its card', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('LOOP');
    const id = flowOf(latest.graph, 'LOOP').nodeId;
    const line = screen.getByTestId(`agent-steps-loop-${id}`);
    expect(line).toHaveTextContent('Repeat until');
    expect(screen.getByTestId(`agent-steps-loop-cap-${id}`)).toHaveValue(3);
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      'Until Verdict is approved · up to 3 passes'
    );
    expect(
      screen.queryByTestId(`agent-steps-issue-${id}`)
    ).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId(`agent-steps-loop-cap-${id}`), {
      target: { value: '' },
    });
    expect(parseConfig(flowOf(latest.graph, 'LOOP')).maxPasses).toBeUndefined();
    expect(screen.getByTestId(`agent-steps-issue-${id}`)).toHaveTextContent(
      'Loop needs a pass cap from 1 to 10.'
    );
  });

  test("a Loop's exit takes several values as a list, and keeps its route type", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('LOOP');
    const id = flowOf(latest.graph, 'LOOP').nodeId;
    const input = screen.getByTestId(`agent-steps-loop-value-${id}`);
    const exit = () =>
      parseConfig(flowOf(latest.graph, 'LOOP')).exit as Record<string, unknown>;

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'approved,' } });
    expect(input).toHaveValue('approved,');
    expect(exit().value).toBe('approved');
    fireEvent.change(input, { target: { value: 'approved, done' } });
    expect(exit()).toMatchObject({
      type: 'value',
      value: ['approved', 'done'],
    });
    fireEvent.blur(input);
    expect(input).toHaveValue('approved, done');
  });

  test('a bool exit has no value to type, and a list_empty exit reads "is empty"', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('LOOP');
    const loop = flowOf(latest.graph, 'LOOP');
    const id = loop.nodeId;
    const withExit = (exit: Record<string, unknown>): AgentGraph => ({
      ...latest.graph!,
      nodes: latest.graph!.nodes.map(n =>
        n.nodeId === id
          ? { ...n, config: JSON.stringify({ ...parseConfig(loop), exit }) }
          : n
      ),
    });
    const { unmount } = render(
      <Harness initial={withExit({ key: 'done', type: 'bool' })} latest={{}} />
    );
    const toggles = screen.getAllByTestId(`agent-steps-toggle-${id}`);
    fireEvent.click(toggles[toggles.length - 1]);
    expect(screen.getAllByTestId(`agent-steps-loop-value-${id}`)).toHaveLength(
      1
    );
    unmount();
    render(
      <Harness
        initial={withExit({ key: 'todo', type: 'list_empty' })}
        latest={{}}
      />
    );
    const reopened = screen.getAllByTestId(`agent-steps-toggle-${id}`);
    fireEvent.click(reopened[reopened.length - 1]);
    const types = screen.getAllByTestId(`agent-steps-loop-type-${id}`);
    expect(types[types.length - 1]).toHaveValue('list_empty');
    expect(screen.getAllByTestId(`agent-steps-loop-value-${id}`)).toHaveLength(
      1
    );
  });

  test("a flow step's chevron opens and closes its whole card", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    const [inner] = parseConfig(flow).steps as string[];
    const toggle = screen.getByTestId(`agent-steps-toggle-${flow.nodeId}`);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId(`agent-steps-step-${inner}`)).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId(`agent-steps-flow-${flow.nodeId}`)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(`agent-steps-step-${inner}`)
    ).not.toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByTestId(`agent-steps-step-${inner}`)).toBeInTheDocument();
  });

  test('closing a flow with a step open inside closes it; reopening shows that step still open', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    const [inner] = parseConfig(flow).steps as string[];
    const flowToggle = () =>
      screen.getByTestId(`agent-steps-toggle-${flow.nodeId}`);
    fireEvent.click(screen.getByTestId(`agent-steps-toggle-${inner}`));
    expect(screen.getByTestId(`agent-steps-toggle-${inner}`)).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    fireEvent.click(flowToggle());
    expect(flowToggle()).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId(`agent-steps-step-${inner}`)
    ).not.toBeInTheDocument();

    fireEvent.click(flowToggle());
    expect(screen.getByTestId(`agent-steps-toggle-${inner}`)).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  test("a read-only agent shows its flow steps' insides", () => {
    const latest: { graph?: AgentGraph } = {};
    const { unmount } = render(
      <Harness initial={twoSteps()} latest={latest} />
    );
    addFlowAtStart('FOR_EACH');
    const graph = latest.graph!;
    const flow = flowOf(graph, 'FOR_EACH');
    const [inner] = parseConfig(flow).steps as string[];
    unmount();
    render(<AgentSteps graph={graph} onChange={jest.fn()} readOnly />);
    expect(screen.getByTestId(`agent-steps-step-${inner}`)).toBeInTheDocument();
  });

  test('the attribution switch adds the responses without vendor and model names, and takes them away', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const id = flowOf(latest.graph, 'FOR_EACH').nodeId;
    const line = () => screen.getByTestId(`agent-steps-blind-${id}`);
    expect(line()).toHaveTextContent(
      /^Remove AI Vendor and Model attribution from responses$/
    );
    expect(
      screen.queryByTestId(`agent-steps-blind-name-${id}`)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`agent-steps-blind-switch-${id}`));
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).blind).toBe(
      'results_blind'
    );
    expect(line()).toHaveTextContent(
      /^Remove AI Vendor and Model attribution from responses$/
    );
    expect(screen.getByTestId(`agent-steps-blind-name-${id}`)).toHaveValue(
      'Results blind'
    );
    expect(
      screen.queryByTestId(`agent-steps-blind-key-${id}`)
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId(`agent-steps-blind-switch-${id}`));
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).blind).toBeUndefined();
  });

  test('renaming the blind results on the card renames the steps that read them', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const id = flowOf(latest.graph, 'FOR_EACH').nodeId;
    fireEvent.click(screen.getByTestId(`agent-steps-blind-switch-${id}`));
    const name = screen.getByTestId(`agent-steps-blind-name-${id}`);
    fireEvent.change(name, { target: { value: 'Unnamed answers' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.blur(name);
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).blind).toBe(
      'unnamed_answers'
    );

    const again = screen.getByTestId(`agent-steps-blind-name-${id}`);
    fireEvent.change(again, { target: { value: '  ' } });
    fireEvent.blur(again);
    expect(again).toHaveValue('Unnamed answers');
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).blind).toBe(
      'unnamed_answers'
    );
  });

  test('a read-only For each shows its blind results only when on, without a switch', () => {
    const latest: { graph?: AgentGraph } = {};
    const { unmount } = render(
      <Harness initial={twoSteps()} latest={latest} />
    );
    addFlowAtStart('FOR_EACH');
    const off = latest.graph!;
    const id = flowOf(off, 'FOR_EACH').nodeId;
    fireEvent.click(screen.getByTestId(`agent-steps-blind-switch-${id}`));
    const on = latest.graph!;
    unmount();

    const { unmount: unmountOff } = render(
      <AgentSteps graph={off} onChange={jest.fn()} readOnly />
    );
    expect(
      screen.queryByTestId(`agent-steps-blind-${id}`)
    ).not.toBeInTheDocument();
    unmountOff();

    render(<AgentSteps graph={on} onChange={jest.fn()} readOnly />);
    expect(screen.getByTestId(`agent-steps-blind-${id}`)).toHaveTextContent(
      /^Remove AI Vendor and Model attribution from responsesResults blind$/
    );
    expect(
      screen.queryByTestId(`agent-steps-blind-switch-${id}`)
    ).not.toBeInTheDocument();
  });

  test('a Parallel shows its branches side by side; a new branch joins', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('PARALLEL');
    const id = flowOf(latest.graph, 'PARALLEL').nodeId;
    expect(
      screen.getByTestId(`agent-steps-branch-${id}-0`)
    ).toBeInTheDocument();
    expect(
      screen.getByTestId(`agent-steps-branch-${id}-1`)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`agent-steps-add-branch-${id}`));
    expect(
      screen.getByTestId(`agent-steps-branch-${id}-2`)
    ).toBeInTheDocument();
    expect(parseConfig(flowOf(latest.graph, 'PARALLEL')).join).toHaveLength(3);
  });
});

describe('the editor and flow blocks', () => {
  test('a Loop without a cap can’t be saved', () => {
    const onSave = jest.fn();
    render(<AgentEditor graph={twoSteps()} onSave={onSave} />);
    fireEvent.click(screen.getByTestId('agent-editor-palette-LOOP'));
    expect(screen.getByTestId('agent-editor-save')).toBeEnabled();
    const cap = screen.getByTestId(/^agent-editor-steps-loop-cap-/);
    fireEvent.change(cap, { target: { value: '' } });
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    expect(screen.getByTestId(/^agent-editor-steps-issue-/)).toHaveTextContent(
      'needs a pass cap'
    );
  });
});

describe('the editor and blind results', () => {
  test('switching the blind results off and on again leaves nothing to save', () => {
    const blind = (): AgentGraph => {
      const graph = twoSteps();
      return {
        ...graph,
        nodes: [
          ...graph.nodes,
          {
            nodeId: 'each',
            nodeType: 'FOR_EACH',
            name: 'Each vendor',
            config: JSON.stringify({
              steps: [],
              items: [],
              saves: 'answers',
              blind: 'answers_blind',
              maxParallel: 5,
            }),
          },
        ],
      };
    };
    const dirty = jest.fn();
    render(
      <AgentEditor graph={blind()} onSave={jest.fn()} onDirtyChange={dirty} />
    );
    fireEvent.click(screen.getByTestId('agent-editor-steps-toggle-each'));
    const toggle = () =>
      screen.getByTestId('agent-editor-steps-blind-switch-each');
    fireEvent.click(toggle());
    expect(dirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(toggle());
    expect(
      screen.getByTestId('agent-editor-steps-blind-name-each')
    ).toHaveValue('Answers blind');
    expect(dirty).toHaveBeenLastCalledWith(false);
  });
});

describe("a For each step's results", () => {
  test('are renamed in place, and the steps that read them follow', () => {
    const latest: { graph?: AgentGraph } = {};
    const initial = twoSteps();
    initial.nodes = initial.nodes.map(n =>
      n.nodeId === 'report'
        ? {
            ...n,
            config: JSON.stringify({
              output_key: 'generated_response',
              input_template: 'Compare {results}',
            }),
          }
        : n
    );
    render(<Harness initial={initial} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    expect(parseConfig(flow).saves).toBe('results');
    const input = screen.getByTestId(`agent-steps-saves-${flow.nodeId}`);
    fireEvent.change(input, { target: { value: 'Vendor answers' } });
    fireEvent.blur(input);
    expect(parseConfig(flowOf(latest.graph, 'FOR_EACH')).saves).toBe(
      'vendor_answers'
    );
    expect(screen.getByTestId(`agent-steps-saves-${flow.nodeId}`)).toHaveValue(
      'Vendor answers'
    );
    expect(
      parseConfig(latest.graph!.nodes.find(n => n.nodeId === 'report'))
        .input_template
    ).toBe('Compare {vendor_answers}');
  });
});

describe('a step inside a For each over vendors', () => {
  test("always runs on each item's vendor and model", () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    const inner = (parseConfig(flow).steps as string[])[0];
    act(() => {
      fireEvent.click(
        screen.getByTestId(`agent-steps-add-item-${flow.nodeId}`)
      );
    });
    fireEvent.change(
      screen.getByTestId(`agent-steps-item-vendor-${flow.nodeId}`),
      {
        target: { value: 'XAI' },
      }
    );
    fireEvent.change(
      screen.getByTestId(`agent-steps-item-model-${flow.nodeId}`),
      {
        target: { value: 'grok-4.3' },
      }
    );
    fireEvent.click(screen.getByTestId(`agent-steps-item-add-${flow.nodeId}`));
    fireEvent.click(screen.getByTestId(`agent-steps-toggle-${inner}`));
    expect(
      screen.queryByTestId(`agent-steps-llm-${inner}-item-model`)
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId(`agent-steps-llm-${inner}-digest`)
    ).toHaveTextContent('Each item’s vendor and model');
    expect(
      screen.getByTestId(`agent-steps-summary-${inner}`)
    ).toHaveTextContent(/^Selected Model/);
    fireEvent.click(
      screen.getByTestId(`agent-steps-llm-${inner}-tab-instruction`)
    );
    expect(
      screen.getByTestId('agent-steps-settings-model-from-item')
    ).toHaveValue('Each item’s vendor and model');
    expect(
      screen.queryByTestId('agent-steps-settings-vendor')
    ).not.toBeInTheDocument();
  });

  test('a step in a For each over other items keeps its own model', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={twoSteps()} latest={latest} />);
    addFlowAtStart('FOR_EACH');
    const flow = flowOf(latest.graph, 'FOR_EACH');
    const inner = (parseConfig(flow).steps as string[])[0];
    fireEvent.click(screen.getByTestId(`agent-steps-toggle-${inner}`));
    expect(
      screen.getByTestId(`agent-steps-summary-${inner}`)
    ).not.toHaveTextContent('Selected Model');
    fireEvent.click(
      screen.getByTestId(`agent-steps-llm-${inner}-tab-instruction`)
    );
    expect(
      screen.queryByTestId('agent-steps-settings-model-from-item')
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId('agent-steps-settings-vendor')
    ).toBeInTheDocument();
  });
});
