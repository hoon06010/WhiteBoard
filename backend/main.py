from __future__ import annotations

import asyncio
import json
from typing import Any, Dict, List

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .llm_provider import LLMClient
from .schemas import (
    AgentRunRequest,
    ChalkTalkRequest,
    ChalkTalkResponse,
    PinpointQnARequest,
    PinpointQnAResponse,
)

app = FastAPI(
    title="ChalkOS — AI Shared Whiteboard Orchestration Bridge",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

llm_client = LLMClient()


class CanvasSyncHub:
    """Broadcasts serialized DAG snapshots and tool actions across connected WebSocket clients."""

    def __init__(self) -> None:
        self.connections: List[WebSocket] = []
        self.latest_dag: Dict[str, Any] = {}

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.connections.append(ws)
        if self.latest_dag:
            await ws.send_json({"type": "dag_snapshot", "payload": self.latest_dag})

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.connections:
            self.connections.remove(ws)

    async def broadcast(self, message: Dict[str, Any], exclude: WebSocket | None = None) -> None:
        stale: List[WebSocket] = []
        for conn in self.connections:
            if conn is exclude:
                continue
            try:
                await conn.send_json(message)
            except Exception:
                stale.append(conn)
        for conn in stale:
            self.disconnect(conn)


sync_hub = CanvasSyncHub()


def _sse_pack(event: str, data: Dict[str, Any]) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    return llm_client.health_info()


@app.post("/api/chalktalk", response_model=ChalkTalkResponse)
async def chalktalk(req: ChalkTalkRequest) -> ChalkTalkResponse:
    provider, model, calls = await asyncio.to_thread(llm_client.generate_chalktalk, req)
    return ChalkTalkResponse(provider=provider, model=model, tool_calls=calls)


@app.post("/api/chalktalk/stream")
async def chalktalk_stream(req: ChalkTalkRequest) -> StreamingResponse:
    provider, model, calls = await asyncio.to_thread(llm_client.generate_chalktalk, req)

    async def event_gen():
        yield _sse_pack("meta", {"provider": provider, "model": model, "total": len(calls)})
        for call in calls:
            payload = call.model_dump()
            yield _sse_pack("tool_call", payload)
            await sync_hub.broadcast({"type": "tool_call", "payload": payload})
            await asyncio.sleep(0.28)
        yield _sse_pack("done", {"count": len(calls)})

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/qna", response_model=PinpointQnAResponse)
async def pinpoint_qna(req: PinpointQnARequest) -> PinpointQnAResponse:
    provider, model, calls = await asyncio.to_thread(llm_client.generate_qna_branch, req)
    return PinpointQnAResponse(provider=provider, model=model, tool_calls=calls)


@app.post("/api/agent/run-stream")
async def agent_run_stream(req: AgentRunRequest) -> StreamingResponse:
    steps = llm_client.build_agent_run_steps(req)

    async def event_gen():
        yield _sse_pack(
            "meta",
            {
                "provider": llm_client.provider,
                "model": llm_client.model,
                "total": len(steps),
            },
        )
        for idx, call in enumerate(steps):
            payload = call.model_dump()
            yield _sse_pack("tool_call", payload)
            await sync_hub.broadcast({"type": "tool_call", "payload": payload})
            # Let the user visually watch pending -> running -> completed/error color transitions
            if idx == 0:
                await asyncio.sleep(0.55)
            elif idx == 1:
                await asyncio.sleep(1.15)
            else:
                await asyncio.sleep(0.15)
        yield _sse_pack("done", {"count": len(steps)})

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.websocket("/ws/canvas")
async def canvas_ws(ws: WebSocket) -> None:
    await sync_hub.connect(ws)
    try:
        while True:
            msg = await ws.receive_json()
            msg_type = msg.get("type")
            if msg_type == "dag_sync":
                sync_hub.latest_dag = msg.get("payload") or {}
                await sync_hub.broadcast(
                    {"type": "dag_snapshot", "payload": sync_hub.latest_dag},
                    exclude=ws,
                )
            elif msg_type == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        sync_hub.disconnect(ws)
