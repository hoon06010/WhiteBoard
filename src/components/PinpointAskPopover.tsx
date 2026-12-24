import { useEffect, useState } from 'react'
import { Loader2, MessageSquarePlus, Sparkles, X } from 'lucide-react'
import type { PinpointAskRequestContext } from '../types/canvas'

interface PinpointAskPopoverProps {
  context: PinpointAskRequestContext | null
  onClose: () => void
  onSubmitQuestion: (context: PinpointAskRequestContext, question: string) => Promise<void>
  isLoading: boolean
}

const SUGGESTIONS = [
  '작은 숫자 예시(2×2 행렬)로 직관적으로 설명해줘',
  '왜 이 수식에서 스케일링/정규화가 필요한가요?',
  '텐서 Shape 변환을 단계별로 검산해줘',
]

export function PinpointAskPopover({
  context,
  onClose,
  onSubmitQuestion,
  isLoading,
}: PinpointAskPopoverProps) {
  const [question, setQuestion] = useState('')

  useEffect(() => {
    if (context) {
      setQuestion('')
    }
  }, [context])

  if (!context) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = question.trim()
    if (!q || isLoading) return
    await onSubmitQuestion(context, q)
  }

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px]"
      onPointerDown={(e) => {
        e.stopPropagation()
        if (e.target === e.currentTarget && !isLoading) onClose()
      }}
    >
      <div
        className="studio-chrome w-full max-w-[460px] overflow-hidden rounded-2xl text-[#1e1d1b]"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-amber-200 bg-[#fef9ed] px-4 py-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-[#b45309]" />
            <div>
              <h2 className="font-editorial text-[16px] font-semibold text-[#451a03]">
                여기에 질문하기 (Pinpoint Q&amp;A)
              </h2>
              <p className="font-mono-code text-[10px] text-[#92400e]">
                {context.parentTitle} · trigger: {context.triggerMode}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="cursor-pointer rounded-lg p-1 text-[#92400e] hover:bg-amber-100"
            aria-label="질문 창 닫기"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
          <div className="rounded-lg border border-dashed border-amber-300 bg-[#fffdf7] px-3 py-2">
            <span className="font-mono-code text-[9.5px] font-semibold tracking-wider text-[#b45309] uppercase">
              Pinned Target Excerpt
            </span>
            <p className="mt-1 max-h-[72px] overflow-auto font-mono-code text-[11.5px] text-[#451a03]">
              {context.targetExcerpt}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setQuestion(s)}
                className="cursor-pointer rounded-md border border-[#e5e2db] bg-white px-2 py-1 text-[10.5px] text-[#57534e] transition-colors hover:border-[#d97706] hover:bg-amber-50 hover:text-[#92400e]"
              >
                {s}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="pinpoint-question-input"
              className="mb-1 block text-[11.5px] font-medium text-[#44403c]"
            >
              질문 입력
            </label>
            <textarea
              id="pinpoint-question-input"
              rows={3}
              value={question}
              autoFocus
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="예: √d_k 대신 d_k로 나누면 어떤 문제가 생기나요?"
              className="w-full resize-none rounded-lg border border-[#d6d3cd] bg-white px-3 py-2 text-[12.5px] leading-relaxed text-[#1e1d1b] focus:border-[#b45309] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading}
              className="cursor-pointer rounded-lg border border-[#d6d3cd] bg-white px-3 py-1.5 text-[12px] font-medium text-[#57534e] hover:bg-[#fafaf9]"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isLoading || !question.trim()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#b45309] px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#92400e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>보충 카드 생성 중...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>점선 Q&amp;A 카드 생성</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
