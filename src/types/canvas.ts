import type { TLBaseShape } from '@tldraw/tlschema'

// ---------------------------------------------------------------------------
// 1. Custom Node Type Constants & Status Enums
// ---------------------------------------------------------------------------

export const CONCEPT_NODE_TYPE = 'concept-node' as const
export const QNA_BRANCH_NODE_TYPE = 'qna-branch-node' as const
export const STICKY_SPEC_NODE_TYPE = 'sticky-spec-node' as const
export const AGENT_TASK_NODE_TYPE = 'agent-task-node' as const

export type WhiteboardNodeType =
  | typeof CONCEPT_NODE_TYPE
  | typeof QNA_BRANCH_NODE_TYPE
  | typeof STICKY_SPEC_NODE_TYPE
  | typeof AGENT_TASK_NODE_TYPE

export type AgentTaskStatus = 'pending' | 'running' | 'completed' | 'error'
export type StickyPriority = 'high' | 'normal'
export type SteeringLinkMode = 'arrow' | 'proximity' | 'none'
export type EdgeLineStyle = 'solid' | 'dashed'

// ---------------------------------------------------------------------------
// 2. Custom Shape Props (strictly JSON-serializable for tldraw RecordProps)
// ---------------------------------------------------------------------------

export interface ConceptNodeProps {
  logicalId: string
  title: string
  summary: string
  latex: string
  tensorShape: string
  stepBadge: string
  w: number
  h: number
}

export interface QnABranchNodeProps {
  logicalId: string
  parentId: string
  targetExcerpt: string
  question: string
  explanation: string
  exampleLatex: string
  collapsed: boolean
  expandedHeight: number
  w: number
  h: number
}

export interface StickySpecNodeProps {
  logicalId: string
  instruction: string
  priority: StickyPriority
  attachedToTitle: string
  linkMode: SteeringLinkMode
  w: number
  h: number
}

export interface AgentTaskNodeProps {
  logicalId: string
  title: string
  status: AgentTaskStatus
  summary: string
  ioSignature: string
  sourceConceptIds: string[]
  appliedSpecIds: string[]
  appliedSpecsPreview: string
  codeDiff: string
  testLog: string
  hiddenImplSummary: string
  expanded: boolean
  collapsedHeight: number
  expandedHeight: number
  w: number
  h: number
}

// ---------------------------------------------------------------------------
// 3. tldraw Shape Type Aliases & @tldraw/tlschema Augmentation
// ---------------------------------------------------------------------------

export type ConceptNodeShape = TLBaseShape<typeof CONCEPT_NODE_TYPE, ConceptNodeProps>
export type QnABranchNodeShape = TLBaseShape<typeof QNA_BRANCH_NODE_TYPE, QnABranchNodeProps>
export type StickySpecNodeShape = TLBaseShape<typeof STICKY_SPEC_NODE_TYPE, StickySpecNodeProps>
export type AgentTaskNodeShape = TLBaseShape<typeof AGENT_TASK_NODE_TYPE, AgentTaskNodeProps>

export type WhiteboardShape =
  | ConceptNodeShape
  | QnABranchNodeShape
  | StickySpecNodeShape
  | AgentTaskNodeShape

declare module '@tldraw/tlschema' {
  export interface TLGlobalShapePropsMap {
    'concept-node': ConceptNodeProps
    'qna-branch-node': QnABranchNodeProps
    'sticky-spec-node': StickySpecNodeProps
    'agent-task-node': AgentTaskNodeProps
  }
}

// ---------------------------------------------------------------------------
// 4. DAG Graph Serialization & Spatial Steering Types
// ---------------------------------------------------------------------------

export interface SteeringBinding {
  stickyId: string
  conceptId: string
  conceptTitle: string
  instruction: string
  priority: StickyPriority
  linkMode: Exclude<SteeringLinkMode, 'none'>
  distancePx: number
}

export interface CanvasDAGNode {
  id: string
  type: WhiteboardNodeType
  x: number
  y: number
  props:
    | ConceptNodeProps
    | QnABranchNodeProps
    | StickySpecNodeProps
    | AgentTaskNodeProps
}

export interface CanvasDAGEdge {
  id: string
  fromId: string
  toId: string
  style: EdgeLineStyle
  label: string
}

export interface CanvasDAG {
  version: '1.0'
  exportedAt: string
  nodes: CanvasDAGNode[]
  edges: CanvasDAGEdge[]
  steeringBindings: SteeringBinding[]
}

// ---------------------------------------------------------------------------
// 5. Agent Toolset — Canvas Action Schema (5 Function-Calling Tools)
// ---------------------------------------------------------------------------

export interface DrawConceptNodeArgs {
  id: string
  title: string
  latex: string
  tensor_shape: string
  x: number
  y: number
  summary?: string
  step_badge?: string
}

export interface ConnectNodesArgs {
  from_id: string
  to_id: string
  style: EdgeLineStyle
  label?: string
}

export interface CreateQnABranchArgs {
  parent_id: string
  target_excerpt: string
  question: string
  explanation: string
  example_latex?: string
}

export interface ConvertToAgentTaskArgs {
  concept_node_ids: string[]
  sticky_spec_ids: string[]
  task_id?: string
  title?: string
}

export interface CodePreviewPayload {
  io_signature?: string
  code_diff?: string
  test_log?: string
  hidden_impl_summary?: string
}

export interface UpdateTaskStatusArgs {
  task_id: string
  status: AgentTaskStatus
  summary: string
  code_preview?: CodePreviewPayload | string
}

export type CanvasToolCall =
  | { tool: 'draw_concept_node'; args: DrawConceptNodeArgs }
  | { tool: 'connect_nodes'; args: ConnectNodesArgs }
  | { tool: 'create_qna_branch'; args: CreateQnABranchArgs }
  | { tool: 'convert_to_agent_task'; args: ConvertToAgentTaskArgs }
  | { tool: 'update_task_status'; args: UpdateTaskStatusArgs }

// ---------------------------------------------------------------------------
// 6. API & UI Request Context Types
// ---------------------------------------------------------------------------

export interface PinpointAskRequestContext {
  parentId: string
  parentTitle: string
  parentSummary: string
  parentLatex: string
  parentTensorShape: string
  targetExcerpt: string
  triggerMode: 'selection' | 'zone' | 'lasso'
}

export interface HealthResponse {
  status: string
  provider: string
  model: string
  live_llm_enabled: boolean
  mode_label: string
}

export interface ToolTraceEntry {
  id: string
  tool: CanvasToolCall['tool']
  summary: string
  timestamp: string
}
