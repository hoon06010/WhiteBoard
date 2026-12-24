import {
  BookOpen,
  Braces,
  CircleDashed,
  FlaskConical,
  Loader2,
  Maximize2,
  Play,
  Plus,
  StickyNote,
  ZoomIn,
} from 'lucide-react'

interface TopCommandBarProps {
  providerBadge: string
  liveLLMEnabled: boolean
  isChalkDrawerOpen: boolean
  onToggleChalkDrawer: () => void
  onAddConcept: () => void
  onAddSticky: () => void
  lassoAskMode: boolean
  onToggleLassoAsk: () => void
  autoSemanticZoom: boolean
  onToggleAutoSemanticZoom: () => void
  isDagOpen: boolean
  onToggleDag: () => void
  isAgentRunning: boolean
  onRunAgent: () => void
  onFitView: () => void
  steeringCount: number
}

export function TopCommandBar({
  providerBadge,
  liveLLMEnabled,
  isChalkDrawerOpen,
  onToggleChalkDrawer,
  onAddConcept,
  onAddSticky,
  lassoAskMode,
  onToggleLassoAsk,
  autoSemanticZoom,
  onToggleAutoSemanticZoom,
  isDagOpen,
  onToggleDag,
  isAgentRunning,
  onRunAgent,
  onFitView,
  steeringCount,
}: TopCommandBarProps) {
  return (
    <header className="studio-chrome fixed top-3 left-3 right-3 z-[900] flex h-12 items-center justify-between gap-2 rounded-xl px-3.5">
      {/* Brand */}
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1e1d1b] text-[#f5f4ef]">
          <FlaskConical className="h-4 w-4" />
        </div>
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="font-editorial truncate text-[17px] font-semibold text-[#181715]">
            ChalkOS
          </h1>
          <span
            className={`hidden shrink-0 rounded px-1.5 py-0.5 font-mono-code text-[9.5px] font-medium lg:inline ${
              liveLLMEnabled
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-[#ebe8e1] text-[#57534e]'
            }`}
          >
            {providerBadge}
          </span>
        </div>
      </div>

      {/* Actions */}
      <nav className="flex items-center gap-1.5 overflow-x-auto">
        <button
          id="btn-open-chalktalk"
          type="button"
          onClick={onToggleChalkDrawer}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
            isChalkDrawerOpen
              ? 'border-[#1e1d1b] bg-[#1e1d1b] text-[#f5f4ef]'
              : 'border-[#d6d3cd] bg-white text-[#1e1d1b] hover:border-[#b45309] hover:text-[#92400e]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Paper Chalk-talk</span>
        </button>

        <button
          id="btn-add-concept"
          type="button"
          onClick={onAddConcept}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#d6d3cd] bg-white px-2 py-1.5 text-[11.5px] font-medium text-[#334155] transition-colors hover:bg-[#fafaf9]"
          title="새 ConceptNode 추가"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Concept</span>
        </button>

        <button
          id="btn-add-sticky"
          type="button"
          onClick={onAddSticky}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-yellow-400 bg-yellow-100 px-2 py-1.5 text-[11.5px] font-medium text-[#713f12] transition-colors hover:bg-yellow-200"
          title="새 StickySpecNode(설계 변경 지시) 추가"
        >
          <StickyNote className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Sticky</span>
        </button>

        <button
          id="btn-toggle-lasso-ask"
          type="button"
          onClick={onToggleLassoAsk}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
            lassoAskMode
              ? 'border-[#b45309] bg-[#fef3c7] text-[#92400e]'
              : 'border-[#d6d3cd] bg-white text-[#44403c] hover:border-[#b45309]'
          }`}
          title="활성화 후 ConceptNode 위 원하는 영역에 동그라미를 그리면 즉시 질문 창이 열립니다"
        >
          <CircleDashed className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            {lassoAskMode ? '동그라미 질문 ON' : '동그라미 질문'}
          </span>
        </button>

        <button
          id="btn-toggle-auto-zoom"
          type="button"
          onClick={onToggleAutoSemanticZoom}
          className={`hidden shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium transition-colors xl:inline-flex ${
            autoSemanticZoom
              ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
              : 'border-[#d6d3cd] bg-white text-[#57534e] hover:border-[#2563eb]'
          }`}
          title="줌 1.35배 이상에서 AgentTaskNode 볼 코드 자동 펼침 / 0.85배 이하 자동 접힘"
        >
          <ZoomIn className="h-3.5 w-3.5" />
          <span>Auto Zoom</span>
        </button>

        <button
          id="btn-open-dag"
          type="button"
          onClick={onToggleDag}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-[11.5px] font-medium transition-colors ${
            isDagOpen
              ? 'border-[#334155] bg-[#334155] text-white'
              : 'border-[#d6d3cd] bg-white text-[#334155] hover:bg-[#f8fafc]'
          }`}
          title="실시간 DAG JSON 직렬화 및 Spatial Steering 검사"
        >
          <Braces className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">DAG JSON</span>
        </button>

        <button
          id="btn-run-agent"
          type="button"
          disabled={isAgentRunning}
          onClick={onRunAgent}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:opacity-65"
          title="캔버스의 ConceptNode + StickySpecNode 그래프를 AgentTaskNode로 변환·실행"
        >
          {isAgentRunning ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>실행 중...</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Run Agent</span>
              {steeringCount > 0 && (
                <span className="rounded bg-white/25 px-1 font-mono-code text-[10px]">
                  {steeringCount}
                </span>
              )}
            </>
          )}
        </button>

        <button
          id="btn-fit-view"
          type="button"
          onClick={onFitView}
          className="inline-flex shrink-0 cursor-pointer items-center rounded-lg border border-[#d6d3cd] bg-white p-1.5 text-[#57534e] transition-colors hover:text-[#1e1d1b]"
          title="전체 보드 화면에 맞추기"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </nav>
    </header>
  )
}
