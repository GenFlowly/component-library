import type { AgentGraph } from '../GraphEditorWidget/types';

export type SpecFormat = 'yaml' | 'json';

/** One problem with a spec, on its line when the server knows it. */
export interface SpecIssue {
  stepId?: string | null;
  field?: string | null;
  message: string;
  line?: number | null;
}

/** The agent as the server returns it from a valid spec; node ids are kept, new ones are "new-n". */
export interface SpecGraph {
  name: string;
  category?: string | null;
  maxIterations: number;
  /** The agent's name for the person's message; absent reads "Prompt". */
  inputName?: string | null;
  entryPoint: string;
  edges: string;
  nodes: { nodeId: string; nodeType: string; name: string; config: string }[];
}

export interface SpecCheck {
  valid: boolean;
  issues: SpecIssue[];
  /** The spec as the editor's graph, when it is valid. */
  graph?: SpecGraph | null;
}

export interface SpecRender {
  spec: string;
  /** The node each step id stands for ("<step>#tools" for a step's tool loop). */
  stepIds: Record<string, string>;
}

/** The web app's agent spec endpoints, as the Code view and Import / Export use them. */
export interface AgentSpecApi {
  /** The editor's agent, saved or not, as spec text (POST /agents/spec). */
  render: (
    graph: AgentGraph,
    category: string | undefined,
    format: SpecFormat
  ) => Promise<SpecRender>;
  /** Checks the text; a valid spec comes back as the graph (POST /agents/validate). */
  check: (
    spec: string,
    format: SpecFormat,
    stepIds: Record<string, string>
  ) => Promise<SpecCheck>;
  /** Downloads the saved agent's export (GET /agents/{id}/export); absent until it is saved. */
  exportFile?: (format: SpecFormat) => void;
  /** Imports a file as a new agent and opens it; resolves with the issues when it can't. */
  importFile: (file: File) => Promise<{ issues: SpecIssue[] } | void>;
}

/** The editor's graph for a valid spec: its own id and layout, the spec's steps and routes. */
export function graphFromSpec(
  current: AgentGraph,
  spec: SpecGraph
): AgentGraph {
  const { inputName: _previous, ...rest } = current;
  return {
    ...rest,
    ...(spec.inputName ? { inputName: spec.inputName } : {}),
    name: spec.name,
    maxIterations: spec.maxIterations,
    entryPoint: spec.entryPoint,
    edges: spec.edges,
    nodes: spec.nodes.map(n => ({
      nodeId: n.nodeId,
      nodeType: n.nodeType,
      name: n.name,
      config: n.config,
    })),
  };
}
