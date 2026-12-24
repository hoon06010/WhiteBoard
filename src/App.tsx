import { useCallback, useEffect, useRef, useState } from 'react'
import { Tldraw, type Editor, type TLShape } from 'tldraw'
import { customShapeUtils } from './shapes'
import {
  AGENT_TASK_NODE_TYPE,
  CONCEPT_NODE_TYPE,
  type AgentTaskNodeShape,
  type CanvasDAG,
  type CanvasToolCall,
  type ConceptNodeShape,
  type PinpointAskRequestContext,
  type ToolTraceEntry,
} from './types/canvas'
import {
  createStickySpecNode,
  drawConceptNode,
  executeCanvasToolCall,
  updateTaskStatus,
} from './lib/canvasActions'
import {
  deserializeDAGToCanvas,
  resolveSpatialSteering,
  serializeCanvasToDAG,
} from './lib/dagSerializer'
import {
  fetchHealth,
  requestPinpointQnA,
  streamAgentRun,
  streamChalkTalk,
} from './lib/apiClient'
import { onPinpointAsk, onTaskAction } from './lib/canvasEvents'
import { seedInitialWhiteboard } from './lib/samplePresets'
import { TopCommandBar } from './components/TopCommandBar'
import { ChalkTalkDrawer } from './components/ChalkTalkDrawer'
import { PinpointAskPopover } from './components/PinpointAskPopover'
import { DagInspectorDrawer } from './components/DagInspectorDrawer'

function makeTrace(tool: CanvasToolCall['tool'], summary: string): ToolTraceEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    tool,
    summary,
    timestamp: new Date().toLocaleTimeString('ko-KR', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  }
}

export function App() {
  const editorRef = useRef<Editor | null>(null)
  const lassoModeRef = useRef(false)
  const autoZoomRef = useRef(false)
  const lastZoomExpandRef = useRef<boolean | null>(null)

  const [providerBadge, setProviderBadge] = useState('Local Engine')
  const [providerLabel, setProviderLabel] = useState('Connecting...')
  const [liveLLMEnabled, setLiveLLMEnabled] = useState(false)

  const [isChalkDrawerOpen, setIsChalkDrawerOpen] = useState(false)
  const [isChalkRunning, setIsChalkRunning] = useState(false)
  const [isDagOpen, setIsDagOpen] = useState(false)
  const [isAgentRunning, setIsAgentRunning] = useState(false)

  const [lassoAskMode, setLassoAskMode] = useState(false)
  const [autoSemanticZoom, setAutoSemanticZoom] = useState(false)

  const [pinpointContext, setPinpointContext] = useState<PinpointAskRequestContext | null>(null)
  const [isQnaLoading, setIsQnaLoading] = useState(false)

  const [dagSnapshot, setDagSnapshot] = useState<CanvasDAG | null>(null)
  const [steeringCount, setSteeringCount] = useState(0)
  const [toolTrace, setToolTrace] = useState<ToolTraceEntry[]>([])
  const [toast, setToast] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr))
    }, 3400)
  }, [])

  const appendTrace = useCallback((tool: CanvasToolCall['tool'], summary: string) => {
    setToolTrace((prev) => [makeTrace(tool, summary), ...prev].slice(0, 40))
  }, [])

  useEffect(() => {
    lassoModeRef.current = lassoAskMode
  }, [lassoAskMode])

  useEffect(() => {
    autoZoomRef.current = autoSemanticZoom
  }, [autoSemanticZoom])

  const refreshDagSnapshot = useCallback(() => {
    const editor = editorRef.current
    if (!editor) return
    const bindings = resolveSpatialSteering(editor, true)
    setSteeringCount(bindings.length)
    setDagSnapshot(serializeCanvasToDAG(editor))
  }, [])

  // Fetch backend LLM health info on mount
  useEffect(() => {
    fetchHealth()
      .then((info) => {
        setLiveLLMEnabled(info.live_llm_enabled)
        setProviderBadge(info.live_llm_enabled ? `${info.provider.toUpperCase()} Live` : 'Mock Engine')
        setProviderLabel(info.mode_label)
      })
      .catch(() => {
        setProviderBadge('Offline')
        setProviderLabel('백엔드 연결 대기 중')
      })
  }, [])

  // Handle in-shape Pinpoint Q&A requests
  useEffect(() => {
    return onPinpointAsk((detail) => {
      setPinpointContext(detail)
    })
  }, [])

  // Handle in-shape AgentTaskNode actions (rerun / simulate error / mark complete)
  useEffect(() => {
    return onTaskAction(async (detail) => {
      const editor = editorRef.current
      if (!editor) return

      if (detail.action === 'simulate-error') {
        updateTaskStatus(editor, {
          task_id: detail.taskId,
          status: 'error',
          summary: '수동 에러 시뮬레이션: Sticky Spec 제약 충돌로 인간 개입이 필요합니다.',
          code_preview: {
            test_log:
              '$ pytest -q tests/test_architecture.py\nFAILED test_output_shape: AssertionError [2, 16, 1024] != [2, 16, 512]',
          },
        })
        appendTrace('update_task_status', `${detail.taskId} -> error (개입 필요)`)
        showToast('AgentTaskNode가 에러(빨간색) 상태로 전환되며 볼 코드가 자동 펼쳐졌습니다.')
      } else if (detail.action === 'mark-complete') {
        updateTaskStatus(editor, {
          task_id: detail.taskId,
          status: 'completed',
          summary: '개입 확인 완료: 모든 shape assertion 및 테스트 통과.',
          code_preview: {
            test_log: '$ pytest -q tests/test_architecture.py\n3 passed in 0.03s',
          },
        })
        appendTrace('update_task_status', `${detail.taskId} -> completed`)
      } else if (detail.action === 'rerun') {
        const dag = serializeCanvasToDAG(editor)
        setIsAgentRunning(true)
        try {
          await streamAgentRun(
            { dag, force_task_id: detail.taskId },
            (call) => {
              const label = executeCanvasToolCall(editor, call)
              appendTrace(call.tool, label)
            },
          )
          refreshDagSnapshot()
          showToast('태스크 재실행이 완료되었습니다.')
        } catch (err) {
          showToast(`재실행 오류: ${err instanceof Error ? err.message : '알 수 없음'}`)
        } finally {
          setIsAgentRunning(false)
        }
      }
    })
  }, [appendTrace, refreshDagSnapshot, showToast])

  // Track canvas mounts, Spatial Steering updates, freehand Lasso-Ask strokes, & Auto Semantic Zoom
  const handleMount = useCallback(
    (editor: Editor) => {
      editorRef.current = editor
      seedInitialWhiteboard(editor)
      const initialBindings = resolveSpatialSteering(editor, true)
      setSteeringCount(initialBindings.length)
      setDagSnapshot(serializeCanvasToDAG(editor))

      let steeringTimer: number | null = null
      let pendingDrawIds = new Set<TLShape['id']>()

      // Handle document changes: Spatial Steering + Lasso-Ask stroke detection
      const unsubDoc = editor.store.listen(
        (entry) => {
          // Track newly created draw strokes while Lasso-Ask mode is ON
          if (lassoModeRef.current) {
            for (const record of Object.values(entry.changes.added)) {
              if (record.typeName === 'shape' && record.type === 'draw') {
                pendingDrawIds.add(record.id)
              }
            }
          }

          if (steeringTimer) window.clearTimeout(steeringTimer)
          steeringTimer = window.setTimeout(() => {
            const bindings = resolveSpatialSteering(editor, true)
            setSteeringCount(bindings.length)
          }, 180)
        },
        { scope: 'document', source: 'user' },
      )

      // Listen for pointer-up completion of freehand lasso circle on ConceptNode
      const handlePointerUp = () => {
        if (!lassoModeRef.current || pendingDrawIds.size === 0) return
        const ids = Array.from(pendingDrawIds)
        pendingDrawIds = new Set()

        window.setTimeout(() => {
          const concepts = editor
            .getCurrentPageShapes()
            .filter((s): s is ConceptNodeShape => s.type === CONCEPT_NODE_TYPE)

          for (const drawId of ids) {
            const drawBounds = editor.getShapePageBounds(drawId)
            if (!drawBounds) continue
            const cx = drawBounds.x + drawBounds.w / 2
            const cy = drawBounds.y + drawBounds.h / 2

            const hitConcept = concepts.find((c) => {
              const b = editor.getShapePageBounds(c.id)
              return b && cx >= b.x - 18 && cx <= b.maxX + 18 && cy >= b.y - 18 && cy <= b.maxY + 18
            })

            if (hitConcept) {
              const cb = editor.getShapePageBounds(hitConcept.id)!
              const relY = (cy - cb.y) / Math.max(1, cb.h)
              const targetExcerpt =
                relY < 0.42
                  ? `${hitConcept.props.title}: ${hitConcept.props.summary}`
                  : relY < 0.78
                    ? hitConcept.props.latex
                    : `텐서 차원 변화: ${hitConcept.props.tensorShape}`

              editor.deleteShapes([drawId])
              editor.setCurrentTool('select')
              setLassoAskMode(false)
              setPinpointContext({
                parentId: hitConcept.props.logicalId,
                parentTitle: hitConcept.props.title,
                parentSummary: hitConcept.props.summary,
                parentLatex: hitConcept.props.latex,
                parentTensorShape: hitConcept.props.tensorShape,
                targetExcerpt,
                triggerMode: 'lasso',
              })
              break
            }
          }
        }, 40)
      }

      window.addEventListener('pointerup', handlePointerUp)

      // Camera-aware Auto Semantic Zoom listener
      const unsubCamera = editor.store.listen(
        () => {
          if (!autoZoomRef.current) return
          const zoom = editor.getZoomLevel()
          let shouldExpand: boolean | null = null
          if (zoom >= 1.35) shouldExpand = true
          else if (zoom < 0.85) shouldExpand = false

          if (shouldExpand !== null && shouldExpand !== lastZoomExpandRef.current) {
            lastZoomExpandRef.current = shouldExpand
            const taskShapes = editor
              .getCurrentPageShapes()
              .filter((s): s is AgentTaskNodeShape => s.type === AGENT_TASK_NODE_TYPE)
            if (taskShapes.length > 0) {
              editor.run(
                () => {
                  for (const task of taskShapes) {
                    const nextH = shouldExpand
                      ? Math.max(430, task.props.expandedHeight)
                      : task.props.collapsedHeight
                    editor.updateShape<AgentTaskNodeShape>({
                      id: task.id,
                      type: AGENT_TASK_NODE_TYPE,
                      props: { expanded: shouldExpand, h: nextH },
                    })
                  }
                },
                { history: 'ignore' },
              )
            }
          }
        },
        { scope: 'session' },
      )

      return () => {
        if (steeringTimer) window.clearTimeout(steeringTimer)
        window.removeEventListener('pointerup', handlePointerUp)
        unsubDoc()
        unsubCamera()
      }
    },
    [],
  )

  const handleToggleLassoAsk = () => {
    const editor = editorRef.current
    const next = !lassoAskMode
    setLassoAskMode(next)
    if (editor) {
      editor.setCurrentTool(next ? 'draw' : 'select')
    }
    if (next) {
      showToast('동그라미 질문 모드 ON: ConceptNode 위의 궁금한 수식·영역에 동그라미를 그리세요.')
    }
  }

  const handleSubmitPaper = async (title: string, text: string) => {
    const editor = editorRef.current
    if (!editor) return
    setIsChalkRunning(true)

    // Place new paper graph below existing content to keep prior notes intact
    const bounds = editor.getCurrentPageBounds()
    const baseX = 80
    const baseY = bounds ? bounds.maxY + 120 : 120

    try {
      await streamChalkTalk(
        { title, text, base_x: baseX, base_y: baseY },
        (call) => {
          const summary = executeCanvasToolCall(editor, call)
          appendTrace(call.tool, summary)
        },
      )
      refreshDagSnapshot()
      requestAnimationFrame(() => {
        editor.zoomToFit({ animation: { duration: 420 } })
      })
      showToast(`"${title}" 자동 판서가 완료되었습니다.`)
    } catch (err) {
      showToast(`판서 실패: ${err instanceof Error ? err.message : '백엔드 연결 오류'}`)
    } finally {
      setIsChalkRunning(false)
    }
  }

  const handleSubmitPinpointQuestion = async (
    context: PinpointAskRequestContext,
    question: string,
  ) => {
    const editor = editorRef.current
    if (!editor) return
    setIsQnaLoading(true)
    try {
      const calls = await requestPinpointQnA(context, question)
      for (const call of calls) {
        const label = executeCanvasToolCall(editor, call)
        appendTrace(call.tool, label)
      }
      setPinpointContext(null)
      refreshDagSnapshot()
      showToast('점선으로 연결된 Q&A 보충 설명 카드가 생성되었습니다.')
    } catch (err) {
      showToast(`질문 처리 실패: ${err instanceof Error ? err.message : '알 수 없는 오류'}`)
    } finally {
      setIsQnaLoading(false)
    }
  }

  const handleRunAgent = async () => {
    const editor = editorRef.current
    if (!editor || isAgentRunning) return
    setIsAgentRunning(true)

    const dag = serializeCanvasToDAG(editor)
    setDagSnapshot(dag)

    const selectedShapes = editor.getSelectedShapes()
    const selectedConceptIds = selectedShapes
      .filter((s): s is ConceptNodeShape => s.type === CONCEPT_NODE_TYPE)
      .map((s) => s.props.logicalId)

    try {
      await streamAgentRun(
        {
          dag,
          selected_concept_ids:
            selectedConceptIds.length > 0 ? selectedConceptIds : undefined,
        },
        (call) => {
          const label = executeCanvasToolCall(editor, call)
          appendTrace(call.tool, label)
        },
      )
      refreshDagSnapshot()
      showToast('Agent 실행 완료! AgentTaskNode의 [볼 코드 펼치기]로 diff와 테스트를 확인하세요.')
    } catch (err) {
      showToast(`Agent 실행 실패: ${err instanceof Error ? err.message : '백엔드 오류'}`)
    } finally {
      setIsAgentRunning(false)
    }
  }

  const handleAddConcept = () => {
    const editor = editorRef.current
    if (!editor) return
    const vp = editor.getViewportPageBounds()
    const id = `concept_${Date.now().toString(36)}`
    drawConceptNode(editor, {
      id,
      title: 'RMSNorm Normalization',
      summary: '평균 제거 연산을 생략하고 Root Mean Square로 스케일을 정규화해 계산량을 줄입니다.',
      latex: '\\bar{a}_i = \\frac{a_i}{\\sqrt{\\frac{1}{n}\\sum_{j=1}^n a_j^2}} g_i',
      tensor_shape: '[B, T, D] -> [B, T, D]',
      step_badge: 'CONCEPT NEW',
      x: vp.x + vp.w / 2 - 196,
      y: vp.y + vp.h / 2 - 156,
    })
    appendTrace('draw_concept_node', `draw_concept_node("${id}", "RMSNorm Normalization")`)
    refreshDagSnapshot()
  }

  const handleAddSticky = () => {
    const editor = editorRef.current
    if (!editor) return
    const vp = editor.getViewportPageBounds()
    createStickySpecNode(editor, {
      instruction: '여기에 구조 변경 지시사항을 입력하세요 (예: Dynamic Top-2 Router 추가)',
      priority: 'high',
      x: vp.x + vp.w / 2 - 128,
      y: vp.y + vp.h / 2 - 96,
    })
    refreshDagSnapshot()
  }

  const handleImportDag = (dag: CanvasDAG) => {
    const editor = editorRef.current
    if (!editor) return
    deserializeDAGToCanvas(editor, dag)
    refreshDagSnapshot()
    showToast(`DAG JSON (${dag.nodes.length}개 노드, ${dag.edges.length}개 엣지) 복원 완료`)
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#f5f4ef]">
      <TopCommandBar
        providerBadge={providerBadge}
        liveLLMEnabled={liveLLMEnabled}
        isChalkDrawerOpen={isChalkDrawerOpen}
        onToggleChalkDrawer={() => setIsChalkDrawerOpen((v) => !v)}
        onAddConcept={handleAddConcept}
        onAddSticky={handleAddSticky}
        lassoAskMode={lassoAskMode}
        onToggleLassoAsk={handleToggleLassoAsk}
        autoSemanticZoom={autoSemanticZoom}
        onToggleAutoSemanticZoom={() => {
          const next = !autoSemanticZoom
          setAutoSemanticZoom(next)
          lastZoomExpandRef.current = null
          showToast(
            next
              ? 'Auto Semantic Zoom ON (1.35× 이상 확대 시 볼 코드 자동 펼침)'
              : 'Auto Semantic Zoom OFF (클릭으로 직접 펼치기/접기)',
          )
        }}
        isDagOpen={isDagOpen}
        onToggleDag={() => setIsDagOpen((v) => !v)}
        isAgentRunning={isAgentRunning}
        onRunAgent={handleRunAgent}
        onFitView={() => editorRef.current?.zoomToFit({ animation: { duration: 350 } })}
        steeringCount={steeringCount}
      />

      <ChalkTalkDrawer
        open={isChalkDrawerOpen}
        onClose={() => setIsChalkDrawerOpen(false)}
        onSubmitPaper={handleSubmitPaper}
        isRunning={isChalkRunning}
        toolTrace={toolTrace}
        providerLabel={providerLabel}
      />

      <DagInspectorDrawer
        open={isDagOpen}
        onClose={() => setIsDagOpen(false)}
        dag={dagSnapshot}
        onRefresh={refreshDagSnapshot}
        onImportDag={handleImportDag}
      />

      <PinpointAskPopover
        context={pinpointContext}
        onClose={() => setPinpointContext(null)}
        onSubmitQuestion={handleSubmitPinpointQuestion}
        isLoading={isQnaLoading}
      />

      {/* Non-intrusive live action toast */}
      {toast && (
        <div
          className="studio-chrome fixed bottom-16 left-1/2 z-[960] -translate-x-1/2 rounded-full px-4 py-1.5 text-[12px] font-medium text-[#1e1d1b]"
          role="status"
        >
          {toast}
        </div>
      )}

      {/* Active Lasso-Ask Hint */}
      {lassoAskMode && (
        <div className="pointer-events-none fixed top-[68px] left-1/2 z-[880] -translate-x-1/2 rounded-full border border-[#b45309] bg-[#fef3c7] px-3.5 py-1 text-[11.5px] font-semibold text-[#92400e] shadow-sm">
          동그라미/라쏘 모드: ConceptNode의 수식이나 영역 위에 원을 그리세요
        </div>
      )}

      <div className="h-full w-full">
        <Tldraw
          shapeUtils={customShapeUtils}
          components={{ StylePanel: null }}
          onMount={handleMount}
        />
      </div>
    </div>
  )
}

export default App
