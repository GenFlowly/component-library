import React from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { fn } from '@storybook/test';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { HARNESS_OPENING, WORKING_RULES } from './workingRules';
import type { OwnToolOption } from './stepTools';
import type { HelperLibrary } from './helperLibrary';

/** The account's own tools: an HTTP tool, and an MCP connector's tools. */
const ownTools: OwnToolOption[] = [
  {
    name: 'create_ticket',
    label: 'Create ticket',
    description: 'Opens a ticket in the helpdesk.',
    source: { kind: 'http', name: 'Helpdesk' },
  },
  {
    name: 'linear_create_issue',
    label: 'Create issue',
    description: 'Files an issue in Linear.',
    source: { kind: 'mcp', name: 'Linear' },
  },
  {
    name: 'linear_search_issues',
    label: 'Search issues',
    description: 'Finds Linear issues by text.',
    source: { kind: 'mcp', name: 'Linear' },
  },
];

/** The account's helper library, for Runs as a helper and the Helpers cards. */
const helperLibrary: HelperLibrary = {
  helpers: [
    {
      id: 'h-research',
      name: 'Researcher',
      description: 'Looks a question up on the web and reports what it found.',
      tools: ['web_search'],
      builtIn: false,
      usedBy: [],
    },
  ],
  vendors: [{ id: 'OPENAI', label: 'OpenAI', hasKey: true }],
  getModelsForVendor: () => Promise.resolve(['gpt-5.4-nano', 'gpt-5.4']),
  onSave: () => Promise.reject(new Error('Not in the story')),
  onDelete: () => Promise.resolve({ deleted: true }),
};

const simpleAgent: AgentGraph = {
  graphId: 'g1',
  name: 'Agent-1-forked',
  entryPoint: 'mem',
  maxIterations: 40,
  edges: JSON.stringify({
    edges: [
      { from: 'mem', to: 'agent' },
      { from: 'tools', to: 'agent' },
    ],
    conditional_edges: [
      {
        from: 'agent',
        condition_key: 'tool_route',
        condition_type: 'tool_route',
        routes: { builtin: 'tools', caller: END_NODE_ID, none: END_NODE_ID },
      },
    ],
  }),
  nodes: [
    {
      nodeId: 'mem',
      nodeType: 'MEMORY',
      name: 'Memory',
      config: '{"max_memories":20,"recall_top_k":10}',
    },
    {
      nodeId: 'agent',
      nodeType: 'RESPONSE_GENERATOR',
      name: 'Agent',
      config: JSON.stringify({
        output_key: 'generated_response',
        harness_prompt: [
          HARNESS_OPENING,
          ...WORKING_RULES.filter(r => r.id !== 'helpers').map(r => r.sentence),
        ].join('\n\n'),
      }),
    },
    {
      nodeId: 'tools',
      nodeType: 'TOOL_EXECUTOR',
      name: 'Tools',
      config: JSON.stringify({
        tools: [
          'search_knowledge_base',
          'web_search',
          'generate_pdf',
          'write_todos',
          'fs_write',
          'fs_read',
          'fs_list',
          'linear_create_issue',
        ],
        ask_before: ['linear_create_issue'],
      }),
    },
  ],
};

const routedAgent: AgentGraph = {
  graphId: 'g2',
  name: 'Support router',
  entryPoint: 'classify',
  maxIterations: 25,
  edges: JSON.stringify({
    edges: [
      { from: 'billing', to: 'reply' },
      { from: 'tech', to: 'reply' },
      { from: 'general', to: 'reply' },
      { from: 'reply', to: END_NODE_ID },
    ],
    conditional_edges: [
      {
        from: 'classify',
        condition_key: 'intent',
        condition_type: 'value',
        routes: { billing: 'billing', tech: 'tech', __default__: 'general' },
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
      nodeId: 'billing',
      nodeType: 'GENERATION',
      name: 'Billing answer',
      config: '{}',
    },
    {
      nodeId: 'tech',
      nodeType: 'GENERATION',
      name: 'Tech answer',
      config: '{}',
    },
    {
      nodeId: 'general',
      nodeType: 'GENERATION',
      name: 'General answer',
      config: '{}',
    },
    {
      nodeId: 'reply',
      nodeType: 'HUMAN_INPUT',
      name: 'Human check',
      config: '{"prompt":"Send this reply?"}',
    },
  ],
};

const meta: Meta<typeof AgentEditor> = {
  title: 'Components/AgentEditor',
  component: AgentEditor,
  tags: ['autodocs'],
  args: {
    onSave: fn(),
    onDirtyChange: fn(),
    onDraftChange: fn(),
    onCategoryChange: fn(),
    breadcrumbs: [
      { label: 'Agents' },
      { label: 'Conversation', onClick: fn() },
    ],
    category: 'CONVERSATION',
    ownTools,
    helperLibrary,
    vendors: [
      { id: 'OPENAI', label: 'OpenAI' },
      { id: 'XAI', label: 'xAI' },
    ],
    getModelsForVendor: () => Promise.resolve(['gpt-5.4-nano', 'gpt-5.4']),
    categoryOptions: [
      { value: 'CONVERSATION', label: 'Conversation' },
      { value: 'TITLE_CREATOR', label: 'Title creator' },
    ],
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The agent editor: Steps (the default) reads an agent as a list of steps, top to bottom; Graph is the canvas; Code is the spec (coming soon). All three edit one draft, so switching views never loses an edit, and Save sends the same payload from any view. The rail holds the agent card (name, category, max rounds) and the steps to add: click one to add it at the end, or drag it onto the Graph view.',
      },
    },
  },
  decorators: [
    Story => (
      <div
        style={{
          height: '100vh',
          padding: 8,
          boxSizing: 'border-box',
          background: 'var(--color-background)',
        }}
      >
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof AgentEditor>;

export const SimpleAgent: Story = { args: { graph: simpleAgent } };

export const RoutedAgent: Story = { args: { graph: routedAgent } };

export const NewAgent: Story = { args: { graph: null } };

export const ReadOnly: Story = { args: { graph: simpleAgent, readOnly: true } };

/**
 * Memory with its recall settings, a For each over two vendors with its branch
 * name and limits (click an item to edit it), and a Loop that ends when a
 * value is true.
 */
export const FlowSteps: Story = {
  args: {
    graph: {
      graphId: 'g3',
      name: 'Second opinions',
      entryPoint: 'mem',
      maxIterations: 20,
      edges: JSON.stringify({
        edges: [
          { from: 'mem', to: 'each' },
          { from: 'each', to: 'loop' },
          { from: 'loop', to: 'report' },
          { from: 'report', to: END_NODE_ID },
        ],
        conditional_edges: [],
      }),
      nodes: [
        {
          nodeId: 'mem',
          nodeType: 'MEMORY',
          name: 'Memory',
          config: JSON.stringify({
            recall_recency_weight: 0.5,
            recall_half_life_days: 14,
          }),
        },
        {
          nodeId: 'each',
          nodeType: 'FOR_EACH',
          name: 'Ask each vendor',
          config: JSON.stringify({
            items: [
              { vendor: 'OPENAI', model: 'gpt-5.4-nano' },
              { vendor: 'XAI', model: 'grok-4.3' },
            ],
            steps: ['answer'],
            saves: 'answers',
            label: '{item.vendor} · {item.model}',
            maxParallel: 2,
            maxItems: 10,
            minKeyedVendors: 1,
          }),
        },
        {
          nodeId: 'answer',
          nodeType: 'GENERATION',
          name: 'Answer',
          config: '{"input_template":"{original_query}","output_key":"answer"}',
        },
        {
          nodeId: 'loop',
          nodeType: 'LOOP',
          name: 'Check until done',
          config: JSON.stringify({
            steps: ['check'],
            exit: { key: 'done', type: 'bool' },
            maxPasses: 3,
          }),
        },
        {
          nodeId: 'check',
          nodeType: 'GENERATION',
          name: 'Check',
          config: '{"input_template":"{answers}","output_key":"done"}',
        },
        {
          nodeId: 'report',
          nodeType: 'GENERATION',
          name: 'Report',
          config:
            '{"input_template":"{answers}","output_key":"generated_response"}',
        },
      ],
    },
    initialStepId: 'each',
  },
};

/**
 * The answering step open, with its round cap, budgets, exact temperature and
 * tool limits set.
 */
export const StepSettings: Story = {
  args: {
    graph: {
      ...simpleAgent,
      nodes: simpleAgent.nodes.map(n => {
        if (n.nodeId === 'agent') {
          return {
            ...n,
            config: JSON.stringify({
              ...JSON.parse(n.config),
              model_preference: { vendor: 'OPENAI', model: 'gpt-5.4-nano' },
              model_override: 'gpt-5.4-nano',
              temperature: 0.4,
              max_rounds: 12,
              max_turn_tokens: 120000,
              compaction_threshold_tokens: 40000,
              compaction_model: 'gpt-5.4-nano',
            }),
          };
        }
        if (n.nodeId === 'tools') {
          return {
            ...n,
            config: JSON.stringify({
              ...JSON.parse(n.config),
              max_web_searches_hard: 6,
              max_tool_result_chars: 12000,
            }),
          };
        }
        return n;
      }),
    },
    initialStepId: 'agent',
  },
};

/** A tool the account no longer has stays on the list, as not available, until it is turned off. */
export const UnavailableTool: Story = {
  args: {
    graph: {
      ...simpleAgent,
      nodes: simpleAgent.nodes.map(n =>
        n.nodeId === 'tools'
          ? {
              ...n,
              config: JSON.stringify({
                tools: ['web_search', 'create_ticket', 'retired_lookup'],
              }),
            }
          : n
      ),
    },
    initialStepId: 'agent',
  },
};

export const GraphView: Story = {
  args: { graph: simpleAgent, defaultView: 'graph' },
};
