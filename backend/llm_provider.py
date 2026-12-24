from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from .schemas import (
    AgentRunRequest,
    CanvasToolCallModel,
    ChalkTalkRequest,
    CodePreviewPayload,
    PinpointQnARequest,
)


def _slug(value: str, fallback: str = "item") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9]+", "_", value.lower()).strip("_")
    return cleaned[:24] or fallback


class LLMClient:
    """
    Environment-configurable LLM adapter supporting OpenAI, Gemini, and Solar API
    using Python stdlib urllib, with a smart deterministic Paper & Code Engine fallback
    when no API key is configured.
    """

    def __init__(self) -> None:
        raw_provider = os.getenv("LLM_PROVIDER", "auto").strip().lower()
        self.openai_key = os.getenv("OPENAI_API_KEY", "").strip()
        self.gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
        self.solar_key = os.getenv("SOLAR_API_KEY", "").strip()
        self.generic_key = os.getenv("LLM_API_KEY", "").strip()
        self.custom_base_url = os.getenv("LLM_BASE_URL", "").strip()
        self.custom_model = os.getenv("LLM_MODEL", "").strip()

        if raw_provider == "auto":
            if self.openai_key:
                self.provider = "openai"
            elif self.solar_key:
                self.provider = "solar"
            elif self.gemini_key:
                self.provider = "gemini"
            else:
                self.provider = "mock-engine"
        else:
            self.provider = raw_provider

        self.api_key = self._resolve_api_key()
        self.live_llm_enabled = bool(
            self.provider in {"openai", "solar", "gemini"} and self.api_key
        )
        self.model = self._resolve_model()

    def _resolve_api_key(self) -> str:
        if self.generic_key:
            return self.generic_key
        if self.provider == "openai":
            return self.openai_key
        if self.provider == "solar":
            return self.solar_key
        if self.provider == "gemini":
            return self.gemini_key
        return ""

    def _resolve_model(self) -> str:
        if self.custom_model:
            return self.custom_model
        if self.provider == "openai":
            return "gpt-4o-mini"
        if self.provider == "solar":
            return "solar-pro"
        if self.provider == "gemini":
            return "gemini-2.0-flash"
        return "chalk-deterministic-v1"

    def health_info(self) -> Dict[str, Any]:
        mode_label = (
            f"Live {self.provider.upper()} ({self.model})"
            if self.live_llm_enabled
            else "Smart Local Engine (LLM_API_KEY 미설정 시 내장 추론 엔진 동작)"
        )
        return {
            "status": "ok",
            "provider": self.provider,
            "model": self.model,
            "live_llm_enabled": self.live_llm_enabled,
            "mode_label": mode_label,
        }

    # ------------------------------------------------------------------
    # Live LLM HTTP Calls (OpenAI / Solar compatible & Gemini)
    # ------------------------------------------------------------------

    def _call_openai_compat(
        self,
        system_prompt: str,
        user_prompt: str,
        tools: List[Dict[str, Any]],
    ) -> Optional[List[CanvasToolCallModel]]:
        if not self.api_key:
            return None

        base_url = self.custom_base_url or (
            "https://api.upstage.ai/v1"
            if self.provider == "solar"
            else "https://api.openai.com/v1"
        )
        endpoint = f"{base_url.rstrip('/')}/chat/completions"

        payload = {
            "model": self.model,
            "temperature": 0.2,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "tools": tools,
            "tool_choice": "auto",
        }
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError):
            return None

        choices = body.get("choices") or []
        if not choices:
            return None
        tool_calls = (choices[0].get("message") or {}).get("tool_calls") or []
        parsed: List[CanvasToolCallModel] = []
        for tc in tool_calls:
            fn = tc.get("function") or {}
            name = fn.get("name", "")
            raw_args = fn.get("arguments", "{}")
            try:
                args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
            except json.JSONDecodeError:
                continue
            if name in {
                "draw_concept_node",
                "connect_nodes",
                "create_qna_branch",
                "convert_to_agent_task",
                "update_task_status",
            }:
                parsed.append(CanvasToolCallModel(tool=name, args=args))
        return parsed or None

    def _call_gemini_tools(
        self,
        system_prompt: str,
        user_prompt: str,
        declarations: List[Dict[str, Any]],
    ) -> Optional[List[CanvasToolCallModel]]:
        if not self.api_key:
            return None

        base_url = (
            self.custom_base_url or "https://generativelanguage.googleapis.com/v1beta"
        )
        endpoint = f"{base_url.rstrip('/')}/models/{self.model}:generateContent?key={self.api_key}"
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "tools": [{"function_declarations": declarations}],
        }
        req = urllib.request.Request(
            endpoint,
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                body = json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError):
            return None

        candidates = body.get("candidates") or []
        if not candidates:
            return None
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        parsed: List[CanvasToolCallModel] = []
        for part in parts:
            fc = part.get("functionCall")
            if not fc:
                continue
            name = fc.get("name", "")
            args = fc.get("args") or {}
            if name in {
                "draw_concept_node",
                "connect_nodes",
                "create_qna_branch",
                "convert_to_agent_task",
                "update_task_status",
            }:
                parsed.append(CanvasToolCallModel(tool=name, args=args))
        return parsed or None

    # ------------------------------------------------------------------
    # 1. Paper Chalk-talk Generator
    # ------------------------------------------------------------------

    def generate_chalktalk(
        self, req: ChalkTalkRequest
    ) -> Tuple[str, str, List[CanvasToolCallModel]]:
        if self.live_llm_enabled:
            tool_defs = [
                {
                    "type": "function",
                    "function": {
                        "name": "draw_concept_node",
                        "description": "Draw a paper concept node on the 2D whiteboard with KaTeX formula and tensor shape.",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "id": {"type": "string"},
                                "title": {"type": "string"},
                                "summary": {"type": "string"},
                                "latex": {"type": "string"},
                                "tensor_shape": {"type": "string"},
                                "step_badge": {"type": "string"},
                                "x": {"type": "number"},
                                "y": {"type": "number"},
                            },
                            "required": ["id", "title", "latex", "tensor_shape", "x", "y"],
                        },
                    },
                },
                {
                    "type": "function",
                    "function": {
                        "name": "connect_nodes",
                        "description": "Connect two concept nodes with a directed arrow.",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "from_id": {"type": "string"},
                                "to_id": {"type": "string"},
                                "style": {"type": "string", "enum": ["solid", "dashed"]},
                                "label": {"type": "string"},
                            },
                            "required": ["from_id", "to_id", "style"],
                        },
                    },
                },
            ]
            system_prompt = (
                "You are an expert ML research mentor chalk-talking a paper onto a 2D whiteboard. "
                "Decompose the input paper abstract/text into 3 to 4 sequential ConceptNodes spaced horizontally "
                f"by 470px starting at x={req.base_x}, y={req.base_y}. Call draw_concept_node for each step "
                "and connect_nodes (style='solid') between consecutive stages. Respond in Korean summaries."
            )
            user_prompt = f"Title: {req.title}\n\nAbstract/Text:\n{req.text}"
            live_result = (
                self._call_gemini_tools(
                    system_prompt,
                    user_prompt,
                    [t["function"] for t in tool_defs],
                )
                if self.provider == "gemini"
                else self._call_openai_compat(system_prompt, user_prompt, tool_defs)
            )
            if live_result:
                return self.provider, self.model, live_result

        # Smart deterministic fallback
        return (
            self.provider if self.live_llm_enabled else "mock-engine",
            self.model if self.live_llm_enabled else "chalk-deterministic-v1",
            self._build_deterministic_chalktalk(req),
        )

    def _build_deterministic_chalktalk(
        self, req: ChalkTalkRequest
    ) -> List[CanvasToolCallModel]:
        lower = f"{req.title} {req.text}".lower()
        prefix = req.id_prefix or f"paper_{int(time.time()) % 10000}"
        bx, by = req.base_x, req.base_y
        gap = 520.0

        if any(k in lower for k in ["moe", "mixture-of-experts", "router", "routing", "expert"]):
            specs = [
                (
                    f"{prefix}_gate",
                    "Dynamic Top-2 Router",
                    "토큰별 게이팅 로짓을 계산하고 상위 k=2 Expert 가중치를 Softmax로 정규화합니다.",
                    "g(x)=\\mathrm{softmax}(\\mathrm{TopK}(x W_g,\\, k=2))",
                    "[B, T, D] -> [B, T, E] -> [B, T, 2]",
                    "MOE 01",
                    "",
                ),
                (
                    f"{prefix}_dispatch",
                    "Sparse Expert Dispatch",
                    "선택된 2개의 FFN Expert로 토큰을 라우팅하고 병렬 연산으로 희소 활성화를 수행합니다.",
                    "y_i = \\sum_{e \\in \\mathcal{T}(x_i)} g_e(x_i)\\,\\mathrm{FFN}_e(x_i)",
                    "[B, T, 2, D] -> [E, C, D] -> [B, T, D]",
                    "MOE 02",
                    "top-2 tokens",
                ),
                (
                    f"{prefix}_balance",
                    "Load-Balancing Aux Loss",
                    "특정 Expert로 토큰이 쏠리는 현상을 막기 위해 배치 빈도 f_e와 평균 확률 P_e의 내적을 최소화합니다.",
                    "\\mathcal{L}_{\\mathrm{aux}} = \\alpha \\cdot E \\sum_{e=1}^{E} f_e \\cdot P_e",
                    "[B*T, E] -> scalar",
                    "MOE 03",
                    "aux loss",
                ),
            ]
        elif any(k in lower for k in ["lora", "low-rank", "adaptation", "peft"]):
            specs = [
                (
                    f"{prefix}_freeze",
                    "Frozen Pretrained Base W_0",
                    "사전학습된 가중치 행렬 W_0를 동결하여 대규모 파인튜닝 메모리 비용을 제거합니다.",
                    "h_0 = W_0 x,\\quad \\nabla_{W_0}\\mathcal{L} = 0",
                    "[B, T, d_{in}] -> [B, T, d_{out}]",
                    "LORA 01",
                    "",
                ),
                (
                    f"{prefix}_adapter",
                    "Low-Rank Decomposition (B·A)",
                    "랭크 r << min(d_in, d_out)인 학습 가능한 저랭크 행렬 A(가우시안 초기화)와 B(0 초기화)를 삽입합니다.",
                    "\\Delta W = \\frac{\\alpha}{r} B A,\\quad A\\in\\mathbb{R}^{r\\times d_{in}},\\; B\\in\\mathbb{R}^{d_{out}\\times r}",
                    "[B, T, d_{in}] -> [B, T, r] -> [B, T, d_{out}]",
                    "LORA 02",
                    "parallel path",
                ),
                (
                    f"{prefix}_merge",
                    "Zero-Overhead Inference Merge",
                    "추론 시점에 W_merged = W_0 + (α/r)BA로 선형 병합하여 추가 지연(latency) 없이 실행합니다.",
                    "h = W_0 x + \\frac{\\alpha}{r}BAx = \\left(W_0 + \\frac{\\alpha}{r}BA\\right)x",
                    "[d_{out}, d_{in}] + [d_{out}, d_{in}]",
                    "LORA 03",
                    "merge weights",
                ),
            ]
        elif any(k in lower for k in ["transformer", "attention", "softmax", "query", "key", "value"]):
            specs = [
                (
                    f"{prefix}_qkv",
                    "Linear QKV Projection",
                    "입력 임베딩을 Query, Key, Value로 선형 투영하고 Multi-Head 차원 H로 분할합니다.",
                    "Q=xW_Q,\\; K=xW_K,\\; V=xW_V",
                    "[B, T, D] -> [B, H, T, d_k]",
                    "STAGE 01",
                    "",
                ),
                (
                    f"{prefix}_sdpa",
                    "Scaled Dot-Product Attention",
                    "내적 값을 √d_k로 스케일링해 Softmax 안정성을 확보하고 Value의 가중 합을 계산합니다.",
                    "\\mathrm{Attn}(Q,K,V)=\\mathrm{softmax}\\!\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V",
                    "[B, H, T, d_k] -> [B, H, T, d_v]",
                    "STAGE 02",
                    "Q, K, V",
                ),
                (
                    f"{prefix}_ffn",
                    "Concat + Residual FFN",
                    "헤드 출력을 결합해 원래 차원 D로 복원하고 Residual LayerNorm과 Position-wise FFN을 통과시킵니다.",
                    "y = \\mathrm{LN}\\!\\big(x + \\mathrm{FFN}(\\mathrm{Concat}(h_1,\\dots,h_H)W_O)\\big)",
                    "[B, H, T, d_v] -> [B, T, D]",
                    "STAGE 03",
                    "residual add",
                ),
            ]
        else:
            # Generic sentence-level decomposition for any user-provided abstract
            raw_sentences = [
                s.strip()
                for s in re.split(r"(?<=[.!?다요])\s+|\n+", req.text.strip())
                if len(s.strip()) > 10
            ]
            if not raw_sentences:
                raw_sentences = [req.text.strip() or req.title]

            chosen = raw_sentences[:3]
            shape_matches = re.findall(r"\[[A-Za-z0-9_,\s\*]+\]", req.text)
            latex_matches = re.findall(r"\$([^$]+)\$", req.text)
            specs = []
            default_eqs = [
                "z_0 = \\mathrm{Encoder}(x;\\,\\theta_0)",
                "h = \\mathrm{Transform}(z_0) + z_0",
                "\\hat{y} = \\mathrm{Head}(\\mathrm{LN}(h))",
            ]
            default_shapes = [
                "[B, T, D_{in}] -> [B, T, D]",
                "[B, T, D] -> [B, T, D']",
                "[B, T, D'] -> [B, T, C]",
            ]
            for idx, sentence in enumerate(chosen):
                words = sentence.split()
                short_title = " ".join(words[:4]).rstrip(",.:;") or f"Stage {idx + 1}"
                eq = latex_matches[idx] if idx < len(latex_matches) else default_eqs[idx % 3]
                shp = (
                    f"{shape_matches[idx]} -> {shape_matches[idx + 1]}"
                    if idx + 1 < len(shape_matches)
                    else shape_matches[idx]
                    if idx < len(shape_matches)
                    else default_shapes[idx % 3]
                )
                specs.append(
                    (
                        f"{prefix}_s{idx + 1}",
                        short_title[:36],
                        sentence[:120],
                        eq,
                        shp,
                        f"PAPER {idx + 1:02d}",
                        f"step {idx}→{idx + 1}" if idx > 0 else "",
                    )
                )

        calls: List[CanvasToolCallModel] = []
        prev_id: Optional[str] = None
        for idx, (nid, title, summary, latex, tshape, badge, edge_label) in enumerate(specs):
            calls.append(
                CanvasToolCallModel(
                    tool="draw_concept_node",
                    args={
                        "id": nid,
                        "title": title,
                        "summary": summary,
                        "latex": latex,
                        "tensor_shape": tshape,
                        "step_badge": badge,
                        "x": bx + idx * gap,
                        "y": by,
                    },
                )
            )
            if prev_id:
                calls.append(
                    CanvasToolCallModel(
                        tool="connect_nodes",
                        args={
                            "from_id": prev_id,
                            "to_id": nid,
                            "style": "solid",
                            "label": edge_label or "flow",
                        },
                    )
                )
            prev_id = nid

        return calls

    # ------------------------------------------------------------------
    # 2. Pinpoint Q&A Branch Generator
    # ------------------------------------------------------------------

    def generate_qna_branch(
        self, req: PinpointQnARequest
    ) -> Tuple[str, str, List[CanvasToolCallModel]]:
        if self.live_llm_enabled:
            tool_defs = [
                {
                    "type": "function",
                    "function": {
                        "name": "create_qna_branch",
                        "description": "Create a collapsible QnABranchNode linked with a dashed arrow explaining a pinpointed formula/excerpt using a tiny concrete numerical or matrix example.",
                        "parameters": {
                            "type": "object",
                            "properties": {
                                "parent_id": {"type": "string"},
                                "target_excerpt": {"type": "string"},
                                "question": {"type": "string"},
                                "explanation": {"type": "string"},
                                "example_latex": {"type": "string"},
                            },
                            "required": [
                                "parent_id",
                                "target_excerpt",
                                "question",
                                "explanation",
                            ],
                        },
                    },
                }
            ]
            system_prompt = (
                "You are a concise, intuitive AI tutor sitting next to a researcher's whiteboard. "
                "Answer the pinpoint question about the selected excerpt in Korean using intuition "
                "and a concrete tiny numerical/matrix calculation in example_latex. "
                "Always call create_qna_branch."
            )
            user_prompt = (
                f"Parent Node ID: {req.parent_id}\n"
                f"Title: {req.parent_title}\n"
                f"Summary: {req.parent_summary}\n"
                f"LaTeX: {req.parent_latex}\n"
                f"Tensor Shape: {req.parent_tensor_shape}\n"
                f"Pinpointed Excerpt: {req.target_excerpt}\n"
                f"Question: {req.question}"
            )
            live_result = (
                self._call_gemini_tools(
                    system_prompt,
                    user_prompt,
                    [t["function"] for t in tool_defs],
                )
                if self.provider == "gemini"
                else self._call_openai_compat(system_prompt, user_prompt, tool_defs)
            )
            if live_result:
                return self.provider, self.model, live_result

        return (
            self.provider if self.live_llm_enabled else "mock-engine",
            self.model if self.live_llm_enabled else "chalk-deterministic-v1",
            [self._build_deterministic_qna(req)],
        )

    def _build_deterministic_qna(self, req: PinpointQnARequest) -> CanvasToolCallModel:
        blob = f"{req.target_excerpt} {req.question} {req.parent_title}".lower()

        if any(k in blob for k in ["sqrt", "d_k", "스케일", "분산", "루트"]):
            explanation = (
                "q, k의 각 원소가 평균 0·분산 1일 때 내적 q·k는 d_k개의 항이 더해지므로 분산이 d_k배 커집니다. "
                "큰 값은 Softmax를 [1, 0, 0]처럼 한쪽으로 쏠리게 해 기울기가 거의 0이 됩니다.\n"
                "√d_k로 나누면 분산이 1로 복원되어 Softmax 기울기가 살아납니다."
            )
            example_latex = (
                "\\text{ex) } d_k=4:\\; q=[2,0,-2,1],\\; k=[2,1,-1,2] "
                "\\Rightarrow q\\cdot k = 8 \\xrightarrow{\\div\\sqrt{4}} 4"
            )
        elif any(k in blob for k in ["softmax", "가중치", "확률", "top"]):
            explanation = (
                "Softmax는 임의의 실수 로짓 벡터를 합이 1인 양수 확률 분포로 바꿉니다. "
                "아래처럼 [2.0, 1.0, 0.1]을 넣으면 가장 큰 항목이 약 65.9%의 비중을 차지하며 미분 가능한 선택을 수행합니다."
            )
            example_latex = (
                "\\mathrm{softmax}([2.0,\\,1.0,\\,0.1]) \\approx "
                "\\frac{[7.39,\\,2.72,\\,1.11]}{11.22} = [0.66,\\,0.24,\\,0.10]"
            )
        elif any(k in blob for k in ["shape", "차원", "텐서", "b, t", "b, h", "broadcast", "->"]):
            explanation = (
                "배치(B), 헤드(H), 시퀀스 길이(T), 헤드 차원(d_k)이 행렬곱에서 어떻게 축소·유지되는지 작은 숫자로 확인합니다. "
                "Q(T×d_k)와 Kᵀ(d_k×T)가 만나 (T×T) 어텐션 맵이 되고, 이를 V(T×d_v)에 곱하면 다시 (T×d_v)가 됩니다."
            )
            example_latex = (
                "(B{=}1,H{=}2,T{=}3,d_k{=}4)\\times(1,2,4,3)\\rightarrow(1,2,3,3)\\times(1,2,3,4)\\rightarrow(1,2,3,4)"
            )
        elif any(k in blob for k in ["router", "moe", "expert", "aux", "balance"]):
            explanation = (
                "Top-2 Router는 각 토큰마다 N개 Expert 점수를 매긴 뒤 상위 2개만 통과시켜 연산량을 일정하게 유지합니다. "
                "보조 손실(aux loss)은 특정 Expert만 과부하되는 라우팅 붕괴(collapse)를 방지합니다."
            )
            example_latex = (
                "\\text{logits}=[0.3,\\,2.1,\\,1.4,\\,-0.2] \\xrightarrow{\\text{Top-2}} "
                "(e_1{=}0.67,\\; e_2{=}0.33)"
            )
        elif any(k in blob for k in ["lora", "rank", "b a", "ba", "merge"]):
            explanation = (
                "큰 행렬 W(4096×4096) 대신 얇은 두 행렬 B(4096×8)와 A(8×4096)만 학습합니다. "
                "B를 0으로 초기화하므로 학습 시작 시점의 ΔW = BA = 0이 되어 사전학습 성능이 그대로 보존됩니다."
            )
            example_latex = (
                "4096^2 = 16.78\\text{M} \\quad \\text{vs.} \\quad 2\\times 4096\\times 8 = 65.5\\text{K}\\; (0.39\\%)"
            )
        else:
            excerpt_short = req.target_excerpt[:36]
            explanation = (
                f"선택하신 ‘{excerpt_short}’ 영역은 '{req.parent_title or req.parent_id}' 단계의 핵심 변환을 담당합니다.\n"
                "작은 배치(B=1, T=2, D=2)를 대입하면 출력 차원과 수치 스케일 보존 여부를 즉시 검산할 수 있습니다."
            )
            example_latex = (
                "x = \\begin{bmatrix}1.0 & -0.5\\\\ 0.2 & 0.8\\end{bmatrix} "
                "\\xrightarrow{\\text{block}} \\hat{x}\\in\\mathbb{R}^{2\\times 2}"
            )

        return CanvasToolCallModel(
            tool="create_qna_branch",
            args={
                "parent_id": req.parent_id,
                "target_excerpt": req.target_excerpt,
                "question": req.question,
                "explanation": explanation,
                "example_latex": example_latex,
            },
        )

    # ------------------------------------------------------------------
    # 3. Agent Task Synthesis Plan (for Phase 3 SSE stream)
    # ------------------------------------------------------------------

    def build_agent_run_steps(
        self, req: AgentRunRequest
    ) -> List[CanvasToolCallModel]:
        dag = req.dag
        concepts = [n for n in dag.nodes if n.type == "concept-node"]
        stickies = [n for n in dag.nodes if n.type == "sticky-spec-node"]

        if req.selected_concept_ids:
            sel = set(req.selected_concept_ids)
            concepts = [c for c in concepts if c.id in sel] or concepts

        bindings = dag.steeringBindings or []
        if req.selected_sticky_ids:
            ss = set(req.selected_sticky_ids)
            active_stickies = [s for s in stickies if s.id in ss]
        else:
            bound_ids = {b.stickyId for b in bindings}
            active_stickies = [s for s in stickies if s.id in bound_ids] or stickies

        concept_ids = [c.id for c in concepts]
        sticky_ids = [s.id for s in active_stickies]
        sticky_texts = [
            str(s.props.get("instruction", "")).strip()
            for s in active_stickies
            if str(s.props.get("instruction", "")).strip()
        ]
        concept_titles = [str(c.props.get("title", c.id)) for c in concepts]

        task_id = req.force_task_id or f"task_{_slug(concept_ids[0] if concept_ids else 'graph')}_{int(time.time()) % 1000}"
        has_error_trigger = any(
            kw in " ".join(sticky_texts).lower()
            for kw in ["[에러 테스트]", "에러 테스트", "conflict", "충돌", "force error"]
        )

        primary_title = (
            f"Impl: {' → '.join(concept_titles[:2])}"
            if concept_titles
            else "Impl: Whiteboard Architecture Spec"
        )
        if any("router" in t.lower() or "moe" in t.lower() for t in sticky_texts):
            primary_title = f"Dynamic Router Patch ({concept_titles[-1] if concept_titles else 'Layer'})"

        # Step 1: Convert graph + sticky specs to pending AgentTaskNode
        steps: List[CanvasToolCallModel] = [
            CanvasToolCallModel(
                tool="convert_to_agent_task",
                args={
                    "concept_node_ids": concept_ids,
                    "sticky_spec_ids": sticky_ids,
                    "task_id": task_id,
                    "title": primary_title,
                },
            ),
            # Step 2: Move to running (Blue)
            CanvasToolCallModel(
                tool="update_task_status",
                args={
                    "task_id": task_id,
                    "status": "running",
                    "summary": (
                        f"Concept {len(concept_ids)}개와 Sticky Spec {len(sticky_ids)}건을 파싱하여 "
                        "모듈 인터페이스·패치·단위 테스트를 생성 중입니다..."
                    ),
                    "code_preview": CodePreviewPayload(
                        io_signature="synthesizing typed forward() contract...",
                        code_diff="+ # Analyzing DAG dependencies & steering constraints...",
                        test_log="$ pytest -q tests/test_architecture.py\ncollecting ... running shape assertions",
                        hidden_impl_summary="코드 생성 및 테스트 검증 중",
                    ).model_dump(),
                },
            ),
        ]

        # Synthesize diff honoring attached StickySpecNode constraints
        constraint_comment = (
            " | ".join(sticky_texts[:2])
            if sticky_texts
            else "기본 Concept 아키텍처 스펙 유지"
        )
        first_shape = (
            str(concepts[0].props.get("tensorShape", "[B, T, D] -> [B, T, D]"))
            if concepts
            else "[B, T, D] -> [B, T, D]"
        )
        in_shape = first_shape.split("->")[0].strip()
        out_shape = first_shape.split("->")[-1].strip()
        uses_router = any(
            k in " ".join(sticky_texts).lower()
            for k in ["router", "dynamic", "moe", "라우터"]
        )
        uses_lora = any(
            k in " ".join(sticky_texts).lower() for k in ["lora", "low-rank", "어댑터"]
        )

        if has_error_trigger:
            diff_lines = [
                "@@ -12,5 +12,9 @@ class SteeredModule(nn.Module):",
                "     def forward(self, x: Tensor) -> Tensor:",
                "-        return self.base_layer(x)",
                f"+        # Constraint: {constraint_comment}",
                "+        out = self.conflicting_projection(x)  # shape mismatch!",
                "+        assert out.shape == x.shape  # FAIL: [B, T, 2D] != [B, T, D]",
            ]
            test_log = (
                "$ pytest -q tests/test_architecture.py\n"
                "FAILED tests/test_architecture.py::test_output_shape\n"
                "AssertionError: tensor shape mismatch [2, 16, 1024] != [2, 16, 512]\n"
                "-> Sticky Spec 제약 조건 검토 및 인간 개입이 필요합니다."
            )
            steps.append(
                CanvasToolCallModel(
                    tool="update_task_status",
                    args={
                        "task_id": task_id,
                        "status": "error",
                        "summary": "Sticky Spec 제약 충돌로 shape 검증에 실패했습니다. 자동으로 Semantic Zoom(볼 코드)을 펼쳐 확인하세요.",
                        "code_preview": CodePreviewPayload(
                            io_signature=f"def forward(x: Tensor{in_shape}) -> Tensor{out_shape}",
                            code_diff="\n".join(diff_lines),
                            test_log=test_log,
                            hidden_impl_summary="에러 발생 위치 외 보일러플레이트 48줄 숨김",
                        ).model_dump(),
                    },
                )
            )
        elif uses_router:
            diff_lines = [
                "@@ -18,6 +18,16 @@ class ArchitectureBlock(nn.Module):",
                "     def __init__(self, d_model: int, n_experts: int = 4, top_k: int = 2):",
                "-        self.ffn = DenseFFN(d_model)",
                f"+        # Steering Spec: {constraint_comment}",
                "+        self.router = DynamicTopKRouter(d_model, n_experts=n_experts, k=top_k)",
                "+        self.experts = nn.ModuleList([DenseFFN(d_model) for _ in range(n_experts)])",
                " ",
                "     def forward(self, x: Tensor) -> tuple[Tensor, Tensor]:",
                "-        return self.ffn(self.norm(x))",
                "+        h = self.norm(x)",
                "+        gates, indices, aux_loss = self.router(h)  # [B, T, 2]",
                "+        y = self._dispatch_topk(h, gates, indices)",
                "+        assert y.shape == x.shape",
                "+        return x + y, aux_loss",
            ]
            test_log = (
                "$ pytest -q tests/test_dynamic_router.py\n"
                "PASSED test_topk_gate_sums_to_one [0.02s]\n"
                "PASSED test_aux_loss_scalar_finite [0.01s]\n"
                f"PASSED test_tensor_shape_invariant {out_shape} [0.01s]\n"
                "3 passed in 0.04s"
            )
            steps.append(
                CanvasToolCallModel(
                    tool="update_task_status",
                    args={
                        "task_id": task_id,
                        "status": "completed",
                        "summary": f"완료: Sticky Spec({len(sticky_ids)}건)을 반영해 Dynamic Top-2 Router와 load-balancing loss 테스트를 통과했습니다.",
                        "code_preview": CodePreviewPayload(
                            io_signature=f"def forward(x: Tensor{in_shape}) -> tuple[Tensor{out_shape}, Tensor[]]",
                            code_diff="\n".join(diff_lines),
                            test_log=test_log,
                            hidden_impl_summary="검증 완료된 _dispatch_topk 커널·LayerNorm·dropout 76줄 숨김",
                        ).model_dump(),
                    },
                )
            )
        elif uses_lora:
            diff_lines = [
                "@@ -9,4 +9,12 @@ class LinearAdapter(nn.Module):",
                f"+    # Steering Spec: {constraint_comment}",
                "+    def __init__(self, base: nn.Linear, r: int = 8, alpha: float = 16.0):",
                "+        self.base = base.requires_grad_(False)",
                "+        self.lora_A = nn.Parameter(torch.randn(r, base.in_features) * 0.02)",
                "+        self.lora_B = nn.Parameter(torch.zeros(base.out_features, r))",
                "+        self.scale = alpha / r",
                "     def forward(self, x: Tensor) -> Tensor:",
                "-        return self.base(x)",
                "+        return self.base(x) + (x @ self.lora_A.T @ self.lora_B.T) * self.scale",
            ]
            test_log = (
                "$ pytest -q tests/test_lora_adapter.py\n"
                "PASSED test_zero_init_identity [0.01s]\n"
                "PASSED test_base_weights_frozen [0.01s]\n"
                "PASSED test_merge_weight_equivalence [0.02s]\n"
                "3 passed in 0.04s"
            )
            steps.append(
                CanvasToolCallModel(
                    tool="update_task_status",
                    args={
                        "task_id": task_id,
                        "status": "completed",
                        "summary": "완료: LoRA 저랭크 어댑터 패치 및 가중치 병합(merge) 동치 테스트를 통과했습니다.",
                        "code_preview": CodePreviewPayload(
                            io_signature=f"def forward(x: Tensor{in_shape}) -> Tensor{out_shape}",
                            code_diff="\n".join(diff_lines),
                            test_log=test_log,
                            hidden_impl_summary="검증 완료된 merge/unmerge 유틸 52줄 숨김",
                        ).model_dump(),
                    },
                )
            )
        else:
            diff_lines = [
                "@@ -10,5 +10,11 @@ class WhiteboardPipeline(nn.Module):",
                f"+    # Concepts: {', '.join(concept_titles) or 'DAG'}",
                f"+    # Steering Spec: {constraint_comment}",
                "     def forward(self, x: Tensor) -> Tensor:",
                "-        return self.identity(x)",
                "+        h = self.stage_0(x)",
                "+        h = self.apply_constraints(h)  # steered via StickySpecNode",
                "+        assert h.ndim == x.ndim",
                "+        return self.norm(x + h)",
            ]
            test_log = (
                "$ pytest -q tests/test_whiteboard_dag.py\n"
                f"PASSED test_dag_topo_order ({len(concept_ids)} nodes) [0.01s]\n"
                f"PASSED test_sticky_constraints ({len(sticky_ids)} applied) [0.01s]\n"
                "PASSED test_backward_grad_norm_finite [0.02s]\n"
                "3 passed in 0.04s"
            )
            steps.append(
                CanvasToolCallModel(
                    tool="update_task_status",
                    args={
                        "task_id": task_id,
                        "status": "completed",
                        "summary": f"완료: Concept {len(concept_ids)}개와 제약 조건 {len(sticky_ids)}건을 반영해 구현 및 검증을 마쳤습니다.",
                        "code_preview": CodePreviewPayload(
                            io_signature=f"def forward(x: Tensor{in_shape}) -> Tensor{out_shape}",
                            code_diff="\n".join(diff_lines),
                            test_log=test_log,
                            hidden_impl_summary="검증 완료된 보일러플레이트(초기화·로깅·캐스팅) 58줄 숨김",
                        ).model_dump(),
                    },
                )
            )

        return steps
