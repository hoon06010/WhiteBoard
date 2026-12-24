import asyncio
import json
import unittest
from typing import Any, Dict, List

from backend.main import agent_run_stream, chalktalk, chalktalk_stream, health, pinpoint_qna
from backend.schemas import (
    AgentRunRequest,
    CanvasDAGNodeModel,
    CanvasDAGPayload,
    ChalkTalkRequest,
    PinpointQnARequest,
    SteeringBindingModel,
)


async def _collect_sse(response) -> List[Dict[str, Any]]:
    chunks: List[str] = []
    async for raw in response.body_iterator:
        chunks.append(raw.decode("utf-8") if isinstance(raw, bytes) else str(raw))
    joined = "".join(chunks)
    events: List[Dict[str, Any]] = []
    for block in joined.strip().split("\n\n"):
        if not block.strip():
            continue
        ev_type = ""
        ev_data = ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev_type = line.split(":", 1)[1].strip()
            elif line.startswith("data:"):
                ev_data = line.split(":", 1)[1].strip()
        if ev_type and ev_data:
            events.append({"event": ev_type, "data": json.loads(ev_data)})
    return events


class BackendBridgeTests(unittest.TestCase):
    def test_health(self):
        data = asyncio.run(health())
        self.assertEqual(data["status"], "ok")
        self.assertIn("provider", data)
        self.assertIn("model", data)

    def test_chalktalk_transformer_and_generic(self):
        res = asyncio.run(
            chalktalk(
                ChalkTalkRequest(
                    title="Attention Is All You Need",
                    text="Multi-Head Scaled Dot-Product Attention projects [B, T, D] into Q, K, V [B, H, T, d_k].",
                )
            )
        )
        tools = [c.tool for c in res.tool_calls]
        self.assertIn("draw_concept_node", tools)
        self.assertIn("connect_nodes", tools)

        generic = asyncio.run(
            chalktalk(
                ChalkTalkRequest(
                    title="Custom State Space Paper",
                    text="First we encode tokens into latent slots [B, T, D]. Second we apply recurrent gating. Third we decode outputs [B, T, C].",
                )
            )
        )
        self.assertGreaterEqual(len(generic.tool_calls), 3)

    def test_chalktalk_stream_sse(self):
        resp = asyncio.run(
            chalktalk_stream(
                ChalkTalkRequest(
                    title="Sparse MoE",
                    text="Dynamic Top-2 Router routes each token to 2 experts with auxiliary load-balancing loss.",
                )
            )
        )
        events = asyncio.run(_collect_sse(resp))
        names = [e["event"] for e in events]
        self.assertEqual(names[0], "meta")
        self.assertIn("tool_call", names)
        self.assertEqual(names[-1], "done")

    def test_pinpoint_qna(self):
        res = asyncio.run(
            pinpoint_qna(
                PinpointQnARequest(
                    parent_id="concept_attn",
                    parent_title="Scaled Dot-Product Attention",
                    target_excerpt="\\sqrt{d_k}",
                    question="왜 루트 d_k로 나누나요?",
                )
            )
        )
        self.assertEqual(len(res.tool_calls), 1)
        self.assertEqual(res.tool_calls[0].tool, "create_qna_branch")
        self.assertTrue(res.tool_calls[0].args.get("example_latex"))

    def test_agent_run_stream_router_and_error_branch(self):
        dag = CanvasDAGPayload(
            nodes=[
                CanvasDAGNodeModel(
                    id="concept_ffn",
                    type="concept-node",
                    x=500,
                    y=100,
                    props={"title": "FFN Layer", "tensorShape": "[B, T, D] -> [B, T, D]"},
                ),
                CanvasDAGNodeModel(
                    id="sticky_1",
                    type="sticky-spec-node",
                    x=520,
                    y=460,
                    props={"instruction": "Dynamic Top-2 Router 추가"},
                ),
            ],
            steeringBindings=[
                SteeringBindingModel(
                    stickyId="sticky_1",
                    conceptId="concept_ffn",
                    conceptTitle="FFN Layer",
                    instruction="Dynamic Top-2 Router 추가",
                    priority="high",
                    linkMode="arrow",
                    distancePx=0,
                )
            ],
        )
        resp = asyncio.run(agent_run_stream(AgentRunRequest(dag=dag)))
        events = asyncio.run(_collect_sse(resp))
        tool_events = [e["data"] for e in events if e["event"] == "tool_call"]
        self.assertEqual(tool_events[0]["tool"], "convert_to_agent_task")
        self.assertEqual(tool_events[1]["args"]["status"], "running")
        self.assertEqual(tool_events[2]["args"]["status"], "completed")
        self.assertIn("DynamicTopKRouter", tool_events[2]["args"]["code_preview"]["code_diff"])

        # Conflict / Error path
        dag_err = dag.model_copy(deep=True)
        dag_err.nodes[1].props["instruction"] = "[에러 테스트] shape 충돌 발생"
        resp_err = asyncio.run(agent_run_stream(AgentRunRequest(dag=dag_err)))
        err_events = [e["data"] for e in asyncio.run(_collect_sse(resp_err)) if e["event"] == "tool_call"]
        self.assertEqual(err_events[-1]["args"]["status"], "error")


if __name__ == "__main__":
    unittest.main()
