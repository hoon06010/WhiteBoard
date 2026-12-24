import type { Editor, TLArrowBinding, TLArrowShape, TLShape } from 'tldraw'
import {
  AGENT_TASK_NODE_TYPE,
  CONCEPT_NODE_TYPE,
  QNA_BRANCH_NODE_TYPE,
  STICKY_SPEC_NODE_TYPE,
  type AgentTaskNodeProps,
  type AgentTaskNodeShape,
  type CanvasDAG,
  type CanvasDAGEdge,
  type CanvasDAGNode,
  type ConceptNodeProps,
  type ConceptNodeShape,
  type EdgeLineStyle,
  type QnABranchNodeProps,
  type QnABranchNodeShape,
  type SteeringBinding,
  type StickySpecNodeProps,
  type StickySpecNodeShape,
} from '../types/canvas'
import { connectNodes, stripShapePrefix, toTLShapeId } from './canvasActions'

const PROXIMITY_THRESHOLD_PX = 160

function boxDistance(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number },
): number {
  const dx = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w))
  const dy = Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h))
  return Math.hypot(dx, dy)
}

function getLogicalId(shape: TLShape): string {
  if (
    shape.type === CONCEPT_NODE_TYPE ||
    shape.type === QNA_BRANCH_NODE_TYPE ||
    shape.type === STICKY_SPEC_NODE_TYPE ||
    shape.type === AGENT_TASK_NODE_TYPE
  ) {
    return shape.props.logicalId || stripShapePrefix(shape.id)
  }
  return stripShapePrefix(shape.id)
}

/**
 * Resolves explicit arrow bindings and proximity links (<= 160px) between
 * StickySpecNodes and ConceptNodes. Updates StickySpecNode visual badges when changed.
 */
export function resolveSpatialSteering(
  editor: Editor,
  syncStickyBadges = true,
): SteeringBinding[] {
  const shapes = editor.getCurrentPageShapes()
  const concepts = shapes.filter(
    (s): s is ConceptNodeShape => s.type === CONCEPT_NODE_TYPE,
  )
  const stickies = shapes.filter(
    (s): s is StickySpecNodeShape => s.type === STICKY_SPEC_NODE_TYPE,
  )
  const arrows = shapes.filter((s): s is TLArrowShape => s.type === 'arrow')

  const conceptByTLId = new Map(concepts.map((c) => [c.id, c]))
  const stickyByTLId = new Map(stickies.map((s) => [s.id, s]))
  const conceptByLogical = new Map(concepts.map((c) => [getLogicalId(c), c]))
  const stickyByLogical = new Map(stickies.map((s) => [getLogicalId(s), s]))

  // 1. Direct arrow links take precedence
  const arrowLinkedStickyToConcept = new Map<string, ConceptNodeShape>()
  for (const arrow of arrows) {
    const bindings = editor.getBindingsFromShape<TLArrowBinding>(arrow.id, 'arrow')
    const startBinding = bindings.find((b) => b.props.terminal === 'start')
    const endBinding = bindings.find((b) => b.props.terminal === 'end')

    let cShape: ConceptNodeShape | undefined
    let sShape: StickySpecNodeShape | undefined

    if (startBinding && endBinding) {
      sShape = stickyByTLId.get(startBinding.toId) || stickyByTLId.get(endBinding.toId)
      cShape = conceptByTLId.get(startBinding.toId) || conceptByTLId.get(endBinding.toId)
    }

    if (!sShape || !cShape) {
      const metaFrom = String(arrow.meta?.fromLogicalId ?? '')
      const metaTo = String(arrow.meta?.toLogicalId ?? '')
      sShape = stickyByLogical.get(metaFrom) || stickyByLogical.get(metaTo)
      cShape = conceptByLogical.get(metaFrom) || conceptByLogical.get(metaTo)
    }

    if (sShape && cShape) {
      arrowLinkedStickyToConcept.set(sShape.id, cShape)
    }
  }

  const results: SteeringBinding[] = []
  const updatesToApply: Array<{
    id: StickySpecNodeShape['id']
    attachedToTitle: string
    linkMode: 'arrow' | 'proximity' | 'none'
  }> = []

  for (const sticky of stickies) {
    const arrowTarget = arrowLinkedStickyToConcept.get(sticky.id)
    let bestConcept: ConceptNodeShape | undefined = arrowTarget
    let linkMode: 'arrow' | 'proximity' | 'none' = arrowTarget ? 'arrow' : 'none'
    let distancePx = 0

    if (arrowTarget) {
      distancePx = Math.round(
        boxDistance(
          { x: sticky.x, y: sticky.y, w: sticky.props.w, h: sticky.props.h },
          {
            x: arrowTarget.x,
            y: arrowTarget.y,
            w: arrowTarget.props.w,
            h: arrowTarget.props.h,
          },
        ),
      )
    } else {
      let minDist = Infinity
      for (const concept of concepts) {
        const d = boxDistance(
          { x: sticky.x, y: sticky.y, w: sticky.props.w, h: sticky.props.h },
          { x: concept.x, y: concept.y, w: concept.props.w, h: concept.props.h },
        )
        if (d <= PROXIMITY_THRESHOLD_PX && d < minDist) {
          minDist = d
          bestConcept = concept
        }
      }
      if (bestConcept) {
        linkMode = 'proximity'
        distancePx = Math.round(minDist)
      }
    }

    const nextTitle = bestConcept ? bestConcept.props.title : ''
    if (
      syncStickyBadges &&
      (sticky.props.attachedToTitle !== nextTitle || sticky.props.linkMode !== linkMode)
    ) {
      updatesToApply.push({
        id: sticky.id,
        attachedToTitle: nextTitle,
        linkMode,
      })
    }

    if (bestConcept && linkMode !== 'none') {
      results.push({
        stickyId: getLogicalId(sticky),
        conceptId: getLogicalId(bestConcept),
        conceptTitle: bestConcept.props.title,
        instruction: sticky.props.instruction,
        priority: sticky.props.priority,
        linkMode,
        distancePx,
      })
    }
  }

  if (syncStickyBadges && updatesToApply.length > 0) {
    editor.run(
      () => {
        for (const u of updatesToApply) {
          editor.updateShape<StickySpecNodeShape>({
            id: u.id,
            type: STICKY_SPEC_NODE_TYPE,
            props: {
              attachedToTitle: u.attachedToTitle,
              linkMode: u.linkMode,
            },
          })
        }
      },
      { history: 'ignore' },
    )
  }

  return results
}

/**
 * Serializes all 4 custom nodes, directed edges, and Spatial Steering links into DAG JSON.
 */
export function serializeCanvasToDAG(editor: Editor): CanvasDAG {
  const shapes = editor.getCurrentPageShapes()
  const steeringBindings = resolveSpatialSteering(editor, false)

  const nodes: CanvasDAGNode[] = []
  const logicalByTLId = new Map<string, string>()

  for (const shape of shapes) {
    if (
      shape.type === CONCEPT_NODE_TYPE ||
      shape.type === QNA_BRANCH_NODE_TYPE ||
      shape.type === STICKY_SPEC_NODE_TYPE ||
      shape.type === AGENT_TASK_NODE_TYPE
    ) {
      const logical = getLogicalId(shape)
      logicalByTLId.set(shape.id, logical)
      nodes.push({
        id: logical,
        type: shape.type,
        x: Math.round(shape.x),
        y: Math.round(shape.y),
        props: { ...shape.props },
      })
    }
  }

  const edges: CanvasDAGEdge[] = []
  for (const shape of shapes) {
    if (shape.type !== 'arrow') continue
    const bindings = editor.getBindingsFromShape<TLArrowBinding>(shape.id, 'arrow')
    const startBinding = bindings.find((b) => b.props.terminal === 'start')
    const endBinding = bindings.find((b) => b.props.terminal === 'end')

    const fromId =
      (startBinding ? logicalByTLId.get(startBinding.toId) : undefined) ||
      (typeof shape.meta?.fromLogicalId === 'string' ? shape.meta.fromLogicalId : '')
    const toId =
      (endBinding ? logicalByTLId.get(endBinding.toId) : undefined) ||
      (typeof shape.meta?.toLogicalId === 'string' ? shape.meta.toLogicalId : '')

    if (!fromId || !toId) continue
    const edgeStyle: EdgeLineStyle =
      shape.props.dash === 'dashed' || shape.meta?.edgeStyle === 'dashed'
        ? 'dashed'
        : 'solid'
    const label = typeof shape.meta?.edgeLabel === 'string' ? shape.meta.edgeLabel : ''

    edges.push({
      id: stripShapePrefix(shape.id),
      fromId,
      toId,
      style: edgeStyle,
      label,
    })
  }

  return {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    nodes,
    edges,
    steeringBindings,
  }
}

/**
 * Deserializes a CanvasDAG JSON object onto the current page, replacing existing shapes cleanly.
 */
export function deserializeDAGToCanvas(editor: Editor, dag: CanvasDAG): void {
  if (!dag || !Array.isArray(dag.nodes) || !Array.isArray(dag.edges)) {
    throw new Error('유효하지 않은 DAG JSON 형식입니다 (nodes, edges 배열 필요).')
  }

  editor.run(() => {
    const existingIds = editor.getCurrentPageShapes().map((s) => s.id)
    if (existingIds.length > 0) {
      editor.deleteShapes(existingIds)
    }

    for (const node of dag.nodes) {
      const shapeId = toTLShapeId(node.id)
      if (node.type === CONCEPT_NODE_TYPE) {
        editor.createShape<ConceptNodeShape>({
          id: shapeId,
          type: CONCEPT_NODE_TYPE,
          x: node.x,
          y: node.y,
          props: { ...(node.props as ConceptNodeProps), logicalId: node.id },
        })
      } else if (node.type === QNA_BRANCH_NODE_TYPE) {
        editor.createShape<QnABranchNodeShape>({
          id: shapeId,
          type: QNA_BRANCH_NODE_TYPE,
          x: node.x,
          y: node.y,
          props: { ...(node.props as QnABranchNodeProps), logicalId: node.id },
        })
      } else if (node.type === STICKY_SPEC_NODE_TYPE) {
        editor.createShape<StickySpecNodeShape>({
          id: shapeId,
          type: STICKY_SPEC_NODE_TYPE,
          x: node.x,
          y: node.y,
          props: { ...(node.props as StickySpecNodeProps), logicalId: node.id },
        })
      } else if (node.type === AGENT_TASK_NODE_TYPE) {
        editor.createShape<AgentTaskNodeShape>({
          id: shapeId,
          type: AGENT_TASK_NODE_TYPE,
          x: node.x,
          y: node.y,
          props: { ...(node.props as AgentTaskNodeProps), logicalId: node.id },
        })
      }
    }

    for (const edge of dag.edges) {
      connectNodes(editor, {
        from_id: edge.fromId,
        to_id: edge.toId,
        style: edge.style,
        label: edge.label,
      })
    }
  })

  resolveSpatialSteering(editor, true)
  requestAnimationFrame(() => {
    editor.zoomToFit({ animation: { duration: 350 } })
  })
}
