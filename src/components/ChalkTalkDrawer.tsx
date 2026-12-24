import { useState } from 'react'
import { BookOpen, Loader2, Sparkles, Terminal, X } from 'lucide-react'
import { PAPER_PRESETS } from '../lib/samplePresets'
import type { ToolTraceEntry } from '../types/canvas'

interface ChalkTalkDrawerProps {
  open: boolean
  onClose: () => void
  onSubmitPaper: (title: string, text: string) => Promise<void>
  isRunning: boolean
  toolTrace: ToolTraceEntry[]
  providerLabel: string
}

export function ChalkTalkDrawer({
  open,
  onClose,
  onSubmitPaper,
  isRunning,
  toolTrace,
  providerLabel,
}: ChalkTalkDrawerProps) {
  const [title, setTitle] = useState(PAPER_PRESETS[1].title)
  const [abstractText, setAbstractText] = useState(PAPER_PRESETS[1].abstract)

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!abstractText.trim() || isRunning) return
    await onSubmitPaper(title.trim() || 'Paper Study', abstractText.trim())
  }

  return (
    <aside
      className="studio-chrome fixed top-[72px] left-3 bottom-3 z-[950] flex w-[388px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl text-[#1e1d1b]"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#e5e2db] bg-[#faf9f5] px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#b45309]" />
          <div>
            <h2 className="font-editorial text-[16px] font-semibold leading-tight">
              Paper Chalk-talk
            </h2>
            <p className="font-mono-code text-[10px] text-[#78716c]">
              {providerLabel || 'LLM Tool-Calling Bridge'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-[#78716c] transition-colors hover:bg-[#ebe8e1] hover:text-[#1e1d1b]"
          aria-label="Chalk-talk 패널 닫기"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="flex flex-col gap-3 p-4">
        <div>
          <span className="mb-1.5 block font-mono-code text-[10px] font-semibold tracking-wider text-[#78716c] uppercase">
            Quick Presets
          </span>
          <div className="flex flex-wrap gap-1.5">
            {PAPER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setTitle(preset.title)
                  setAbstractText(preset.abstract)
                }}
                className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                  title === preset.title
                    ? 'border-[#1e1d1b] bg-[#1e1d1b] text-[#f5f4ef]'
                    : 'border-[#d6d3cd] bg-white text-[#44403c] hover:border-[#b45309] hover:text-[#92400e]'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="chalk-paper-title"
            className="mb-1 block text-[11.5px] font-medium text-[#44403c]"
          >
            논문 제목 / 섹션
          </label>
          <input
            id="chalk-paper-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-[#d6d3cd] bg-white px-3 py-1.5 text-[12.5px] text-[#1e1d1b] focus:border-[#b45309] focus:outline-none"
            placeholder="예: Sparse Mixture-of-Experts"
          />
        </div>

        <div>
          <label
            htmlFor="chalk-paper-text"
            className="mb-1 block text-[11.5px] font-medium text-[#44403c]"
          >
            논문 초록 · 수식 · 아키텍처 설명
          </label>
          <textarea
            id="chalk-paper-text"
            rows={5}
            value={abstractText}
            onChange={(e) => setAbstractText(e.target.value)}
            className="chalk-scroll w-full resize-none rounded-lg border border-[#d6d3cd] bg-white px-3 py-2 text-[12px] leading-relaxed text-[#1e1d1b] focus:border-[#b45309] focus:outline-none"
            placeholder="논문 초록 또는 문단을 붙여넣으면 AI가 ConceptNode와 화살표를 캔버스에 자동 판서합니다."
          />
        </div>

        <button
          type="submit"
          disabled={isRunning || !abstractText.trim()}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#1e1d1b] px-4 py-2 text-[12.5px] font-semibold text-[#f5f4ef] transition-colors hover:bg-[#33302c] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isRunning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>캔버스에 판서 중...</span>
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              <span>칠판에 자동 판서하기</span>
            </>
          )}
        </button>
      </form>

      {/* Live Tool Call Trace Log */}
      <div className="flex flex-1 flex-col overflow-hidden border-t border-[#e5e2db] bg-[#faf9f5]">
        <div className="flex items-center justify-between px-4 py-2">
          <div className="flex items-center gap-1.5 font-mono-code text-[10px] font-semibold tracking-wider text-[#57534e] uppercase">
            <Terminal className="h-3.5 w-3.5" />
            <span>Canvas Action Tool Log</span>
          </div>
          <span className="font-mono-code text-[10px] text-[#78716c]">
            {toolTrace.length} calls
          </span>
        </div>
        <div className="chalk-scroll flex-1 overflow-y-auto px-4 pb-3">
          {toolTrace.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d6d3cd] bg-white/70 p-3 text-[11.5px] text-[#78716c]">
              <code>draw_concept_node</code>, <code>connect_nodes</code>, <code>create_qna_branch</code>,{' '}
              <code>convert_to_agent_task</code>, <code>update_task_status</code> 호출 로그가 실시간으로 표시됩니다.
            </div>
          ) : (
            <ul className="space-y-1.5">
              {toolTrace.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-md border border-[#e5e2db] bg-white px-2.5 py-1.5 font-mono-code text-[10.5px] text-[#292524]"
                >
                  <div className="flex items-center justify-between gap-2 text-[9.5px] text-[#78716c]">
                    <span className="font-semibold text-[#b45309]">{entry.tool}</span>
                    <span>{entry.timestamp}</span>
                  </div>
                  <div className="mt-0.5 break-all text-[#1e1d1b]">{entry.summary}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </aside>
  )
}
