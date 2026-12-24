import { useEffect, useState } from 'react'
import { Anchor, Braces, Check, Copy, Download, Link2, Upload, X } from 'lucide-react'
import type { CanvasDAG } from '../types/canvas'

interface DagInspectorDrawerProps {
  open: boolean
  onClose: () => void
  dag: CanvasDAG | null
  onRefresh: () => void
  onImportDag: (dag: CanvasDAG) => void
}

export function DagInspectorDrawer({
  open,
  onClose,
  dag,
  onRefresh,
  onImportDag,
}: DagInspectorDrawerProps) {
  const [copied, setCopied] = useState(false)
  const [editMode, setEditMode] = useState(false)
  const [importDraft, setImportDraft] = useState('')
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (open) {
      onRefresh()
      setEditMode(false)
      setErrorMsg('')
    }
  }, [open, onRefresh])

  if (!open) return null

  const jsonString = dag ? JSON.stringify(dag, null, 2) : '{}'

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonString)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch {
      setErrorMsg('클립보드 복사에 실패했습니다.')
    }
  }

  const handleDownload = () => {
    const blob = new Blob([jsonString], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `chalkos-dag-${Date.now()}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleApplyImport = () => {
    try {
      const parsed = JSON.parse(importDraft) as CanvasDAG
      onImportDag(parsed)
      setEditMode(false)
      setErrorMsg('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'JSON 파싱 오류')
    }
  }

  return (
    <aside
      className="studio-chrome fixed top-[72px] right-3 bottom-3 z-[950] flex w-[416px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl text-[#1e1d1b]"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#e5e2db] bg-[#faf9f5] px-4 py-3">
        <div className="flex items-center gap-2">
          <Braces className="h-4 w-4 text-[#334155]" />
          <div>
            <h2 className="font-editorial text-[16px] font-semibold leading-tight">
              DAG JSON &amp; Spatial Steering
            </h2>
            <p className="font-mono-code text-[10px] text-[#78716c]">
              Nodes: {dag?.nodes.length ?? 0} · Edges: {dag?.edges.length ?? 0} · Specs:{' '}
              {dag?.steeringBindings.length ?? 0}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-lg p-1 text-[#78716c] hover:bg-[#ebe8e1] hover:text-[#1e1d1b]"
          aria-label="DAG Inspector 닫기"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Spatial Steering Bindings Summary */}
      <div className="border-b border-[#e5e2db] bg-[#fffdf7] px-4 py-3">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="font-mono-code text-[10px] font-semibold tracking-wider text-[#92400e] uppercase">
            Active Spatial Steering Constraints
          </span>
          <button
            type="button"
            onClick={onRefresh}
            className="cursor-pointer font-mono-code text-[10px] text-[#57534e] underline hover:text-[#1e1d1b]"
          >
            새로고침
          </button>
        </div>
        {!dag || dag.steeringBindings.length === 0 ? (
          <p className="text-[11.5px] text-[#78716c]">
            연결된 제약 조건이 없습니다. StickySpecNode를 ConceptNode 옆(160px 이내)에 두거나 화살표로 연결하세요.
          </p>
        ) : (
          <ul className="chalk-scroll max-h-[120px] space-y-1.5 overflow-y-auto">
            {dag.steeringBindings.map((b) => (
              <li
                key={`${b.stickyId}-${b.conceptId}`}
                className="rounded-lg border border-yellow-400/70 bg-yellow-50 px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex items-center justify-between gap-2 font-mono-code text-[10px] text-[#854d0e]">
                  <span className="inline-flex items-center gap-1 truncate font-semibold">
                    {b.linkMode === 'arrow' ? (
                      <Link2 className="h-3 w-3 shrink-0" />
                    ) : (
                      <Anchor className="h-3 w-3 shrink-0" />
                    )}
                    {b.linkMode === 'arrow' ? 'arrow' : `proximity (${b.distancePx}px)`}
                  </span>
                  <span className="truncate text-[#713f12]">→ {b.conceptTitle}</span>
                </div>
                <p className="mt-0.5 line-clamp-2 font-medium text-[#422006]">
                  {b.instruction}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 border-b border-[#e5e2db] bg-white px-4 py-2">
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#d6d3cd] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#f8fafc]"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? '복사됨' : 'JSON 복사'}</span>
        </button>
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#d6d3cd] bg-white px-2 py-1 text-[11px] font-medium text-[#334155] hover:bg-[#f8fafc]"
        >
          <Download className="h-3 w-3" />
          <span>다운로드</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (!editMode) {
              setImportDraft(jsonString)
            }
            setEditMode((v) => !v)
            setErrorMsg('')
          }}
          className={`ml-auto inline-flex cursor-pointer items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium ${
            editMode
              ? 'border-[#1e1d1b] bg-[#1e1d1b] text-white'
              : 'border-[#d6d3cd] bg-white text-[#334155] hover:bg-[#f8fafc]'
          }`}
        >
          <Upload className="h-3 w-3" />
          <span>{editMode ? '보기 모드' : 'JSON 불러오기'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-[11px] text-red-700">
          {errorMsg}
        </div>
      )}

      {/* JSON View / Import Editor */}
      <div className="flex flex-1 flex-col overflow-hidden bg-[#1e293b] p-3">
        {editMode ? (
          <>
            <textarea
              value={importDraft}
              onChange={(e) => setImportDraft(e.target.value)}
              className="chalk-scroll flex-1 resize-none rounded-lg border border-slate-600 bg-slate-900 p-2.5 font-mono-code text-[10.5px] leading-relaxed text-slate-100 focus:border-blue-400 focus:outline-none"
              spellCheck={false}
            />
            <button
              type="button"
              onClick={handleApplyImport}
              className="mt-2 cursor-pointer rounded-lg bg-[#2563eb] py-1.5 text-[12px] font-semibold text-white hover:bg-[#1d4ed8]"
            >
              캔버스에 역직렬화 적용
            </button>
          </>
        ) : (
          <pre
            className="chalk-scroll flex-1 overflow-auto font-mono-code text-[10.5px] leading-relaxed text-slate-100"
            onWheel={(e) => e.stopPropagation()}
          >
            {jsonString}
          </pre>
        )}
      </div>
    </aside>
  )
}
