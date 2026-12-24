import { BaseBoxShapeUtil, HTMLContainer, T, type RecordProps } from 'tldraw'
import { Anchor, Flag, Link2, Pin } from 'lucide-react'
import {
  STICKY_SPEC_NODE_TYPE,
  type StickyPriority,
  type StickySpecNodeShape,
} from '../types/canvas'

export class StickySpecNodeUtil extends BaseBoxShapeUtil<StickySpecNodeShape> {
  static override type = STICKY_SPEC_NODE_TYPE

  static override props: RecordProps<StickySpecNodeShape> = {
    logicalId: T.string,
    instruction: T.string,
    priority: T.literalEnum('high', 'normal'),
    attachedToTitle: T.string,
    linkMode: T.literalEnum('arrow', 'proximity', 'none'),
    w: T.number,
    h: T.number,
  }

  override getDefaultProps(): StickySpecNodeShape['props'] {
    return {
      logicalId: 'sticky_default',
      instruction: '이 레이어에 Dynamic Top-2 Router 추가 및 shape assertion 검증 포함',
      priority: 'high',
      attachedToTitle: '',
      linkMode: 'none',
      w: 256,
      h: 192,
    }
  }

  override getIndicatorPath(shape: StickySpecNodeShape): Path2D {
    const path = new Path2D()
    path.roundRect(0, 0, shape.props.w, shape.props.h, 8)
    return path
  }

  override component(shape: StickySpecNodeShape) {
    const { instruction, priority, attachedToTitle, linkMode, w, h } = shape.props

    const handleInstructionChange = (value: string) => {
      this.editor.updateShape<StickySpecNodeShape>({
        id: shape.id,
        type: STICKY_SPEC_NODE_TYPE,
        props: { instruction: value },
      })
    }

    const handleTogglePriority = () => {
      const next: StickyPriority = priority === 'high' ? 'normal' : 'high'
      this.editor.updateShape<StickySpecNodeShape>({
        id: shape.id,
        type: STICKY_SPEC_NODE_TYPE,
        props: { priority: next },
      })
    }

    return (
      <HTMLContainer
        style={{
          width: w,
          height: h,
          pointerEvents: 'all',
        }}
      >
        <div className="node-sticky-surface relative flex h-full w-full flex-col overflow-hidden rounded-[8px] text-[#422006]">
          {/* Subtle top tape header */}
          <div className="flex items-center justify-between border-b border-yellow-500/35 bg-yellow-300/45 px-3 py-1.5">
            <div className="flex items-center gap-1.5">
              <Pin className="h-3 w-3 shrink-0 text-[#854d0e]" />
              <span className="font-mono-code text-[9.5px] font-semibold tracking-wider text-[#713f12] uppercase">
                Sticky Spec
              </span>
            </div>
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation()
                handleTogglePriority()
              }}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono-code text-[9.5px] font-semibold transition-colors ${
                priority === 'high'
                  ? 'bg-[#b45309] text-white'
                  : 'bg-yellow-100/90 text-[#854d0e] hover:bg-yellow-200'
              }`}
              title="우선순위 전환"
            >
              <Flag className="h-2.5 w-2.5" />
              <span>{priority === 'high' ? '최우선' : '일반'}</span>
            </button>
          </div>

          {/* Editable Instruction Area */}
          <div className="flex-1 p-2.5">
            <textarea
              value={instruction}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => handleInstructionChange(e.target.value)}
              onWheel={(e) => e.stopPropagation()}
              placeholder="구조 변경 지시사항 입력 (예: Dynamic Router 추가)"
              className="chalk-scroll h-full w-full resize-none bg-transparent text-[12.5px] font-medium leading-relaxed text-[#422006] placeholder:text-[#a16207]/70 focus:outline-none"
            />
          </div>

          {/* Spatial Steering Attachment Status Footer */}
          <div className="flex items-center gap-1.5 border-t border-yellow-500/30 bg-yellow-200/45 px-3 py-1.5 text-[10.5px]">
            {linkMode !== 'none' && attachedToTitle ? (
              <>
                {linkMode === 'arrow' ? (
                  <Link2 className="h-3 w-3 shrink-0 text-[#92400e]" />
                ) : (
                  <Anchor className="h-3 w-3 shrink-0 text-[#92400e]" />
                )}
                <span className="truncate font-medium text-[#78350f]">
                  {linkMode === 'arrow' ? '화살표 연결' : '인접 감지'} · {attachedToTitle}
                </span>
              </>
            ) : (
              <span className="truncate text-[#854d0e]/90">
                Concept 노드에 붙이거나 화살표로 연결하세요
              </span>
            )}
          </div>

          {/* Subtle folded corner */}
          <div
            className="pointer-events-none absolute right-0 bottom-0 h-3 w-3"
            style={{
              background:
                'linear-gradient(135deg, transparent 50%, rgba(161, 98, 7, 0.25) 50%)',
            }}
          />
        </div>
      </HTMLContainer>
    )
  }
}
