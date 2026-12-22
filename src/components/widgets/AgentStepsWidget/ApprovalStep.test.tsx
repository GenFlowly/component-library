import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentSteps from './AgentSteps';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { parseEdgesJson } from '../GraphEditorWidget/serialization';
import { validateAgentGraph } from '../GraphEditorWidget/validation';
import { DEFAULT_NODE_TYPE_INFOS } from '../GraphEditorWidget/nodeTypeInfo';
import { buildSteps, parseConfig, removeStep } from './stepsModel';
import {
  approvalChoices,
  approvalOf,
  insertApprovalStep,
  setApproval,
} from './approvalModel';
import {
  askBeforeNames,
  canAskBefore,
  setAskBefore,
  setStepTool,
  STEP_TOOLS,
} from './stepTools';
import { DEFAULT_STEP_CHOICES } from './stepChoices';
import { withRouteSteps } from './routeModel';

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

const kindOf = (nodeType: string) =>
  DEFAULT_NODE_TYPE_INFOS.find(i => i.nodeType === nodeType)?.kind;
const tool = (id: string) => STEP_TOOLS.find(t => t.id === id)!;

/** Draft (writes draft) → Send (writes the answer) → End. */
const emailAgent = (): AgentGraph => ({
  name: 'Email draft',
  entryPoint: 'draft',
  maxIterations: 10,
  edges: JSON.stringify({
    edges: [
      { from: 'draft', to: 'send' },
      { from: 'send', to: END_NODE_ID },
    ],
    conditional_edges: [],
  }),
  nodes: [
    {
      nodeId: 'draft',
      nodeType: 'GENERATION',
      name: 'Draft',
      config: '{"output_key":"draft"}',
    },
    {
      nodeId: 'send',
      nodeType: 'GENERATION',
      name: 'Send',
      config: '{"output_key":"generated_response"}',
    },
  ],
});

const withApproval = () =>
  insertApprovalStep(
    emailAgent(),
    'Approval',
    { at: 'after', nodeId: 'draft' },
    kindOf
  );

const edgeOf = (graph: AgentGraph, from: string) =>
  parseEdgesJson(graph.edges).conditional_edges.find(c => c.from === from);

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

describe('the Approval model', () => {
  test('a new step shows the step before it, sends back to it, and goes on where the run went', () => {
    const { graph, node } = withApproval();
    expect(parseConfig(node)).toEqual({
      question: 'Approve this?',
      max_rounds: 3,
      show: 'draft',
      send_back: 'draft',
    });
    expect(edgeOf(graph, node.nodeId)).toEqual({
      from: node.nodeId,
      condition_key: '',
      condition_type: 'approval',
      routes: { approved: 'send', not_approved: 'send', changes: 'draft' },
    });
    expect(parseEdgesJson(graph.edges).edges).toContainEqual({
      from: 'draft',
      to: node.nodeId,
    });
  });

  test('Ask for changes jumps back up; Approved and Not approved meet again', () => {
    const { graph, node } = withApproval();
    const route = buildSteps(graph).rows.find(r => r.kind === 'route');
    expect(route).toMatchObject({
      kind: 'route',
      fromId: node.nodeId,
      conditionType: 'approval',
      mergeId: 'send',
    });
    expect(
      route?.kind === 'route' &&
        route.lanes.map(l => [l.label, l.jumpsTo ?? null])
    ).toEqual([
      ['approved', null],
      ['changes', 'draft'],
      ['not_approved', null],
    ]);
  });

  test('it can show earlier steps only, and send back only up to the one it shows', () => {
    const { graph, node } = withApproval();
    const choices = approvalChoices(graph, node.nodeId, kindOf, 'draft');
    expect(choices.show.map(n => n.nodeId)).toEqual(['draft']);
    expect(choices.sendBack.map(n => n.nodeId)).toEqual(['draft']);
    // Send runs after Draft and the Approval step; only Draft writes a response.
    expect(
      approvalChoices(graph, 'send', kindOf, '').show.map(n => n.nodeId)
    ).toEqual(['draft']);
  });

  test('Send back to Nowhere drops the Ask for changes route; picking one puts it back', () => {
    const { graph, node } = withApproval();
    const id = node.nodeId;
    const none = setApproval(graph, id, { ...approvalOf(node), sendBack: '' });
    expect(
      parseConfig(none.nodes.find(n => n.nodeId === id))
    ).not.toHaveProperty('send_back');
    expect(edgeOf(none, id)?.routes).toEqual({
      approved: 'send',
      not_approved: 'send',
    });
    const back = setApproval(none, id, {
      ...approvalOf(node),
      sendBack: 'draft',
      rounds: 5,
      question: 'Send this email?',
    });
    expect(parseConfig(back.nodes.find(n => n.nodeId === id))).toMatchObject({
      send_back: 'draft',
      max_rounds: 5,
      question: 'Send this email?',
    });
    expect(edgeOf(back, id)?.routes.changes).toBe('draft');
  });

  test('a step without its decisions gets them back from its settings', () => {
    // An Approval step saved with a plain edge only, as the side panel used to add it.
    const bare: AgentGraph = {
      ...emailAgent(),
      edges: JSON.stringify({
        edges: [
          { from: 'draft', to: 'ok' },
          { from: 'ok', to: 'send' },
          { from: 'send', to: END_NODE_ID },
        ],
        conditional_edges: [],
      }),
      nodes: [
        ...emailAgent().nodes,
        {
          nodeId: 'ok',
          nodeType: 'APPROVAL',
          name: 'Approval',
          config: '{"question":"Approve this?","max_rounds":3}',
        },
      ],
    };
    const ok = bare.nodes.find(n => n.nodeId === 'ok');
    const back = setApproval(bare, 'ok', {
      ...approvalOf(ok),
      show: 'draft',
      sendBack: 'draft',
    });
    expect(edgeOf(back, 'ok')).toEqual({
      from: 'ok',
      condition_key: '',
      condition_type: 'approval',
      routes: { approved: 'send', not_approved: 'send', changes: 'draft' },
    });
    expect(parseEdgesJson(back.edges).edges).not.toContainEqual({
      from: 'ok',
      to: 'send',
    });
    expect(validateAgentGraph(back)).toEqual([]);

    const nowhere = setApproval(bare, 'ok', {
      ...approvalOf(ok),
      show: 'draft',
    });
    expect(edgeOf(nowhere, 'ok')?.routes).toEqual({
      approved: 'send',
      not_approved: 'send',
    });
    // A step that has its decisions keeps where they go.
    expect(
      edgeOf(setApproval(back, 'ok', approvalOf(ok)), 'ok')?.routes
    ).toEqual({ approved: 'send', not_approved: 'send' });
  });

  test('removing the step it shows clears its settings and its way back', () => {
    const { graph, node } = withApproval();
    const next = removeStep(graph, 'draft');
    const approval = next.nodes.find(n => n.nodeId === node.nodeId);
    expect(parseConfig(approval)).not.toHaveProperty('show');
    expect(parseConfig(approval)).not.toHaveProperty('send_back');
    expect(edgeOf(next, node.nodeId)?.routes).toEqual({
      approved: 'send',
      not_approved: 'send',
    });
  });

  test('opening a saved agent keeps its decisions on the Approval step, not a Route step', () => {
    const { graph } = withApproval();
    expect(withRouteSteps(graph)).toBe(graph);
  });

  test('its way back is no cycle; a missing Not approved route is', () => {
    const { graph, node } = withApproval();
    expect(validateAgentGraph(graph)).toEqual([]);
    const edges = parseEdgesJson(graph.edges);
    edges.conditional_edges[0].routes = { approved: 'send', changes: 'draft' };
    const issues = validateAgentGraph({
      ...graph,
      edges: JSON.stringify(edges),
    }).map(i => i.code);
    expect(issues).toContain('condition-routes-invalid');
    expect(issues).not.toContain('cycle-needs-tools-step');
    expect(node.nodeType).toBe('APPROVAL');
  });
});

describe('an Approval step in the Steps view', () => {
  test('Add a step offers Approval, not Human check', () => {
    expect(DEFAULT_STEP_CHOICES.map(c => c.nodeType)).toContain('APPROVAL');
    expect(DEFAULT_STEP_CHOICES.map(c => c.nodeType)).not.toContain(
      'HUMAN_INPUT'
    );
  });

  test('added after Draft, it opens on its settings, says what it does and shows its lanes', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={emailAgent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-draft'));
    fireEvent.click(screen.getByTestId('agent-steps-add-draft-APPROVAL'));
    const id = latest.graph!.nodes.find(n => n.nodeType === 'APPROVAL')!.nodeId;
    const settings = `agent-steps-approval-settings-${id}`;

    expect(screen.getByTestId(`${settings}-show`)).toHaveValue('draft');
    expect(screen.getByTestId(`${settings}-send-back`)).toHaveValue('draft');
    expect(screen.getByTestId(`${settings}-send-back-hint`)).toHaveTextContent(
      'Draft gets its last response and the person’s note, and writes a new one.'
    );
    expect(screen.getByTestId(`${settings}-rounds`)).toHaveValue('3');
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      'Shows Draft · asks “Approve this?” · up to 3 rounds'
    );
    expect(screen.getByTestId(`agent-steps-route-${id}`)).toHaveTextContent(
      'After the answer'
    );
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-approved`)
    ).toHaveTextContent('If Approved');
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-changes`)
    ).toHaveTextContent('Back to Draft · while rounds are left');
    expect(
      screen.getByTestId(`agent-steps-lane-${id}-not_approved`)
    ).toHaveTextContent(
      'If Not approved· rejected, no reply, or out of rounds'
    );
  });

  test('with one round its summary says “up to 1 round”', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={emailAgent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-draft'));
    fireEvent.click(screen.getByTestId('agent-steps-add-draft-APPROVAL'));
    const id = latest.graph!.nodes.find(n => n.nodeType === 'APPROVAL')!.nodeId;
    fireEvent.change(
      screen.getByTestId(`agent-steps-approval-settings-${id}-rounds`),
      { target: { value: '1' } }
    );
    expect(
      approvalOf(latest.graph!.nodes.find(n => n.nodeId === id)!).rounds
    ).toBe(1);
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      /^Shows Draft · asks “Approve this\?” · up to 1 round$/
    );
  });

  test('added from the side panel, it gets its decisions and Send back to wires its way back', () => {
    const onSave = jest.fn();
    render(<AgentEditor graph={emailAgent()} onSave={onSave} />);
    fireEvent.click(screen.getByTestId('agent-editor-palette-APPROVAL'));
    const settings = 'agent-editor-steps-approval-settings-new-1';
    // At the end, after Send, it shows Send and sends back to it.
    expect(screen.getByTestId(`${settings}-show`)).toHaveValue('send');
    expect(screen.getByTestId(`${settings}-send-back`)).toHaveValue('send');
    fireEvent.change(screen.getByTestId(`${settings}-send-back`), {
      target: { value: 'draft' },
    });
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const saved: AgentGraph = onSave.mock.calls[0][0];
    expect(edgeOf(saved, 'new-1')).toEqual({
      from: 'new-1',
      condition_key: '',
      condition_type: 'approval',
      routes: {
        approved: END_NODE_ID,
        not_approved: END_NODE_ID,
        changes: 'draft',
      },
    });
    expect(
      screen.getByTestId('agent-editor-steps-lane-new-1-changes')
    ).toHaveTextContent('Back to Draft · while rounds are left');
  });

  test('its settings write the config and the way back', () => {
    const latest: { graph?: AgentGraph } = {};
    render(<Harness initial={emailAgent()} latest={latest} />);
    fireEvent.click(screen.getByTestId('agent-steps-add-draft'));
    fireEvent.click(screen.getByTestId('agent-steps-add-draft-APPROVAL'));
    const id = latest.graph!.nodes.find(n => n.nodeType === 'APPROVAL')!.nodeId;
    const settings = `agent-steps-approval-settings-${id}`;

    fireEvent.change(screen.getByTestId(`${settings}-rounds`), {
      target: { value: '5' },
    });
    expect(
      parseConfig(latest.graph!.nodes.find(n => n.nodeId === id)).max_rounds
    ).toBe(5);

    fireEvent.change(screen.getByTestId(`${settings}-send-back`), {
      target: { value: '' },
    });
    expect(edgeOf(latest.graph!, id)?.routes).not.toHaveProperty('changes');
    expect(screen.getByTestId(`${settings}-rounds`)).toBeDisabled();
    expect(
      screen.queryByTestId(`agent-steps-lane-${id}-changes`)
    ).not.toBeInTheDocument();
    expect(screen.getByTestId(`agent-steps-summary-${id}`)).toHaveTextContent(
      'Shows Draft · asks “Approve this?”'
    );
  });
});

describe('Ask before using', () => {
  /** Agent (writes the answer, its own tool list) → End. */
  const toolAgent = (config: Record<string, unknown>): AgentGraph => ({
    name: 'Ask',
    entryPoint: 'agent',
    maxIterations: 10,
    edges: JSON.stringify({
      edges: [{ from: 'agent', to: END_NODE_ID }],
      conditional_edges: [],
    }),
    nodes: [
      {
        nodeId: 'agent',
        nodeType: 'GENERATION',
        name: 'Agent',
        config: JSON.stringify({ output_key: 'generated_response', ...config }),
      },
    ],
  });

  test('the switch writes ask_before next to the tools, and turning the tool off drops it', () => {
    const graph = toolAgent({ tools: ['web_search', 'generate_pdf'] });
    const asked = setAskBefore(graph, 'agent', tool('web'), true);
    expect(askBeforeNames(asked, 'agent')).toEqual(['web_search']);
    expect(parseConfig(asked.nodes[0]).ask_before).toEqual(['web_search']);
    const off = setStepTool(asked, 'agent', tool('web'), false);
    expect(parseConfig(off.nodes[0])).not.toHaveProperty('ask_before');
    expect(
      parseConfig(setAskBefore(asked, 'agent', tool('web'), false).nodes[0])
    ).not.toHaveProperty('ask_before');
  });

  test('Ask the person and steps inside a flow step get no switch', () => {
    const graph = toolAgent({ tools: ['web_search', 'ask_user'] });
    expect(canAskBefore(graph, 'agent', tool('web'))).toBe(true);
    expect(canAskBefore(graph, 'agent', tool('askUser'))).toBe(false);
    const inFlow: AgentGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          nodeId: 'each',
          nodeType: 'FOR_EACH',
          name: 'For each',
          config: JSON.stringify({ steps: ['inner'] }),
        },
        {
          nodeId: 'inner',
          nodeType: 'GENERATION',
          name: 'Inner',
          config: '{"tools":["web_search"]}',
        },
      ],
    };
    expect(canAskBefore(inFlow, 'inner', tool('web'))).toBe(false);
  });

  test('in the Tools list, a tool that is on has the switch; the summary counts it', () => {
    const latest: { graph?: AgentGraph } = {};
    render(
      <Harness
        initial={toolAgent({ tools: ['web_search', 'ask_user'] })}
        latest={latest}
      />
    );
    fireEvent.click(screen.getByTestId('agent-steps-toggle-agent'));
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tab-tools'));
    expect(
      screen.queryByTestId('agent-steps-llm-agent-tool-askUser-ask')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-steps-llm-agent-tool-pdf-ask')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-steps-llm-agent-tool-web-ask'));
    expect(parseConfig(latest.graph!.nodes[0]).ask_before).toEqual([
      'web_search',
    ]);
    expect(
      screen.getByTestId('agent-steps-llm-agent-tool-web-ask-row')
    ).toHaveTextContent(
      'Ask before using· shows each call and waits for Approve'
    );
    expect(screen.getByTestId('agent-steps-summary-agent')).toHaveTextContent(
      '2 tools, 1 asks first'
    );
  });
});
