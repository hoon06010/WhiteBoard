import { BaseBoxShapeUtil, HTMLContainer, T, type RecordProps } from 'tldraw'
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Terminal,
} from 'lucide-react'
import {
  AGENT_TASK_NODE_TYPE,
  type AgentTaskNodeShape,
  type AgentTaskStatus,
} from '../types/canvas'
import { emitTaskAction } from '../lib/canvasEvents'

const STATUS_META: Record<
  AgentTaskStatus,
  {
    label: string
    accent: string
    softBg: string
    border: string
    text: string
  }
> = {
  pending: {
    label: '대기 (Pending)',
    accent: '#64748b',
    softBg: '#f1f5f9',
    border: '#cbd5e1',
    text: '#334155',
  },
  running: {
    label: '실행 중 (Running)',
    accent: '#2563eb',
    softBg: '#eff6ff',
    border: '#93c5fd',
    text: '#1d4ed8',
  },
  completed: {
    label: '완료 (Completed)',
    accent: '#15803d',
    softBg: '#f0fdf4',
    border: '#86efac',
    text: '#166534',
  },
  error: {
    label: '개입 필요 (Error)',
    accent: '#dc2626',
    softBg: '#fef2f2',
    border: '#fca5a5',
    text: '#991b1b',
  },
}

export class AgentTaskNodeUtil extends BaseBoxShapeUtil<AgentTaskNodeShape> {
  static override type = AGENT_TASK_NODE_TYPE

  static override props: RecordProps<AgentTaskNodeShape> = {
    logicalId: T.string,
    title: T.string,
    status: T.literalEnum('pending', 'running', 'completed', 'error'),
    summary: T.string,
    ioSignature: T.string,
    sourceConceptIds: T.arrayOf(T.string),
    appliedSpecIds: T.arrayOf(T.string),
    appliedSpecsPreview: T.string,
    codeDiff: T.string,
    testLog: T.string,
    hiddenImplSummary: T.string,
    expanded: T.boolean,
    collapsedHeight: T.number,
    expandedHeight: T.number,
    w: T.number,
    h: T.number,
  }

  override getDefaultProps(): AgentTaskNodeShape['props'] {
    return {
      logicalId: 'task_default',
      title: 'Attention Layer Implementation',
      status: 'pending',
      summary: 'Run Agent를 실행하면 연결된 Concept과 Sticky Spec을 반영한 코드와 테스트가 생성됩니다.',
      ioSignature: 'def forward(x: Tensor[B, T, D]) -> Tensor[B, T, D]',
      sourceConceptIds: [],
      appliedSpecIds: [],
      appliedSpecsPreview: '',
      codeDiff: '',
      testLog: '',
      hiddenImplSummary: '검증 통과 보일러플레이트(CUDA cast, dropout seed, shape guard) 42줄 숨김',
      expanded: false,
      collapsedHeight: 204,
      expandedHeight: 468,
      w: 416,
      h: 204,
    }
  }

  override getIndicatorPath(shape: AgentTaskNodeShape): Path2D {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 14)
    return path
  }

  override component(shape: AgentTaskNodeShape) {
    const {
      logicalId,
      title,
      status,
      summary,
      ioSignature,
      appliedSpecsPreview,
      codeDiff,
      testLog,
      hiddenImplSummary,
      expanded,
      collapsedHeight,
      expandedHeight,
      w,
      h,
    } = shape.props

    const meta = STATUS_META[status]

    const toggleExpand = () => {
      const nextExpanded = !expanded
      const nextH = nextExpanded
        ? Math.max(420, expandedHeight || 468)
        : Math.max(196, collapsedHeight || 204)
      this.editor.updateShape<AgentTaskNodeShape>({
        id: shape.id,
        type: AGENT_TASK_NODE_TYPE,
        props: { expanded: nextExpanded, h: nextH },
      })
    }

    const specItems = appliedSpecsPreview
      ? appliedSpecsPreview.split('||').map((s) => s.trim()).filter(Boolean)
      : []

    return (
      <HTMLContainer
        style={{
          width: w,
          height: h,
          pointerEvents: 'all',
        }}
      >
        <div
          className="node-task-surface flex h-full w-full flex-col overflow-hidden rounded-[14px] text-[#0f172a]"
          style={{ borderColor: meta.border }}
        >
          {/* Status Top Band */}
          <div
            className="flex items-center justify-between border-b px-3.5 py-2"
            style={{ backgroundColor: meta.softBg, borderColor: meta.border }}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold text-white`}
                style={{ backgroundColor: meta.accent }}
              >
                {status === 'pending' && <Clock3 className="h-3 w-3" />}
                {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" />}
                {status === 'completed' && <CheckCircle2 className="h-3 w-3" />}
                {status === 'error' && <AlertTriangle className="h-3 w-3" />}
                <span>{meta.label}</span>
              </span>
              <span className="truncate font-mono-code text-[10px] text-[#64748b]">
                {logicalId}
              </span>
            </div>

            {/* Quick status controls for interactive testing */}
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  emitTaskAction({ taskId: logicalId, action: 'rerun' })
                }}
                className="inline-flex cursor-pointer items-center rounded border border-[#cbd5e1] bg-white p-1 text-[#475569] transition-colors hover:bg-[#f8fafc] hover:text-[#1d4ed8]"
                title="이 태스크 재실행"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  emitTaskAction({
                    taskId: logicalId,
                    action: status === 'error' ? 'mark-complete' : 'simulate-error',
                  })
                }}
                className="inline-flex cursor-pointer items-center rounded border border-[#cbd5e1] bg-white px-1.5 py-0.5 font-mono-code text-[9.5px] text-[#475569] transition-colors hover:bg-[#fef2f2] hover:text-[#dc2626]"
                title={status === 'error' ? '정상 완료 상태로 복구' : '개입 필요(에러) 상태 테스트'}
              >
                {status === 'error' ? '복구' : '에러 테스트'}
              </button>
            </div>
          </div>

          {/* Summary & Interface Contract (Always Visible — Semantic Zoom Level 0) */}
          <div className="flex flex-col gap-2 px-3.5 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-editorial text-[16.5px] leading-tight font-semibold text-[#0f172a]">
                {title}
              </h3>
            </div>

            <p className="line-clamp-2 text-[11.5px] leading-snug text-[#475569]">
              {summary}
            </p>

            {/* Applied Sticky Constraints */}
            {specItems.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {specItems.slice(0, 2).map((spec, idx) => (
                  <span
                    key={`${spec}-${idx}`}
                    className="max-w-full truncate rounded border border-yellow-400/70 bg-yellow-100 px-1.5 py-0.5 text-[10px] font-medium text-[#713f12]"
                  >
                    Spec: {spec}
                  </span>
                ))}
              </div>
            )}

            {/* I/O Contract */}
            <div className="rounded-md border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1.5 font-mono-code text-[10.5px] text-[#0f172a] truncate">
              {ioSignature || 'interface ForwardModule(x: Tensor) -> Tensor'}
            </div>
          </div>

          {/* Semantic Zoom Toggle Bar */}
          <div className="flex items-center justify-between border-t border-[#e2e8f0] bg-[#fafaf9] px-3.5 py-1.5">
            <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-[#64748b]">
              {expanded ? (
                <>
                  <Eye className="h-3.5 w-3.5 shrink-0 text-[#1d4ed8]" />
                  <span className="truncate font-medium text-[#1e3a8a]">
                    볼 코드: 핵심 Diff &amp; 검증 로그 표시 중
                  </span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                  <span className="truncate">
                    안 볼 코드 숨김 (인터페이스 요약만 표시)
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                toggleExpand()
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-[#cbd5e1] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#1e293b] transition-colors hover:border-[#2563eb] hover:text-[#1d4ed8]"
            >
              {expanded ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>접기</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>볼 코드 펼치기</span>
                </>
              )}
            </button>
          </div>

          {/* Expanded Semantic Zoom Level 1 — Code Diff & Test Logs */}
          {expanded && (
            <div
              className="chalk-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto border-t border-[#e2e8f0] bg-[#ffffff] p-3"
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              {/* Core Diff */}
              <div className="overflow-hidden rounded-lg border border-[#d6d3cd]">
                <div className="flex items-center justify-between border-b border-[#e5e2db] bg-[#f5f4ef] px-2.5 py-1">
                  <span className="font-mono-code text-[10px] font-semibold text-[#334155]">
                    볼 코드 · Core Diff
                  </span>
                  <span className="font-mono-code text-[9.5px] text-[#64748b]">
                    module_patch.py
                  </span>
                </div>
                <pre className="chalk-scroll max-h-[145px] overflow-auto bg-[#fcfcfa] p-2 font-mono-code text-[10.5px] leading-relaxed">
                  {(codeDiff || '+ # 아직 생성된 diff가 없습니다. [Run Agent]를 클릭하세요.').split('\n').map((line, i) => {
                    const isAdd = line.startsWith('+')
                    const isDel = line.startsWith('-')
                    const isHdr = line.startsWith('@@')
                    return (
                      <div
                        key={i}
                        className={`px-1 ${
                          isAdd
                            ? 'bg-emerald-50 text-emerald-900'
                            : isDel
                              ? 'bg-red-50 text-red-800'
                              : isHdr
                                ? 'bg-slate-100 text-slate-600 font-semibold'
                                : 'text-[#334155]'
                        }`}
                      >
                        {line || ' '}
                      </div>
                    )
                  })}
                </pre>
              </div>

              {/* Verification Test Log */}
              <div className="overflow-hidden rounded-lg border border-[#d6d3cd]">
                <div className="flex items-center gap-1.5 border-b border-[#e5e2db] bg-[#f5f4ef] px-2.5 py-1">
                  <Terminal className="h-3 w-3 text-[#334155]" />
                  <span className="font-mono-code text-[10px] font-semibold text-[#334155]">
                    Test Log
                  </span>
                </div>
                <pre className="chalk-scroll max-h-[76px] overflow-auto bg-[#1e293b] p-2 font-mono-code text-[10px] leading-relaxed text-[#e2e8f0]">
                  {testLog || '$ pytest -q tests/test_architecture.py\n(실행 대기 중)'}
                </pre>
              </div>

              {/* Collapsed Hidden Boilerplate Indicator */}
              <div className="flex items-center gap-1.5 rounded border border-dashed border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1.5 text-[10px] text-[#64748b]">
                <EyeOff className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  안 볼 코드: {hiddenImplSummary || '검증 완료된 구현체 숨김'}
                </span>
              </div>
            </div>
          )}
        </div>
      </HTMLContainer>
    )
  }
}
