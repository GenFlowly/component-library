import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';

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

const vendors = [
  { id: 'OPENAI', label: 'OpenAI' },
  { id: 'XAI', label: 'xAI' },
];

/** A flow step of `type` with `config`, holding one LLM step, then Report (answers). */
const withFlow = (
  type: 'FOR_EACH' | 'LOOP',
  config: Record<string, unknown>
): AgentGraph => ({
  name: 'Flow',
  entryPoint: 'flow',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'flow', to: 'report' },
      { from: 'report', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'flow',
      nodeType: type,
      name: type === 'LOOP' ? 'Loop' : 'For each',
      config: JSON.stringify({ steps: ['inner'], ...config }),
    },
    {
      nodeId: 'inner',
      nodeType: 'GENERATION',
      name: 'Step',
      config: '{"input_template":"{item}","output_key":"verdict"}',
    },
    {
      nodeId: 'report',
      nodeType: 'GENERATION',
      name: 'Report',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

const forEach = (config: Record<string, unknown> = {}) =>
  withFlow('FOR_EACH', {
    items: [{ name: 'a' }],
    saves: 'verdicts',
    ...config,
  });

const loop = (exit: Record<string, unknown>) =>
  withFlow('LOOP', { exit, maxPasses: 3 });

function Harness({
  initial,
  latest,
  readOnly,
}: {
  initial: AgentGraph;
  latest: { graph?: AgentGraph };
  readOnly?: boolean;
}) {
  const [graph, setGraph] = useState(initial);
  return (
    <AgentSteps
      graph={graph}
      readOnly={readOnly}
      vendors={vendors}
      getModelsForVendor={vendor =>
        Promise.resolve(
          vendor === 'OPENAI' ? ['gpt-5.4-nano', 'gpt-5.4'] : ['grok-4.3']
        )
      }
      onChange={next => {
        latest.graph = next;
        setGraph(next);
      }}
    />
  );
}

const configOf = (graph: AgentGraph | undefined, id: string) =>
  JSON.parse(graph!.nodes.find(n => n.nodeId === id)!.config);

function open(initial: AgentGraph, step = 'flow') {
  const latest: { graph?: AgentGraph } = {};
  render(<Harness initial={initial} latest={latest} />);
  fireEvent.click(screen.getByTestId(`agent-steps-toggle-${step}`));
  return latest;
}

/** Types into a number field as a person would: focus, the text, then leaving it. */
function type(input: HTMLElement, value: string) {
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

describe('a For each step’s settings', () => {
  test('Each branch is named writes the label template; clearing removes it', () => {
    const latest = open(forEach());
    const label = screen.getByTestId('agent-steps-label-input-flow');
    expect(label).toHaveAttribute(
      'placeholder',
      '{item.vendor} · {item.model}'
    );
    fireEvent.change(label, { target: { value: 'Claim {item.name}' } });
    expect(configOf(latest.graph, 'flow').label).toBe('Claim {item.name}');
    fireEvent.change(label, { target: { value: '' } });
    expect(configOf(latest.graph, 'flow')).not.toHaveProperty('label');
  });

  test('Runs n at a time, up to m items: maxParallel 1 to 10, maxItems 1 to 100', () => {
    const latest = open(forEach());
    const parallel = screen.getByTestId('agent-steps-maxParallel-flow');
    const most = screen.getByTestId('agent-steps-maxItems-flow');
    expect(screen.getByTestId('agent-steps-limits-flow')).toHaveTextContent(
      /^Runs\s*at a time, up to\s*items$/
    );
    expect(parallel).toHaveAttribute('placeholder', '5');
    expect(most).toHaveAttribute('placeholder', '20');

    type(parallel, '8');
    expect(configOf(latest.graph, 'flow').maxParallel).toBe(8);
    type(parallel, '10');
    expect(configOf(latest.graph, 'flow').maxParallel).toBe(10);
    type(parallel, '15');
    expect(configOf(latest.graph, 'flow').maxParallel).toBe(10);
    type(parallel, '0');
    expect(configOf(latest.graph, 'flow').maxParallel).toBe(1);
    type(parallel, '');
    expect(configOf(latest.graph, 'flow')).not.toHaveProperty('maxParallel');

    type(most, '50');
    expect(configOf(latest.graph, 'flow').maxItems).toBe(50);
    type(most, '150');
    expect(configOf(latest.graph, 'flow').maxItems).toBe(100);
    type(most, '');
    expect(configOf(latest.graph, 'flow')).not.toHaveProperty('maxItems');
  });

  test('the vendor key minimum shows for vendor items, 1 to 10', () => {
    const { unmount } = render(<Harness initial={forEach()} latest={{}} />);
    fireEvent.click(screen.getByTestId('agent-steps-toggle-flow'));
    expect(
      screen.queryByTestId('agent-steps-keyed-vendors-flow')
    ).not.toBeInTheDocument();
    unmount();

    const latest = open(
      forEach({
        items: [
          { vendor: 'OPENAI', model: 'gpt-5.4-nano' },
          { vendor: 'XAI', model: 'grok-4.3' },
        ],
      })
    );
    const keyed = screen.getByTestId('agent-steps-minKeyedVendors-flow');
    type(keyed, '2');
    expect(configOf(latest.graph, 'flow').minKeyedVendors).toBe(2);
    expect(keyed).toHaveAttribute('min', '1');
    expect(keyed).toHaveAttribute('max', '10');
    type(keyed, '10');
    expect(configOf(latest.graph, 'flow').minKeyedVendors).toBe(10);
    // 0 is no minimum: it is never written, and leaving the field brings it up to 1.
    fireEvent.focus(keyed);
    fireEvent.change(keyed, { target: { value: '0' } });
    expect(configOf(latest.graph, 'flow').minKeyedVendors).toBe(10);
    fireEvent.blur(keyed);
    expect(configOf(latest.graph, 'flow').minKeyedVendors).toBe(1);
    type(keyed, '30');
    expect(configOf(latest.graph, 'flow').minKeyedVendors).toBe(10);
    type(keyed, '');
    expect(configOf(latest.graph, 'flow')).not.toHaveProperty(
      'minKeyedVendors'
    );
  });

  test('a stored For each shows its settings and opening it changes nothing', () => {
    const latest = open(
      forEach({
        label: '{item.name}',
        maxParallel: 3,
        maxItems: 40,
        minKeyedVendors: 1,
      })
    );
    expect(screen.getByTestId('agent-steps-label-input-flow')).toHaveValue(
      '{item.name}'
    );
    expect(screen.getByTestId('agent-steps-maxParallel-flow')).toHaveValue(3);
    expect(screen.getByTestId('agent-steps-maxItems-flow')).toHaveValue(40);
    // A key already set stays where it can be cleared, vendor items or not.
    expect(screen.getByTestId('agent-steps-minKeyedVendors-flow')).toHaveValue(
      1
    );
    expect(latest.graph).toBeUndefined();
  });
});

describe('a For each step’s items, edited in place', () => {
  test('a vendor item opens on its vendor and model, and Save replaces it where it is', async () => {
    const latest = open(
      forEach({
        items: [
          { vendor: 'OPENAI', model: 'gpt-5.4-nano', note: 'cheap' },
          { vendor: 'XAI', model: 'grok-4.3' },
        ],
      })
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-0'));
    });
    expect(screen.getByTestId('agent-steps-item-vendor-flow')).toHaveValue(
      'OPENAI'
    );
    expect(screen.getByTestId('agent-steps-item-model-flow')).toHaveValue(
      'gpt-5.4-nano'
    );
    expect(screen.getByTestId('agent-steps-item-add-flow')).toHaveTextContent(
      'Save'
    );
    // The form takes the chip's place.
    expect(
      screen.queryByTestId('agent-steps-item-flow-0')
    ).not.toBeInTheDocument();
    fireEvent.change(screen.getByTestId('agent-steps-item-model-flow'), {
      target: { value: 'gpt-5.4' },
    });
    fireEvent.click(screen.getByTestId('agent-steps-item-add-flow'));
    expect(configOf(latest.graph, 'flow').items).toEqual([
      { vendor: 'OPENAI', model: 'gpt-5.4', note: 'cheap' },
      { vendor: 'XAI', model: 'grok-4.3' },
    ]);
    expect(screen.getByTestId('agent-steps-item-flow-0')).toHaveTextContent(
      'OpenAI · gpt-5.4 · cheap'
    );

    await act(async () => {
      fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-1'));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId('agent-steps-item-vendor-flow'), {
        target: { value: 'OPENAI' },
      });
    });
    // A new vendor needs its model picked again.
    expect(screen.getByTestId('agent-steps-item-add-flow')).toBeDisabled();
    fireEvent.change(screen.getByTestId('agent-steps-item-model-flow'), {
      target: { value: 'gpt-5.4-nano' },
    });
    fireEvent.click(screen.getByTestId('agent-steps-item-add-flow'));
    expect(configOf(latest.graph, 'flow').items[1]).toEqual({
      vendor: 'OPENAI',
      model: 'gpt-5.4-nano',
    });
  });

  test('named and plain items keep their shape; Cancel changes nothing', () => {
    const latest = open(
      forEach({ items: [{ name: 'a', id: 7 }, 'b', 3, { claim: 'x', n: 1 }] })
    );
    fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-0'));
    expect(screen.getByTestId('agent-steps-item-text-flow')).toHaveValue('a');
    fireEvent.change(screen.getByTestId('agent-steps-item-text-flow'), {
      target: { value: 'alpha' },
    });
    fireEvent.click(screen.getByTestId('agent-steps-item-add-flow'));

    fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-1'));
    fireEvent.change(screen.getByTestId('agent-steps-item-text-flow'), {
      target: { value: 'beta' },
    });
    fireEvent.submit(screen.getByTestId('agent-steps-item-form-flow'));

    fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-2'));
    fireEvent.change(screen.getByTestId('agent-steps-item-text-flow'), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByTestId('agent-steps-item-add-flow'));
    expect(configOf(latest.graph, 'flow').items).toEqual([
      { name: 'alpha', id: 7 },
      'beta',
      4,
      { claim: 'x', n: 1 },
    ]);

    fireEvent.click(screen.getByTestId('agent-steps-item-edit-flow-0'));
    fireEvent.change(screen.getByTestId('agent-steps-item-text-flow'), {
      target: { value: 'gamma' },
    });
    fireEvent.click(screen.getByTestId('agent-steps-item-cancel-flow'));
    expect(configOf(latest.graph, 'flow').items[0]).toEqual({
      name: 'alpha',
      id: 7,
    });
    // An item with fields of its own has no name to edit here.
    expect(
      screen.queryByTestId('agent-steps-item-edit-flow-3')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-item-flow-3')).toHaveTextContent(
      'x · 1'
    );
  });

  test('adding still adds at the end', () => {
    const latest = open(forEach({ items: ['a'] }));
    fireEvent.click(screen.getByTestId('agent-steps-add-item-flow'));
    fireEvent.change(screen.getByTestId('agent-steps-item-vendor-flow'), {
      target: { value: '' },
    });
    expect(screen.getByTestId('agent-steps-item-add-flow')).toHaveTextContent(
      'Add'
    );
    expect(screen.getByTestId('agent-steps-item-add-flow')).toBeDisabled();
    fireEvent.click(screen.getByTestId('agent-steps-item-cancel-flow'));
    expect(latest.graph).toBeUndefined();
  });
});

describe('a Loop’s exit', () => {
  test('is a value, true, or an empty list; only a value has a field', () => {
    const latest = open(
      loop({ key: 'verdict', type: 'value', value: 'approved' })
    );
    const exitType = screen.getByTestId('agent-steps-loop-type-flow');
    expect(exitType).toHaveValue('value');
    expect(screen.getByTestId('agent-steps-loop-value-flow')).toHaveValue(
      'approved'
    );

    fireEvent.change(exitType, { target: { value: 'bool' } });
    expect(configOf(latest.graph, 'flow').exit).toEqual({
      key: 'verdict',
      type: 'bool',
      value: 'approved',
    });
    expect(
      screen.queryByTestId('agent-steps-loop-value-flow')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      'Until Verdict is true · up to 3 passes'
    );

    fireEvent.change(exitType, { target: { value: 'list_empty' } });
    expect(configOf(latest.graph, 'flow').exit.type).toBe('list_empty');
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      'Until Verdict is empty · up to 3 passes'
    );

    fireEvent.change(exitType, { target: { value: 'value' } });
    expect(configOf(latest.graph, 'flow').exit.type).toBe('value');
    expect(screen.getByTestId('agent-steps-loop-value-flow')).toHaveValue(
      'approved'
    );
  });

  test('a read-only Loop says how it ends', () => {
    render(
      <Harness
        initial={loop({ key: 'todo', type: 'list_empty' })}
        latest={{}}
        readOnly
      />
    );
    expect(screen.getByTestId('agent-steps-loop-flow')).toHaveTextContent(
      'is empty'
    );
    expect(
      screen.queryByTestId('agent-steps-loop-type-flow')
    ).not.toBeInTheDocument();
  });
});

describe('Memory’s recall settings', () => {
  /** Memory → Report (answers) → End. */
  const memoryAgent = (config: Record<string, unknown> = {}): AgentGraph => ({
    name: 'Memory',
    entryPoint: 'mem',
    maxIterations: 10,
    edges: JSON.stringify({
      edges: [
        { from: 'mem', to: 'report' },
        { from: 'report', to: END_NODE_ID },
      ],
      conditional_edges: [],
    }),
    layout: JSON.stringify({
      positions: {
        mem: { x: 0, y: 0 },
        report: { x: 320, y: 0 },
        [END_NODE_ID]: { x: 640, y: 0 },
      },
    }),
    nodes: [
      {
        nodeId: 'mem',
        nodeType: 'MEMORY',
        name: 'Memory',
        config: JSON.stringify(config),
      },
      {
        nodeId: 'report',
        nodeType: 'GENERATION',
        name: 'Report',
        config: '{"output_key":"generated_response"}',
      },
    ],
  });

  test('recency weight (0 to 5) and half-life (0.1 to 3650 days) in the Steps view', () => {
    const latest = open(memoryAgent(), 'mem');
    const weight = screen.getByTestId(
      'agent-steps-settings-field-recall_recency_weight'
    );
    const halfLife = screen.getByTestId(
      'agent-steps-settings-field-recall_half_life_days'
    );
    expect(weight).toHaveAttribute('placeholder', '0.2');
    expect(halfLife).toHaveAttribute('placeholder', '30');

    type(weight, '0.5');
    expect(configOf(latest.graph, 'mem').recall_recency_weight).toBe(0.5);
    type(weight, '7');
    expect(configOf(latest.graph, 'mem').recall_recency_weight).toBe(5);
    type(weight, '0');
    expect(configOf(latest.graph, 'mem').recall_recency_weight).toBe(0);
    type(weight, '');
    expect(configOf(latest.graph, 'mem')).not.toHaveProperty(
      'recall_recency_weight'
    );

    type(halfLife, '14');
    expect(configOf(latest.graph, 'mem').recall_half_life_days).toBe(14);
    type(halfLife, '0.05');
    expect(configOf(latest.graph, 'mem').recall_half_life_days).toBe(0.1);
    type(halfLife, '5000');
    expect(configOf(latest.graph, 'mem').recall_half_life_days).toBe(3650);
    type(halfLife, '');
    expect(configOf(latest.graph, 'mem')).toEqual({});
  });

  test('whole-number fields take whole numbers in range', () => {
    const latest = open(memoryAgent({ max_memories: 20 }), 'mem');
    const core = screen.getByTestId('agent-steps-settings-field-max_memories');
    fireEvent.focus(core);
    fireEvent.change(core, { target: { value: '2.5' } });
    expect(latest.graph).toBeUndefined();
    fireEvent.blur(core);
    expect(configOf(latest.graph, 'mem').max_memories).toBe(3);
    type(core, '500');
    expect(configOf(latest.graph, 'mem').max_memories).toBe(100);
  });

  test('the Graph view has them too', () => {
    const onSave = jest.fn();
    render(
      <AgentEditor
        graph={memoryAgent({ recall_recency_weight: 0.3 })}
        defaultView="graph"
        onSave={onSave}
      />
    );
    fireEvent.click(screen.getByTestId('graph-editor-node-mem'));
    expect(
      screen.getByTestId('graph-editor-config-field-recall_recency_weight')
    ).toHaveValue(0.3);
    type(
      screen.getByTestId('graph-editor-config-field-recall_half_life_days'),
      '60'
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    expect(configOf(onSave.mock.calls[0][0], 'mem')).toEqual({
      recall_recency_weight: 0.3,
      recall_half_life_days: 60,
    });
  });
});

describe('counts of one', () => {
  test('a For each with 1 item and 1 step reads “1 item · 1 step inside” and waits for it', () => {
    open(forEach({ maxItems: 1, minKeyedVendors: 1 }));
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^1 item · 1 step inside$/
    );
    expect(
      screen.getByText('When it finishes, its result becomes')
    ).toBeInTheDocument();
    const limits = screen.getByTestId('agent-steps-limits-flow');
    expect(within(limits).getByText('item')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('agent-steps-keyed-vendors-flow')).getByText(
        'vendor'
      )
    ).toBeInTheDocument();
    type(screen.getByTestId('agent-steps-maxItems-flow'), '2');
    expect(within(limits).getByText('items')).toBeInTheDocument();
  });

  test('a For each with 2 items keeps the plural', () => {
    open(forEach({ items: [{ name: 'a' }, { name: 'b' }] }));
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^2 items · 1 step inside$/
    );
    expect(
      screen.getByText('When all 2 finish, their results become')
    ).toBeInTheDocument();
  });

  test('a For each over a list, or with no items yet, counts its 1 step', () => {
    const { unmount } = render(
      <Harness
        initial={forEach({ items: undefined, itemsFrom: 'claims' })}
        latest={{}}
      />
    );
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^Once per item of .+ · 1 step inside$/
    );
    unmount();
    render(<Harness initial={forEach({ items: undefined })} latest={{}} />);
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^Once per item · 1 step inside$/
    );
  });

  test('a Loop with 1 pass says “up to 1 pass” however it exits', () => {
    open(
      withFlow('LOOP', {
        exit: { key: 'verdict', type: 'value', value: 'approved' },
        maxPasses: 1,
      })
    );
    const summary = screen.getByTestId('agent-steps-summary-flow');
    expect(summary).toHaveTextContent(
      /^Until Verdict is approved · up to 1 pass$/
    );
    expect(
      within(screen.getByTestId('agent-steps-loop-flow')).getByText('pass')
    ).toBeInTheDocument();
    const exitType = screen.getByTestId('agent-steps-loop-type-flow');
    fireEvent.change(exitType, { target: { value: 'bool' } });
    expect(summary).toHaveTextContent(/^Until Verdict is true · up to 1 pass$/);
    fireEvent.change(exitType, { target: { value: 'list_empty' } });
    expect(summary).toHaveTextContent(
      /^Until Verdict is empty · up to 1 pass$/
    );
  });

  test('a Loop without an exit counts its passes', () => {
    const { unmount } = render(
      <Harness initial={withFlow('LOOP', {})} latest={{}} />
    );
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^Up to 1 pass$/
    );
    unmount();
    render(
      <Harness initial={withFlow('LOOP', { maxPasses: 2 })} latest={{}} />
    );
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^Up to 2 passes$/
    );
  });

  test('a Parallel with 1 branch says “1 branch”', () => {
    const graph = withFlow('LOOP', {});
    graph.nodes[0] = {
      ...graph.nodes[0],
      nodeType: 'PARALLEL',
      name: 'Parallel',
      config: JSON.stringify({ branches: [['inner']], join: ['verdict'] }),
    };
    render(<Harness initial={graph} latest={{}} />);
    expect(screen.getByTestId('agent-steps-summary-flow')).toHaveTextContent(
      /^1 branch$/
    );
  });
});
