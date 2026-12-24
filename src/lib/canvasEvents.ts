import type { AgentTaskStatus, PinpointAskRequestContext } from '../types/canvas'

export interface TaskActionEventDetail {
  taskId: string
  action: 'rerun' | 'simulate-error' | 'mark-complete'
  nextStatus?: AgentTaskStatus
}

const PINPOINT_EVENT = 'chalkos:request-pinpoint-qna'
const TASK_ACTION_EVENT = 'chalkos:task-action'

export function emitPinpointAsk(detail: PinpointAskRequestContext): void {
  window.dispatchEvent(new CustomEvent<PinpointAskRequestContext>(PINPOINT_EVENT, { detail }))
}

export function onPinpointAsk(handler: (detail: PinpointAskRequestContext) => void): () => void {
  const listener = (event: Event) => {
    const custom = event as CustomEvent<PinpointAskRequestContext>
    handler(custom.detail)
  }
  window.addEventListener(PINPOINT_EVENT, listener)
  return () => window.removeEventListener(PINPOINT_EVENT, listener)
}

export function emitTaskAction(detail: TaskActionEventDetail): void {
  window.dispatchEvent(new CustomEvent<TaskActionEventDetail>(TASK_ACTION_EVENT, { detail }))
}

export function onTaskAction(handler: (detail: TaskActionEventDetail) => void): () => void {
  const listener = (event: Event) => {
    const custom = event as CustomEvent<TaskActionEventDetail>
    handler(custom.detail)
  }
  window.addEventListener(TASK_ACTION_EVENT, listener)
  return () => window.removeEventListener(TASK_ACTION_EVENT, listener)
}
