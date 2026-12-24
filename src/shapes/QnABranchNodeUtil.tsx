import { BaseBoxShapeUtil, HTMLContainer, T, type RecordProps } from 'tldraw'
import { ChevronDown, ChevronUp, CornerDownRight, HelpCircle } from 'lucide-react'
import {
  QNA_BRANCH_NODE_TYPE,
  type QnABranchNodeShape,
} from '../types/canvas'
import { renderKatexHtml } from '../lib/katexRender'

export class QnABranchNodeUtil extends BaseBoxShapeUtil<QnABranchNodeShape> {
  static override type = QNA_BRANCH_NODE_TYPE

  static override props: RecordProps<QnABranchNodeShape> = {
    logicalId: T.string,
    parentId: T.string,
    targetExcerpt: T.string,
    question: T.string,
    explanation: T.string,
    exampleLatex: T.string,
    collapsed: T.boolean,
    expandedHeight: T.number,
    w: T.number,
    h: T.number,
  }

  override getDefaultProps(): QnABranchNodeShape['props'] {
    return {
      logicalId: 'qna_default',
      parentId: '',
      targetExcerpt: '\\sqrt{d_k}',
      question: '왜 루트 d_k로 나누나요?',
      explanation: '차원 d_k가 커질수록 내적 분산이 커져 Softmax 기울기가 0에 수렴합니다. 분산을 1로 정규화하기 위해 나눕니다.',
      exampleLatex: 'd_k=64 \\Rightarrow \\sigma(q\\cdot k) \\approx 8,\\; \\frac{q\\cdot k}{8} \\Rightarrow \\sigma \\approx 1',
      collapsed: false,
      expandedHeight: 300,
      w: 330,
      h: 300,
    }
  }

  override getIndicatorPath(shape: QnABranchNodeShape): Path2D {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 12)
    return path
  }

  override component(shape: QnABranchNodeShape) {
    const {
      targetExcerpt,
      question,
      explanation,
      exampleLatex,
      collapsed,
      expandedHeight,
      w,
      h,
    } = shape.props

    const handleToggleCollapse = () => {
      const nextCollapsed = !collapsed
      const nextH = nextCollapsed ? 86 : Math.max(250, expandedHeight || 300)
      this.editor.updateShape<QnABranchNodeShape>({
        id: shape.id,
        type: QNA_BRANCH_NODE_TYPE,
        props: {
          collapsed: nextCollapsed,
          h: nextH,
        },
      })
    }

    const exampleHtml = exampleLatex ? renderKatexHtml(exampleLatex, true) : ''
    const hasLatexExcerpt = /\\|\^|_/.test(targetExcerpt)
    const excerptHtml = hasLatexExcerpt ? renderKatexHtml(targetExcerpt, false) : ''

    return (
      <HTMLContainer
        style={{
          width: w,
          height: h,
          pointerEvents: 'all',
        }}
      >
        <div className="node-qna-surface flex h-full w-full flex-col overflow-hidden rounded-[12px] text-[#292524]">
          {/* Header with Collapse Toggle */}
          <div className="flex items-center justify-between gap-2 border-b border-amber-200/80 bg-[#fef9ed] px-3.5 py-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-[#b45309]" />
              <span className="font-mono-code shrink-0 text-[10px] font-semibold tracking-wider text-[#92400e] uppercase">
                Q&amp;A Branch
              </span>
              {targetExcerpt && (
                hasLatexExcerpt ? (
                  <span
                    className="chalk-katex-compact inline-flex max-w-[140px] items-center overflow-hidden rounded bg-amber-100/90 px-1.5 py-0.5 text-[10px] text-[#78350f]"
                    dangerouslySetInnerHTML={{ __html: excerptHtml }}
                  />
                ) : (
                  <span className="truncate rounded bg-amber-100/90 px-1.5 py-0.5 font-mono-code text-[10px] text-[#78350f]">
                    {targetExcerpt.slice(0, 26)}
                  </span>
                )
              )}
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                handleToggleCollapse()
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-amber-300/90 bg-white px-2 py-0.5 text-[11px] font-medium text-[#92400e] transition-colors hover:bg-amber-50"
            >
              {collapsed ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>펼치기</span>
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>접기</span>
                </>
              )}
            </button>
          </div>

          {/* Question Line (always visible) */}
          <div className="flex items-start gap-2 px-3.5 py-2.5">
            <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d97706]" />
            <p className="line-clamp-2 text-[12.5px] font-semibold leading-snug text-[#451a03]">
              {question}
            </p>
          </div>

          {/* Expandable Explanation & Mini Numerical Example */}
          {!collapsed && (
            <div
              className="chalk-scroll flex flex-1 flex-col gap-2.5 overflow-y-auto border-t border-amber-100 px-3.5 py-2.5"
              onPointerDown={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
            >
              <p className="selectable-excerpt whitespace-pre-line text-[12px] leading-relaxed text-[#44403c]">
                {explanation}
              </p>

              {exampleHtml && (
                <div className="rounded-lg border border-amber-200/80 bg-white/85 px-2.5 py-2">
                  <div className="mb-1 font-mono-code text-[9.5px] font-semibold tracking-wider text-[#92400e] uppercase">
                    Intuition / Toy Calculation
                  </div>
                  <div
                    className="chalk-katex-compact overflow-x-auto"
                    dangerouslySetInnerHTML={{ __html: exampleHtml }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </HTMLContainer>
    )
  }
}
