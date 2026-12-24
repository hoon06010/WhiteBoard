import { useState } from 'react'
import { BaseBoxShapeUtil, HTMLContainer, T, type RecordProps } from 'tldraw'
import { ArrowRight, MessageSquarePlus, Sparkles } from 'lucide-react'
import {
  CONCEPT_NODE_TYPE,
  type ConceptNodeShape,
} from '../types/canvas'
import { renderKatexHtml } from '../lib/katexRender'
import { emitPinpointAsk } from '../lib/canvasEvents'

export class ConceptNodeUtil extends BaseBoxShapeUtil<ConceptNodeShape> {
  static override type = CONCEPT_NODE_TYPE

  static override props: RecordProps<ConceptNodeShape> = {
    logicalId: T.string,
    title: T.string,
    summary: T.string,
    latex: T.string,
    tensorShape: T.string,
    stepBadge: T.string,
    w: T.number,
    h: T.number,
  }

  override getDefaultProps(): ConceptNodeShape['props'] {
    return {
      logicalId: 'concept_default',
      title: 'Scaled Dot-Product Attention',
      summary: 'Query와 Key의 내적을 스케일링해 Softmax 가중치를 구하고 Value와 결합합니다.',
      latex: '\\mathrm{Attention}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V',
      tensorShape: '[B, H, T, d_k] -> [B, H, T, d_v]',
      stepBadge: 'CONCEPT 01',
      w: 390,
      h: 310,
    }
  }

  override getIndicatorPath(shape: ConceptNodeShape): Path2D {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 14)
    return path
  }

  override component(shape: ConceptNodeShape) {
    return <ConceptNodeView shape={shape} />
  }
}

function ConceptNodeView({ shape }: { shape: ConceptNodeShape }) {
  const { logicalId, title, summary, latex, tensorShape, stepBadge, w, h } = shape.props
  const [selectedExcerpt, setSelectedExcerpt] = useState('')

  const mathHtml = renderKatexHtml(latex, true)

  const handleTriggerAsk = (excerpt: string, triggerMode: 'selection' | 'zone') => {
    emitPinpointAsk({
      parentId: logicalId,
      parentTitle: title,
      parentSummary: summary,
      parentLatex: latex,
      parentTensorShape: tensorShape,
      targetExcerpt: excerpt.trim() || title,
      triggerMode,
    })
    setSelectedExcerpt('')
    window.getSelection()?.removeAllRanges()
  }

  const handleTextMouseUp = () => {
    const sel = window.getSelection()
    const picked = sel?.toString().trim() ?? ''
    if (picked.length >= 2) {
      setSelectedExcerpt(picked.slice(0, 120))
    } else {
      setSelectedExcerpt('')
    }
  }

  const tensorParts = tensorShape.includes('->')
    ? tensorShape.split('->').map((s) => s.trim())
    : [tensorShape]

  return (
    <HTMLContainer
      style={{
        width: w,
        height: h,
        pointerEvents: 'all',
      }}
    >
      <div
        className="node-card-surface relative flex h-full w-full flex-col overflow-hidden rounded-[14px] text-[#1e1d1b]"
        onMouseUp={handleTextMouseUp}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-[#e7e4de] bg-[#faf9f5] px-4 py-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono-code shrink-0 rounded bg-[#1e1d1b] px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#f5f4ef]">
              {stepBadge || 'CONCEPT'}
            </span>
            <span className="truncate font-mono-code text-[10px] text-[#78716c]">
              {logicalId}
            </span>
          </div>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              handleTriggerAsk(selectedExcerpt || latex || title, selectedExcerpt ? 'selection' : 'zone')
            }}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[#d6d3cd] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] transition-colors hover:border-[#b45309] hover:bg-[#fffbeb] hover:text-[#92400e]"
            title="이 노드의 특정 영역에 대해 질문하기"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>여기에 질문하기</span>
          </button>
        </div>

        {/* Body Content */}
        <div className="flex flex-1 flex-col justify-between gap-2.5 p-4 overflow-hidden">
          {/* Title & Summary Zone */}
          <div
            className="group relative rounded-lg border border-transparent p-1.5 -m-1.5 transition-colors hover:border-[#e7e4de] hover:bg-[#fafaf9]"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-editorial selectable-excerpt text-[19px] leading-snug font-semibold text-[#181715]">
                {title}
              </h3>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  handleTriggerAsk(`${title}: ${summary}`, 'zone')
                }}
                className="shrink-0 cursor-pointer rounded border border-[#e7e4de] bg-white px-1.5 py-0.5 font-mono-code text-[10px] text-[#78716c] opacity-0 transition-opacity group-hover:opacity-100 hover:border-[#d97706] hover:text-[#b45309]"
              >
                ? 질문
              </button>
            </div>
            <p className="selectable-excerpt mt-1 line-clamp-2 text-[12.5px] leading-relaxed text-[#57534e]">
              {summary}
            </p>
          </div>

          {/* LaTeX Math Well Zone */}
          <div
            className="group relative rounded-lg border border-[#e5e2db] bg-[#f2f0ea] px-3 py-2.5 transition-colors hover:border-[#d97706]/60"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono-code text-[10px] font-medium tracking-wide text-[#78716c] uppercase">
                Equation · KaTeX
              </span>
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation()
                  handleTriggerAsk(latex, 'zone')
                }}
                className="cursor-pointer rounded bg-white/90 px-1.5 py-0.5 font-mono-code text-[10px] font-medium text-[#78716c] shadow-xs transition-colors hover:text-[#b45309]"
              >
                ? 수식 질문
              </button>
            </div>
            <div
              className="chalk-katex selectable-excerpt chalk-scroll overflow-x-auto"
              onWheel={(e) => e.stopPropagation()}
              dangerouslySetInnerHTML={{ __html: mathHtml }}
            />
          </div>

          {/* Tensor Shape Transformation Bar */}
          <div
            className="group flex items-center justify-between gap-2 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1.5 transition-colors hover:border-[#2563eb]/40"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto chalk-scroll">
              <span className="font-mono-code shrink-0 text-[9.5px] font-semibold tracking-wide text-[#64748b] uppercase">
                Shape
              </span>
              <div className="selectable-excerpt flex items-center gap-1 font-mono-code text-[10.5px] font-medium text-[#0f172a]">
                {tensorParts.map((part, idx) => (
                  <span key={`${part}-${idx}`} className="inline-flex shrink-0 items-center gap-1">
                    {idx > 0 && <ArrowRight className="h-2.5 w-2.5 text-[#64748b]" />}
                    <code className="rounded bg-white px-1.5 py-0.5 border border-[#cbd5e1]">
                      {part}
                    </code>
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                handleTriggerAsk(`텐서 차원 변화: ${tensorShape}`, 'zone')
              }}
              className="shrink-0 cursor-pointer rounded bg-white px-1.5 py-0.5 font-mono-code text-[9.5px] text-[#64748b] border border-[#e2e8f0] transition-colors hover:border-[#2563eb] hover:text-[#1d4ed8]"
            >
              ? 차원
            </button>
          </div>
        </div>

        {/* Inline Selection Action Chip */}
        {selectedExcerpt && (
          <div
            className="absolute right-3 bottom-3 z-20 flex items-center gap-2 rounded-lg border border-[#b45309]/40 bg-[#fffbeb] px-2.5 py-1.5 shadow-md"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />
            <span className="max-w-[165px] truncate text-[11px] font-medium text-[#78350f]">
              “{selectedExcerpt}”
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                handleTriggerAsk(selectedExcerpt, 'selection')
              }}
              className="cursor-pointer rounded bg-[#b45309] px-2 py-0.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#92400e]"
            >
              여기에 질문하기
            </button>
          </div>
        )}
      </div>
    </HTMLContainer>
  )
}
