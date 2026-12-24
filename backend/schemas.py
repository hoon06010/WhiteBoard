from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Union
from pydantic import BaseModel, Field


AgentTaskStatus = Literal["pending", "running", "completed", "error"]
EdgeStyle = Literal["solid", "dashed"]
SteeringLinkMode = Literal["arrow", "proximity", "none"]


# ---------------------------------------------------------------------------
# Canvas Action Schema Tool Definitions (5 Function-Calling Tools)
# ---------------------------------------------------------------------------

class DrawConceptNodeArgs(BaseModel):
    id: str
    title: str
    latex: str
    tensor_shape: str
    x: float
    y: float
    summary: str = ""
    step_badge: str = "CONCEPT"


class ConnectNodesArgs(BaseModel):
    from_id: str
    to_id: str
    style: EdgeStyle = "solid"
    label: str = ""


class CreateQnABranchArgs(BaseModel):
    parent_id: str
    target_excerpt: str
    question: str
    explanation: str
    example_latex: str = ""


class ConvertToAgentTaskArgs(BaseModel):
    concept_node_ids: List[str]
    sticky_spec_ids: List[str]
    task_id: Optional[str] = None
    title: Optional[str] = None


class CodePreviewPayload(BaseModel):
    io_signature: str = ""
    code_diff: str = ""
    test_log: str = ""
    hidden_impl_summary: str = ""


class UpdateTaskStatusArgs(BaseModel):
    task_id: str
    status: AgentTaskStatus
    summary: str
    code_preview: Optional[Union[CodePreviewPayload, str]] = None


class CanvasToolCallModel(BaseModel):
    tool: Literal[
        "draw_concept_node",
        "connect_nodes",
        "create_qna_branch",
        "convert_to_agent_task",
        "update_task_status",
    ]
    args: Dict[str, Any]


# ---------------------------------------------------------------------------
# DAG Serialization Models
# ---------------------------------------------------------------------------

class SteeringBindingModel(BaseModel):
    stickyId: str
    conceptId: str
    conceptTitle: str
    instruction: str
    priority: Literal["high", "normal"] = "high"
    linkMode: Literal["arrow", "proximity"] = "proximity"
    distancePx: float = 0.0


class CanvasDAGNodeModel(BaseModel):
    id: str
    type: str
    x: float
    y: float
    props: Dict[str, Any] = Field(default_factory=dict)


class CanvasDAGEdgeModel(BaseModel):
    id: str
    fromId: str
    toId: str
    style: EdgeStyle = "solid"
    label: str = ""


class CanvasDAGPayload(BaseModel):
    version: str = "1.0"
    exportedAt: str = ""
    nodes: List[CanvasDAGNodeModel] = Field(default_factory=list)
    edges: List[CanvasDAGEdgeModel] = Field(default_factory=list)
    steeringBindings: List[SteeringBindingModel] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# API Request / Response Models
# ---------------------------------------------------------------------------

class ChalkTalkRequest(BaseModel):
    title: str = "Paper Architecture Study"
    text: str
    base_x: float = 80.0
    base_y: float = 860.0
    id_prefix: Optional[str] = None


class ChalkTalkResponse(BaseModel):
    provider: str
    model: str
    tool_calls: List[CanvasToolCallModel]


class PinpointQnARequest(BaseModel):
    parent_id: str
    parent_title: str = ""
    parent_summary: str = ""
    parent_latex: str = ""
    parent_tensor_shape: str = ""
    target_excerpt: str
    question: str


class PinpointQnAResponse(BaseModel):
    provider: str
    model: str
    tool_calls: List[CanvasToolCallModel]


class AgentRunRequest(BaseModel):
    dag: CanvasDAGPayload
    selected_concept_ids: Optional[List[str]] = None
    selected_sticky_ids: Optional[List[str]] = None
    force_task_id: Optional[str] = None
