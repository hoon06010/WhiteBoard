import type {
  CanvasDAG,
  CanvasToolCall,
  HealthResponse,
  PinpointAskRequestContext,
} from '../types/canvas'
import {
  localBuildAgentRunSteps,
  localGenerateChalkTalk,
  localGeneratePinpointQnA,
} from './localFallbackEngine'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

export async function fetchHealth(): Promise<HealthResponse> {
  const resp = await fetch('/api/health')
  if (!resp.ok) {
    throw new Error(`Health check failed: ${resp.status}`)
  }
  return (await resp.json()) as HealthResponse
}

async function consumeSSE(
  resp: Response,
  onToolCall: (call: CanvasToolCall) => void,
  onMeta?: (meta: { provider: string; model: string; total: number }) => void,
): Promise<void> {
  if (!resp.ok || !resp.body) {
    throw new Error(`SSE stream failed: ${resp.status}`)
  }
  const reader = resp.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    let boundary = buffer.indexOf('\n\n')
    while (boundary !== -1) {
      const rawBlock = buffer.slice(0, boundary).trim()
      buffer = buffer.slice(boundary + 2)
      boundary = buffer.indexOf('\n\n')

      if (!rawBlock) continue
      let eventType = ''
      let dataLine = ''
      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) {
          eventType = line.slice(6).trim()
        } else if (line.startsWith('data:')) {
          dataLine = line.slice(5).trim()
        }
      }
      if (!eventType || !dataLine) continue
      try {
        const parsed = JSON.parse(dataLine)
        if (eventType === 'meta' && onMeta) {
          onMeta(parsed)
        } else if (eventType === 'tool_call') {
          onToolCall(parsed as CanvasToolCall)
        }
      } catch {
        // Ignore malformed SSE chunk
      }
    }
  }
}

export async function streamChalkTalk(
  payload: { title: string; text: string; base_x: number; base_y: number },
  onToolCall: (call: CanvasToolCall) => void,
  onMeta?: (meta: { provider: string; model: string; total: number }) => void,
): Promise<void> {
  try {
    const resp = await fetch('/api/chalktalk/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    await consumeSSE(resp, onToolCall, onMeta)
    return
  } catch {
    // Graceful local fallback when backend POST is unavailable (e.g. standalone/sandboxed preview)
  }

  const calls = localGenerateChalkTalk(payload)
  onMeta?.({ provider: 'local-fallback', model: 'chalk-deterministic-ts', total: calls.length })
  for (const call of calls) {
    onToolCall(call)
    await delay(220)
  }
}

export async function requestPinpointQnA(
  context: PinpointAskRequestContext,
  question: string,
): Promise<CanvasToolCall[]> {
  try {
    const resp = await fetch('/api/qna', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        parent_id: context.parentId,
        parent_title: context.parentTitle,
        parent_summary: context.parentSummary,
        parent_latex: context.parentLatex,
        parent_tensor_shape: context.parentTensorShape,
        target_excerpt: context.targetExcerpt,
        question,
      }),
    })
    if (resp.ok) {
      const data = (await resp.json()) as { tool_calls: CanvasToolCall[] }
      return data.tool_calls
    }
  } catch {
    // Graceful local fallback
  }

  await delay(180)
  return localGeneratePinpointQnA(context, question)
}

export async function streamAgentRun(
  payload: {
    dag: CanvasDAG
    selected_concept_ids?: string[]
    selected_sticky_ids?: string[]
    force_task_id?: string
  },
  onToolCall: (call: CanvasToolCall) => void,
  onMeta?: (meta: { provider: string; model: string; total: number }) => void,
): Promise<void> {
  try {
    const resp = await fetch('/api/agent/run-stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    await consumeSSE(resp, onToolCall, onMeta)
    return
  } catch {
    // Graceful local fallback
  }

  const steps = localBuildAgentRunSteps(payload)
  onMeta?.({ provider: 'local-fallback', model: 'chalk-deterministic-ts', total: steps.length })
  for (let i = 0; i < steps.length; i += 1) {
    onToolCall(steps[i])
    await delay(i === 0 ? 450 : i === 1 ? 900 : 120)
  }
}
