import {
  createBindingId,
  createShapeId,
  toRichText,
  type Editor,
  type TLArrowBinding,
  type TLArrowShape,
  type TLShapeId,
} from 'tldraw'
import {
  AGENT_TASK_NODE_TYPE,
  CONCEPT_NODE_TYPE,
  QNA_BRANCH_NODE_TYPE,
  STICKY_SPEC_NODE_TYPE,
  type AgentTaskNodeShape,
  type AgentTaskStatus,
  type CanvasToolCall,
  type CodePreviewPayload,
  type ConceptNodeShape,
  type ConnectNodesArgs,
  type ConvertToAgentTaskArgs,
  type CreateQnABranchArgs,
  type DrawConceptNodeArgs,
  type QnABranchNodeShape,
  type StickyPriority,
  type StickySpecNodeShape,
  type UpdateTaskStatusArgs,
} from '../types/canvas'

export function toTLShapeId(logicalOrFullId: string): TLShapeId {
  if (logicalOrFullId.startsWith('shape:')) {
    return logicalOrFullId as TLShapeId
  }
  const safe = logicalOrFullId.replace(/[^a-zA-Z0-9_-]/g, '_')
  return createShapeId(safe)
}

export function stripShapePrefix(id: string): string {
  return id.startsWith('shape:') ? id.slice('shape:'.length) : id
}

function getAnchorCenter(editor: Editor, id: TLShapeId): { x: number; y: number } {
  const bounds = editor.getShapePageBounds(id)
  if (bounds) {
    return { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2 }
  }
  return { x: 0, y: 0 }
}

/**
 * Draw or update a ConceptNode on the tldraw canvas.
 */
export function drawConceptNode(editor: Editor, args: DrawConceptNodeArgs): TLShapeId {
  const shapeId = toTLShapeId(args.id)
  const existing = editor.getShape(shapeId)

  const props = {
    logicalId: stripShapePrefix(args.id),
    title: args.title || 'Untitled Concept',
    summary: args.summary ?? '논문 아키텍처 핵심 단계',
    latex: args.latex || '',
    tensorShape: args.tensor_shape || '[B, T, D] -> [B, T, D]',
    stepBadge: args.step_badge ?? 'CONCEPT',
    w: 436,
    h: 318,
  }

  if (existing && existing.type === CONCEPT_NODE_TYPE) {
    editor.updateShape<ConceptNodeShape>({
      id: shapeId,
      type: CONCEPT_NODE_TYPE,
      x: args.x,
      y: args.y,
      props,
    })
  } else {
    editor.createShape<ConceptNodeShape>({
      id: shapeId,
      type: CONCEPT_NODE_TYPE,
      x: args.x,
      y: args.y,
      props,
    })
  }
  return shapeId
}

/**
 * Connect two nodes using a bound tldraw arrow ('solid' or 'dashed').
 */
export function connectNodes(editor: Editor, args: ConnectNodesArgs): TLShapeId | null {
  const fromShapeId = toTLShapeId(args.from_id)
  const toShapeId = toTLShapeId(args.to_id)
  const fromShape = editor.getShape(fromShapeId)
  const toShape = editor.getShape(toShapeId)
  if (!fromShape || !toShape) {
    return null
  }

  const fromLogical = stripShapePrefix(args.from_id)
  const toLogical = stripShapePrefix(args.to_id)
  const arrowKey = `edge_${fromLogical}__${toLogical}__${args.style}`.replace(/[^a-zA-Z0-9_-]/g, '_')
  const arrowId = createShapeId(arrowKey)

  if (editor.getShape(arrowId)) {
    return arrowId
  }

  const fromCenter = getAnchorCenter(editor, fromShapeId)
  const toCenter = getAnchorCenter(editor, toShapeId)

  // Check if any intermediate node lies between source and target horizontally/vertically
  const minX = Math.min(fromCenter.x, toCenter.x)
  const maxX = Math.max(fromCenter.x, toCenter.x)
  const minY = Math.min(fromCenter.y, toCenter.y) - 90
  const maxY = Math.max(fromCenter.y, toCenter.y) + 90
  const hasBlocker = editor.getCurrentPageShapes().some((s) => {
    if (s.type === 'arrow' || s.id === fromShapeId || s.id === toShapeId) return false
    const b = editor.getShapePageBounds(s.id)
    if (!b) return false
    const bcx = b.x + b.w / 2
    const bcy = b.y + b.h / 2
    return bcx > minX + 120 && bcx < maxX - 120 && bcy >= minY && bcy <= maxY
  })
  const arrowBend = hasBlocker
    ? toCenter.x >= fromCenter.x
      ? -135
      : 135
    : 0

  const arrowColor = args.style === 'dashed' ? 'orange' : 'black'

  editor.createShape<TLArrowShape>({
    id: arrowId,
    type: 'arrow',
    x: fromCenter.x,
    y: fromCenter.y,
    props: {
      kind: 'arc',
      color: arrowColor,
      labelColor: arrowColor,
      dash: args.style === 'dashed' ? 'dashed' : 'solid',
      size: 's',
      arrowheadStart: 'none',
      arrowheadEnd: 'arrow',
      start: { x: 0, y: 0 },
      end: {
        x: toCenter.x - fromCenter.x,
        y: toCenter.y - fromCenter.y,
      },
      bend: arrowBend,
      richText: toRichText(args.label ?? ''),
    },
    meta: {
      edgeStyle: args.style,
      fromLogicalId: fromLogical,
      toLogicalId: toLogical,
      edgeLabel: args.label ?? '',
    },
  })

  const startBindingId = createBindingId(`${arrowKey}_start`)
  const endBindingId = createBindingId(`${arrowKey}_end`)

  editor.createBindings<TLArrowBinding>([
    {
      id: startBindingId,
      type: 'arrow',
      fromId: arrowId,
      toId: fromShapeId,
      props: {
        terminal: 'start',
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
        snap: 'none',
      },
    },
    {
      id: endBindingId,
      type: 'arrow',
      fromId: arrowId,
      toId: toShapeId,
      props: {
        terminal: 'end',
        normalizedAnchor: { x: 0.5, y: 0.5 },
        isExact: false,
        isPrecise: false,
        snap: 'none',
      },
    },
  ])

  return arrowId
}

/**
 * Create a collapsible QnABranchNode offset below/right of its parent ConceptNode
 * and link it automatically with a dashed arrow.
 */
export function createQnABranch(
  editor: Editor,
  args: CreateQnABranchArgs,
  explicitId?: string,
): TLShapeId | null {
  const parentShapeId = toTLShapeId(args.parent_id)
  const parentBounds = editor.getShapePageBounds(parentShapeId)
  if (!parentBounds) return null

  const parentLogical = stripShapePrefix(args.parent_id)
  const existingSiblings = editor
    .getCurrentPageShapes()
    .filter(
      (s): s is QnABranchNodeShape =>
        s.type === QNA_BRANCH_NODE_TYPE && s.props.parentId === parentLogical,
    )

  const offsetIdx = existingSiblings.length
  const logicalId = explicitId || `qna_${parentLogical}_${Date.now().toString(36)}`
  const shapeId = toTLShapeId(logicalId)

  const targetX = parentBounds.x + 28 + offsetIdx * 352
  const targetY = parentBounds.y + parentBounds.h + 72

  editor.createShape<QnABranchNodeShape>({
    id: shapeId,
    type: QNA_BRANCH_NODE_TYPE,
    x: targetX,
    y: targetY,
    props: {
      logicalId,
      parentId: parentLogical,
      targetExcerpt: args.target_excerpt || '',
      question: args.question,
      explanation: args.explanation,
      exampleLatex: args.example_latex ?? '',
      collapsed: false,
      expandedHeight: 300,
      w: 332,
      h: 300,
    },
  })

  connectNodes(editor, {
    from_id: parentLogical,
    to_id: logicalId,
    style: 'dashed',
    label: 'Q&A',
  })

  return shapeId
}

/**
 * Helper for creating an editable StickySpecNode on the canvas.
 */
export function createStickySpecNode(
  editor: Editor,
  opts: {
    id?: string
    instruction: string
    priority?: StickyPriority
    x: number
    y: number
    attachToConceptId?: string
  },
): TLShapeId {
  const logicalId = opts.id || `sticky_${Date.now().toString(36)}_${Math.floor(Math.random() * 100)}`
  const shapeId = toTLShapeId(logicalId)

  editor.createShape<StickySpecNodeShape>({
    id: shapeId,
    type: STICKY_SPEC_NODE_TYPE,
    x: opts.x,
    y: opts.y,
    props: {
      logicalId,
      instruction: opts.instruction,
      priority: opts.priority ?? 'high',
      attachedToTitle: '',
      linkMode: 'none',
      w: 256,
      h: 192,
    },
  })

  if (opts.attachToConceptId) {
    connectNodes(editor, {
      from_id: logicalId,
      to_id: opts.attachToConceptId,
      style: 'dashed',
      label: '제약',
    })
  }

  return shapeId
}

/**
 * Convert ConceptNode(s) + attached StickySpecNode(s) into a pending AgentTaskNode.
 */
export function convertToAgentTask(editor: Editor, args: ConvertToAgentTaskArgs): TLShapeId {
  const conceptIds = args.concept_node_ids.map(stripShapePrefix)
  const stickyIds = args.sticky_spec_ids.map(stripShapePrefix)

  const conceptShapes = conceptIds
    .map((cid) => editor.getShape(toTLShapeId(cid)))
    .filter((s): s is ConceptNodeShape => !!s && s.type === CONCEPT_NODE_TYPE)

  const stickyShapes = stickyIds
    .map((sid) => editor.getShape(toTLShapeId(sid)))
    .filter((s): s is StickySpecNodeShape => !!s && s.type === STICKY_SPEC_NODE_TYPE)

  const taskLogicalId =
    args.task_id || `task_${conceptIds[0] || 'graph'}_${Date.now().toString(36)}`
  const taskShapeId = toTLShapeId(taskLogicalId)

  // Position cleanly to the right of the rightmost concept node
  let anchorX = 960
  let anchorY = 120
  if (conceptShapes.length > 0) {
    const rightMost = conceptShapes.reduce((acc, cur) =>
      cur.x + cur.props.w > acc.x + acc.props.w ? cur : acc,
    )
    anchorX = rightMost.x + rightMost.props.w + 96
    anchorY = rightMost.y
  }

  const existingTaskCount = editor
    .getCurrentPageShapes()
    .filter((s) => s.type === AGENT_TASK_NODE_TYPE && s.id !== taskShapeId).length

  if (!editor.getShape(taskShapeId) && existingTaskCount > 0) {
    anchorY += (existingTaskCount % 3) * 238
  }

  const title =
    args.title ||
    (conceptShapes.length > 0
      ? `Build: ${conceptShapes.map((c) => c.props.title).join(' + ')}`
      : 'Agent Architecture Task')

  const appliedSpecsPreview = stickyShapes
    .map((s) => s.props.instruction.trim())
    .filter(Boolean)
    .join(' || ')

  const props = {
    logicalId: stripShapePrefix(taskLogicalId),
    title,
    status: 'pending' as AgentTaskStatus,
    summary:
      stickyShapes.length > 0
        ? `최우선 제약 ${stickyShapes.length}건을 반영해 구현 태스크를 큐에 등록했습니다.`
        : '연결된 아키텍처 그래프를 실행 가능한 코드 태스크로 변환했습니다.',
    ioSignature:
      conceptShapes.length > 0
        ? `forward(x: ${conceptShapes[0].props.tensorShape.split('->')[0].trim()}) -> Tensor`
        : 'def forward(x: Tensor) -> Tensor',
    sourceConceptIds: conceptIds,
    appliedSpecIds: stickyIds,
    appliedSpecsPreview,
    codeDiff: '',
    testLog: '',
    hiddenImplSummary: '보일러플레이트 숨김 대기 중',
    expanded: false,
    collapsedHeight: 214,
    expandedHeight: 472,
    w: 422,
    h: 214,
  }

  const existing = editor.getShape(taskShapeId)
  if (existing && existing.type === AGENT_TASK_NODE_TYPE) {
    editor.updateShape<AgentTaskNodeShape>({
      id: taskShapeId,
      type: AGENT_TASK_NODE_TYPE,
      props,
    })
  } else {
    editor.createShape<AgentTaskNodeShape>({
      id: taskShapeId,
      type: AGENT_TASK_NODE_TYPE,
      x: anchorX,
      y: anchorY,
      props,
    })
  }

  const conceptIdSet = new Set(conceptShapes.map((c) => c.props.logicalId))
  const conceptTLIdToLogical = new Map(conceptShapes.map((c) => [c.id, c.props.logicalId]))
  const hasOutgoingInternalSolid = new Set<string>()

  for (const s of editor.getCurrentPageShapes()) {
    if (s.type !== 'arrow') continue
    const isDashed = s.props.dash === 'dashed' || s.meta?.edgeStyle === 'dashed'
    if (isDashed) continue

    const bindings = editor.getBindingsFromShape<TLArrowBinding>(s.id, 'arrow')
    const startBinding = bindings.find((b) => b.props.terminal === 'start')
    const endBinding = bindings.find((b) => b.props.terminal === 'end')

    const fromLogical =
      (startBinding ? conceptTLIdToLogical.get(startBinding.toId) : undefined) ||
      (typeof s.meta?.fromLogicalId === 'string' ? s.meta.fromLogicalId : '')
    const toLogical =
      (endBinding ? conceptTLIdToLogical.get(endBinding.toId) : undefined) ||
      (typeof s.meta?.toLogicalId === 'string' ? s.meta.toLogicalId : '')

    if (
      fromLogical &&
      toLogical &&
      fromLogical !== toLogical &&
      conceptIdSet.has(fromLogical) &&
      conceptIdSet.has(toLogical)
    ) {
      hasOutgoingInternalSolid.add(fromLogical)
    }
  }

  const sinkConcepts = conceptShapes.filter(
    (c) => !hasOutgoingInternalSolid.has(c.props.logicalId),
  )
  const connectTargets = sinkConcepts.length > 0 ? sinkConcepts : conceptShapes

  for (const concept of connectTargets) {
    connectNodes(editor, {
      from_id: concept.props.logicalId,
      to_id: stripShapePrefix(taskLogicalId),
      style: 'solid',
      label: 'task',
    })
  }

  return taskShapeId
}

/**
 * Update status color, summary, and Semantic Zoom code preview on an AgentTaskNode.
 */
export function updateTaskStatus(editor: Editor, args: UpdateTaskStatusArgs): void {
  const shapeId = toTLShapeId(args.task_id)
  const existing = editor.getShape(shapeId)
  if (!existing || existing.type !== AGENT_TASK_NODE_TYPE) return

  const previewObj: CodePreviewPayload =
    typeof args.code_preview === 'string'
      ? { code_diff: args.code_preview }
      : args.code_preview ?? {}

  const shouldAutoExpand = args.status === 'error'
  const nextExpanded = shouldAutoExpand ? true : existing.props.expanded
  const nextH = nextExpanded
    ? Math.max(430, existing.props.expandedHeight)
    : existing.props.collapsedHeight

  editor.updateShape<AgentTaskNodeShape>({
    id: shapeId,
    type: AGENT_TASK_NODE_TYPE,
    props: {
      status: args.status,
      summary: args.summary,
      ...(previewObj.io_signature ? { ioSignature: previewObj.io_signature } : {}),
      ...(previewObj.code_diff !== undefined ? { codeDiff: previewObj.code_diff } : {}),
      ...(previewObj.test_log !== undefined ? { testLog: previewObj.test_log } : {}),
      ...(previewObj.hidden_impl_summary
        ? { hiddenImplSummary: previewObj.hidden_impl_summary }
        : {}),
      expanded: nextExpanded,
      h: nextH,
    },
  })
}

/**
 * Execute any of the 5 Canvas Action Schema tool calls against the live editor.
 */
export function executeCanvasToolCall(editor: Editor, call: CanvasToolCall): string {
  switch (call.tool) {
    case 'draw_concept_node':
      drawConceptNode(editor, call.args)
      return `draw_concept_node("${call.args.id}", "${call.args.title}")`
    case 'connect_nodes':
      connectNodes(editor, call.args)
      return `connect_nodes("${call.args.from_id}" -> "${call.args.to_id}", ${call.args.style})`
    case 'create_qna_branch':
      createQnABranch(editor, call.args)
      return `create_qna_branch(parent="${call.args.parent_id}", excerpt="${call.args.target_excerpt.slice(0, 22)}")`
    case 'convert_to_agent_task':
      convertToAgentTask(editor, call.args)
      return `convert_to_agent_task(concepts=${call.args.concept_node_ids.length}, specs=${call.args.sticky_spec_ids.length})`
    case 'update_task_status':
      updateTaskStatus(editor, call.args)
      return `update_task_status("${call.args.task_id}" -> ${call.args.status})`
  }
}
