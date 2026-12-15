import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import AgentEditor from './AgentEditor';
import { canonicalGraph } from './stepsModel';
import { AgentGraph, END_NODE_ID } from '../GraphEditorWidget/types';

jest.mock('../TextEditorWidget/TextEditor', () => ({
  __esModule: true,
  default: function MockTextEditor(props: any) {
    return (
      <textarea
        data-testid={props['data-testid']}
        value={props.value}
        readOnly={props.readOnly}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
          props.onChange(e.target.value)
        }
      />
    );
  },
}));

const agent = (): AgentGraph => ({
  graphId: 'g1',
  name: 'Agent-1-forked',
  isDefault: false,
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
  layout: JSON.stringify({
    positions: {
      mem: { x: 0, y: 0 },
      agent: { x: 320, y: 0 },
      tools: { x: 320, y: 200 },
      [END_NODE_ID]: { x: 640, y: 0 },
    },
  }),
  nodes: [
    { nodeId: 'mem', nodeType: 'MEMORY', name: 'Memory', config: '{}' },
    {
      nodeId: 'agent',
      nodeType: 'GENERATION',
      name: 'Agent',
      config: '{"instruction_id":"i1"}',
    },
    { nodeId: 'tools', nodeType: 'TOOL_EXECUTOR', name: 'Tools', config: '{}' },
  ],
});

const categories = [
  { value: 'CONVERSATION', label: 'Conversation' },
  { value: 'TITLE_CREATOR', label: 'Title creator' },
];

function renderEditor(
  props: Partial<React.ComponentProps<typeof AgentEditor>> = {}
) {
  const onSave = jest.fn();
  const utils = render(
    <AgentEditor
      graph={agent()}
      breadcrumbs={[
        { label: 'Agents' },
        { label: 'Conversation', onClick: jest.fn() },
      ]}
      category="CONVERSATION"
      categoryOptions={categories}
      onSave={onSave}
      {...props}
    />
  );
  return { ...utils, onSave };
}

/** Adds a second Memory step after Memory, from the Steps view. */
function addMemoryStep() {
  fireEvent.click(screen.getByTestId('agent-editor-steps-add-mem'));
  fireEvent.click(screen.getByTestId('agent-editor-steps-add-mem-MEMORY'));
}

describe('AgentEditor', () => {
  test('opens on the Steps view, with the header and the rail', () => {
    renderEditor();
    expect(screen.getByTestId('agent-editor-view-steps')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByTestId('agent-editor-steps')).toBeInTheDocument();
    expect(screen.getByTestId('agent-editor-bar')).toHaveTextContent(
      'AgentsConversationAgent-1-forked'
    );
    expect(screen.getByTestId('agent-editor-status')).toHaveTextContent(
      'Valid'
    );
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    expect(screen.getByTestId('agent-editor-import')).toBeDisabled();
    expect(screen.getByTestId('agent-editor-export')).toBeDisabled();
    expect(screen.getByTestId('agent-editor-name')).toHaveValue(
      'Agent-1-forked'
    );
    expect(screen.getByTestId('agent-editor-max-rounds')).toHaveValue(40);
    const help =
      'The model sees its round count and wraps up 3 rounds before the cap.';
    expect(screen.queryByText(help)).not.toBeInTheDocument();
    expect(
      screen.getByTestId('agent-editor-max-rounds-info-icon')
    ).toHaveAttribute('aria-label', help);
    expect(screen.getByTestId('agent-editor-tools-info-icon')).toHaveAttribute(
      'aria-label',
      'Tools aren’t a step. Turn them on inside any LLM Loop.'
    );
    expect(screen.getByTestId('agent-editor-palette-GENERATION')).toBeEnabled();
    expect(
      screen.getByTestId('agent-editor-palette-GENERATION')
    ).toHaveTextContent(/^LLM Loop/);
    expect(
      screen.getByTestId('agent-editor-palette-GENERATION-info-icon')
    ).toHaveAttribute(
      'aria-label',
      'Calls the model. When it asks for tools, runs them and calls it again, until it answers (at most Max rounds). Writes the response or values for later steps.'
    );
    expect(screen.getByTestId('agent-editor-palette-FOR_EACH')).toBeEnabled();
    expect(screen.getByTestId('agent-editor-palette-PARALLEL')).toBeEnabled();
    expect(screen.getByTestId('agent-editor-palette-LOOP')).toBeEnabled();
  });

  test('opens at a given step, expanded and scrolled into view', () => {
    const scrolled: HTMLElement[] = [];
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      scrolled.push(this);
    };
    try {
      renderEditor({ initialStepId: 'agent' });
      expect(
        screen.getByTestId('agent-editor-steps-toggle-agent')
      ).toHaveAttribute('aria-expanded', 'true');
      expect(
        screen.getByTestId('agent-editor-steps-toggle-mem')
      ).toHaveAttribute('aria-expanded', 'false');
      expect(scrolled.map(el => el.getAttribute('data-step-id'))).toEqual([
        'agent',
      ]);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  test('in Graph view a step drags onto the canvas, a flow step is click-only', () => {
    renderEditor();
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    expect(
      screen.getByTestId('agent-editor-palette-GENERATION')
    ).toHaveAttribute('draggable', 'true');
    ['FOR_EACH', 'PARALLEL', 'LOOP'].forEach(type =>
      expect(
        screen.getByTestId(`agent-editor-palette-${type}`)
      ).toHaveAttribute('draggable', 'false')
    );
  });

  test('Graph shows the canvas and Code says it is coming', () => {
    renderEditor();
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    expect(screen.getByTestId('agent-editor-graph')).toBeInTheDocument();
    expect(screen.getByTestId('graph-editor-node-mem')).toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-editor-graph-save')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('graph-editor-palette')
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-editor-view-code'));
    expect(screen.getByTestId('agent-editor-code')).toHaveTextContent(
      'Coming soon'
    );
  });

  test('switching Steps → Graph → Steps keeps every edit', () => {
    renderEditor();
    addMemoryStep();
    fireEvent.change(screen.getByTestId('agent-editor-max-rounds'), {
      target: { value: '12' },
    });

    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    expect(screen.getByTestId('graph-editor-node-new-1')).toHaveTextContent(
      'Memory 2'
    );
    // Edits in the Graph view: a step renamed in its settings, the agent renamed in the rail
    fireEvent.click(screen.getByTestId('graph-editor-node-agent'));
    fireEvent.change(screen.getByTestId('graph-editor-config-name'), {
      target: { value: 'Answer' },
    });
    fireEvent.change(screen.getByTestId('agent-editor-name'), {
      target: { value: 'Support agent' },
    });

    fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    expect(screen.getByTestId('agent-editor-steps-name-new-1')).toHaveValue(
      'Memory 2'
    );
    expect(
      screen.getByTestId('agent-editor-steps-step-agent')
    ).toHaveTextContent('Answer');
    expect(screen.getByTestId('agent-editor-name')).toHaveValue(
      'Support agent'
    );
    expect(screen.getByTestId('agent-editor-max-rounds')).toHaveValue(12);
    expect(screen.getByTestId('agent-editor-bar')).toHaveTextContent(
      'Support agent'
    );

    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    expect(screen.getByTestId('graph-editor-node-agent')).toHaveTextContent(
      'Answer'
    );
    expect(screen.getByTestId('graph-editor-node-new-1')).toBeInTheDocument();
  });

  test('reports the agent as edited so far: once at the start, then after each edit, before any save', () => {
    const onDraftChange = jest.fn();
    const { onSave } = renderEditor({ onDraftChange });
    expect(onDraftChange).toHaveBeenCalledTimes(1);
    expect(onDraftChange.mock.calls[0][0].graphId).toBe('g1');

    addMemoryStep();
    const drafted = onDraftChange.mock.calls.at(-1)[0];
    expect(drafted.nodes.map((n: { nodeId: string }) => n.nodeId)).toContain(
      'new-1'
    );
    expect(onSave).not.toHaveBeenCalled();
  });

  test('a renamed Start marks the agent changed and saves with its name, from either view', () => {
    const { onSave } = renderEditor();
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    const name = screen.getByTestId('agent-editor-steps-start-name');
    fireEvent.change(name, { target: { value: 'User question' } });
    fireEvent.blur(name);
    expect(screen.getByTestId('agent-editor-save')).toBeEnabled();
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    expect(screen.getByTestId('agent-editor-steps-start-name')).toHaveValue(
      'User question'
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    expect(onSave.mock.calls[0][0].inputName).toBe('User question');
  });

  test('Save from Steps sends the same payload the Graph view would', () => {
    const { onSave: stepsSave, unmount } = renderEditor();
    addMemoryStep();
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    expect(stepsSave).toHaveBeenCalledTimes(1);
    const stepsPayload = stepsSave.mock.calls[0][0];
    unmount();

    const { onSave: graphSave } = renderEditor();
    addMemoryStep();
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const graphPayload = graphSave.mock.calls[0][0];

    expect(graphPayload).toEqual(stepsPayload);
    expect(stepsPayload).toEqual(canonicalGraph(stepsPayload));
    expect(stepsPayload.graphId).toBe('g1');
    expect(JSON.parse(stepsPayload.edges).edges).toContainEqual({
      from: 'mem',
      to: 'new-1',
    });
    expect(JSON.parse(stepsPayload.edges).edges).toContainEqual({
      from: 'new-1',
      to: 'agent',
    });
  });

  test('an untouched agent is not dirty in either view; an edit is', () => {
    const onDirtyChange = jest.fn();
    renderEditor({ onDirtyChange });
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    fireEvent.click(screen.getByTestId('agent-editor-view-steps'));
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    expect(onDirtyChange).not.toHaveBeenCalledWith(true);
    addMemoryStep();
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    expect(screen.getByTestId('agent-editor-save')).toBeEnabled();
  });

  test('an invalid agent cannot be saved and lists what to fix', () => {
    renderEditor();
    fireEvent.change(screen.getByTestId('agent-editor-name'), {
      target: { value: ' ' },
    });
    expect(screen.getByTestId('agent-editor-status')).toHaveTextContent(
      '1 issue'
    );
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
    fireEvent.click(screen.getByTestId('agent-editor-status'));
    expect(screen.getByTestId('agent-editor-issues')).toHaveTextContent(
      'Agent name must not be blank.'
    );
  });

  test('a step from the rail is added at the end, in either view', () => {
    const { onSave } = renderEditor();
    fireEvent.click(screen.getByTestId('agent-editor-palette-GENERATION'));
    expect(screen.getByTestId('agent-editor-steps-name-new-1')).toHaveValue(
      'LLM Loop'
    );
    fireEvent.click(screen.getByTestId('agent-editor-view-graph'));
    fireEvent.click(screen.getByTestId('agent-editor-palette-MEMORY'));
    expect(screen.getByTestId('graph-editor-node-new-2')).toHaveTextContent(
      'Memory 2'
    );
    fireEvent.click(screen.getByTestId('agent-editor-save'));
    const routes = JSON.parse(onSave.mock.calls[0][0].edges)
      .conditional_edges[0].routes;
    expect(routes.none).toBe('new-1');
    expect(JSON.parse(onSave.mock.calls[0][0].edges).edges).toContainEqual({
      from: 'new-1',
      to: 'new-2',
    });
  });

  test('category changes go to the host', () => {
    const onCategoryChange = jest.fn();
    renderEditor({ onCategoryChange });
    fireEvent.change(screen.getByTestId('agent-editor-category'), {
      target: { value: 'TITLE_CREATOR' },
    });
    expect(onCategoryChange).toHaveBeenCalledWith('TITLE_CREATOR');
  });

  test('a new agent starts blank, with Add a step between Start and End', () => {
    renderEditor({ graph: null });
    expect(screen.getByTestId('agent-editor-name')).toHaveValue('New agent');
    expect(
      screen.getByTestId('agent-editor-steps-add-start')
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-editor-palette-GENERATION'));
    expect(
      screen.getByTestId('agent-editor-steps-step-new-1')
    ).toBeInTheDocument();
  });

  test('a read-only agent shows its steps with no way to change them', () => {
    renderEditor({ readOnly: true });
    expect(screen.queryByTestId('agent-editor-save')).not.toBeInTheDocument();
    expect(screen.queryByTestId('agent-editor-import')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('agent-editor-palette')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-editor-name')).toBeDisabled();
    expect(
      screen.getByTestId('agent-editor-steps-step-mem')
    ).toBeInTheDocument();
  });

  test('a server error is shown above the steps', () => {
    renderEditor({ errorMessage: 'Graph validation failed' });
    expect(screen.getByTestId('agent-editor-error')).toHaveTextContent(
      'Graph validation failed'
    );
  });

  test('a save keeps the open steps open', () => {
    const { rerender } = renderEditor();
    const toggle = (id: string) =>
      screen.getByTestId(`agent-editor-steps-toggle-${id}`);
    fireEvent.click(toggle('mem'));
    fireEvent.click(toggle('agent'));
    rerender(
      <AgentEditor
        graph={{ ...agent(), name: 'Saved' }}
        onSave={jest.fn()}
        category="CONVERSATION"
        categoryOptions={categories}
      />
    );
    expect(toggle('mem')).toHaveAttribute('aria-expanded', 'true');
    expect(toggle('agent')).toHaveAttribute('aria-expanded', 'true');
  });

  test('a new graph from the host resets the draft', () => {
    const { rerender } = renderEditor();
    addMemoryStep();
    const saved = { ...agent(), name: 'Saved' };
    rerender(
      <AgentEditor
        graph={saved}
        onSave={jest.fn()}
        category="CONVERSATION"
        categoryOptions={categories}
      />
    );
    expect(
      screen.queryByTestId('agent-editor-steps-step-new-1')
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('agent-editor-name')).toHaveValue('Saved');
    expect(screen.getByTestId('agent-editor-save')).toBeDisabled();
  });

  test('two runs compared take the place of the steps, and the bar closes them', () => {
    const onClose = jest.fn();
    const head = (id: string, name: string) => ({
      id,
      name,
      status: 'done' as const,
      statusText: 'Answered',
      when: 'now',
      facts: [],
      question: 'Q?',
      run: { events: [], isLive: false, answer: name },
    });
    renderEditor({
      compare: { runs: [head('a', 'Run 8'), head('b', 'Run 7')], onClose },
    });

    expect(screen.getByTestId('agent-editor-comparing')).toHaveTextContent(
      'Comparing Run 8 and Run 7'
    );
    expect(screen.getByTestId('agent-editor-compare')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-editor-steps')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('agent-editor-close-compare'));
    expect(onClose).toHaveBeenCalled();
  });

  describe('versioned', () => {
    const versioned = (
      props: Partial<React.ComponentProps<typeof AgentEditor>> = {}
    ) => {
      const onCommit = jest.fn();
      const onShowHistory = jest.fn();
      const utils = renderEditor({
        version: 3,
        onCommit,
        onShowHistory,
        ...props,
      });
      return { ...utils, onCommit, onShowHistory };
    };

    test('says the committed version, and Commit waits for a change', () => {
      versioned();
      expect(screen.getByTestId('agent-editor-version')).toHaveTextContent(
        'v3'
      );
      expect(screen.getByTestId('agent-editor-commit')).toBeDisabled();
      expect(screen.queryByTestId('agent-editor-save')).not.toBeInTheDocument();
    });

    test('an edit makes a draft, and Commit sends it with the message', () => {
      const { onCommit } = versioned();
      fireEvent.change(screen.getByTestId('agent-editor-name'), {
        target: { value: 'Renamed' },
      });
      expect(screen.getByTestId('agent-editor-version')).toHaveTextContent(
        'Draft · changes since v3'
      );

      fireEvent.click(screen.getByTestId('agent-editor-commit'));
      expect(screen.getByTestId('agent-editor-commit-panel')).toHaveTextContent(
        'Commit makes your draft v4, the version chats run.'
      );
      fireEvent.change(screen.getByTestId('agent-editor-commit-message'), {
        target: { value: '  Shorter name  ' },
      });
      fireEvent.click(screen.getByTestId('agent-editor-commit-confirm'));

      expect(onCommit).toHaveBeenCalledTimes(1);
      expect(onCommit.mock.calls[0][0].name).toBe('Renamed');
      expect(onCommit.mock.calls[0][1]).toBe('Shorter name');
    });

    test('Escape and Cancel close the message without committing', () => {
      const { onCommit } = versioned();
      fireEvent.change(screen.getByTestId('agent-editor-name'), {
        target: { value: 'Renamed' },
      });
      fireEvent.click(screen.getByTestId('agent-editor-commit'));
      fireEvent.keyDown(screen.getByTestId('agent-editor-commit-message'), {
        key: 'Escape',
      });
      expect(
        screen.queryByTestId('agent-editor-commit-panel')
      ).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('agent-editor-commit'));
      fireEvent.click(screen.getByTestId('agent-editor-commit-cancel'));
      expect(
        screen.queryByTestId('agent-editor-commit-panel')
      ).not.toBeInTheDocument();
      expect(onCommit).not.toHaveBeenCalled();
    });

    test('a saved draft opens in place of the committed agent, counted against it', () => {
      versioned({ draft: { ...agent(), name: 'From my draft' } });
      expect(screen.getByTestId('agent-editor-name')).toHaveValue(
        'From my draft'
      );
      expect(screen.getByTestId('agent-editor-version')).toHaveTextContent(
        'Draft · changes since v3'
      );
      expect(screen.getByTestId('agent-editor-commit')).toBeEnabled();
    });

    test('a draft that started from an older version says so; Commit still counts from the latest', () => {
      versioned({ draft: { ...agent(), name: 'Old draft' }, draftFrom: 2 });
      expect(screen.getByTestId('agent-editor-version')).toHaveTextContent(
        'Draft · changes since v2'
      );
      fireEvent.click(screen.getByTestId('agent-editor-commit'));
      expect(
        screen.getByText('Commit makes your draft v4, the version chats run.')
      ).toBeInTheDocument();
    });

    test('a change the editor doesn’t hold, the category, can be committed too', () => {
      versioned({ otherChanges: true });
      expect(screen.getByTestId('agent-editor-commit')).toBeEnabled();
    });

    test('the draft’s autosave says how it went', () => {
      const { rerender } = versioned({ draftStatus: 'saving' });
      expect(screen.getByTestId('agent-editor-draft-status')).toHaveTextContent(
        'Saving draft…'
      );
      rerender(
        <AgentEditor
          graph={agent()}
          onSave={jest.fn()}
          version={3}
          onCommit={jest.fn()}
          draftStatus="failed"
        />
      );
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Couldn’t save the draft'
      );
    });

    test('History opens the history', () => {
      const { onShowHistory } = versioned();
      fireEvent.click(screen.getByTestId('agent-editor-history'));
      expect(onShowHistory).toHaveBeenCalled();
    });

    test('History, Import and Export are in the More actions menu too, for a narrow bar', () => {
      const onImport = jest.fn();
      const onExport = jest.fn();
      const { onShowHistory } = versioned({ onImport, onExport });
      const open = () =>
        fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

      open();
      expect(
        screen.getAllByRole('menuitem').map(item => item.textContent)
      ).toEqual(['History', 'Import', 'Export']);
      fireEvent.click(screen.getByTestId('agent-editor-more-history'));
      expect(onShowHistory).toHaveBeenCalledTimes(1);
      open();
      fireEvent.click(screen.getByTestId('agent-editor-more-import'));
      expect(onImport).toHaveBeenCalledTimes(1);
      open();
      fireEvent.click(screen.getByTestId('agent-editor-more-export'));
      expect(onExport).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Agent-1-forked' })
      );
    });

    test('the menu leaves out what can’t be done', () => {
      versioned({ onShowHistory: undefined });
      expect(
        screen.queryByRole('button', { name: 'More actions' })
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('agent-editor-import')).toBeDisabled();
      expect(screen.getByTestId('agent-editor-commit')).toBeInTheDocument();
    });

    test('a committed graph from the host closes the message and starts over', () => {
      const { rerender } = versioned();
      fireEvent.change(screen.getByTestId('agent-editor-name'), {
        target: { value: 'Renamed' },
      });
      fireEvent.click(screen.getByTestId('agent-editor-commit'));
      rerender(
        <AgentEditor
          graph={{ ...agent(), name: 'Renamed' }}
          onSave={jest.fn()}
          version={4}
          onCommit={jest.fn()}
        />
      );
      expect(
        screen.queryByTestId('agent-editor-commit-panel')
      ).not.toBeInTheDocument();
      expect(screen.getByTestId('agent-editor-version')).toHaveTextContent(
        'v4'
      );
      expect(screen.getByTestId('agent-editor-commit')).toBeDisabled();
    });
  });
});
