import React from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { fn } from '@storybook/test';
import AgentEditor from './AgentEditor';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';
import { HARNESS_OPENING, WORKING_RULES } from './workingRules';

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
        ],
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
    onCategoryChange: fn(),
    breadcrumbs: [
      { label: 'Agents' },
      { label: 'Conversation', onClick: fn() },
    ],
    category: 'CONVERSATION',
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

export const GraphView: Story = {
  args: { graph: simpleAgent, defaultView: 'graph' },
};
