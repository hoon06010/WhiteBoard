import type { Editor } from 'tldraw'
import {
  connectNodes,
  convertToAgentTask,
  createQnABranch,
  createStickySpecNode,
  drawConceptNode,
  updateTaskStatus,
} from './canvasActions'

export interface PaperPreset {
  id: string
  label: string
  title: string
  abstract: string
}

export const PAPER_PRESETS: PaperPreset[] = [
  {
    id: 'transformer',
    label: 'Transformer Attention',
    title: 'Attention Is All You Need',
    abstract:
      'Transformer replaces recurrence with Multi-Head Scaled Dot-Product Attention. Input tokens [B, T, D] are projected into Q, K, V [B, H, T, d_k], scaled by 1/sqrt(d_k), normalized via softmax, aggregated with V, and processed through a position-wise Feed-Forward Network with residual LayerNorm.',
  },
  {
    id: 'moe',
    label: 'DeepSeek MoE Router',
    title: 'Sparse Mixture-of-Experts with Dynamic Routing',
    abstract:
      'Sparse MoE layers replace dense FFN blocks with a lightweight Dynamic Top-2 Router that computes gating logits over N experts for each token [B, T, D], routes tokens to top-k selected FFN experts with auxiliary load-balancing loss, and combines expert outputs via gated weighted sum.',
  },
  {
    id: 'lora',
    label: 'LoRA (PEFT)',
    title: 'Low-Rank Adaptation of Large Language Models',
    abstract:
      'LoRA freezes pretrained weights W_0 [d_out, d_in] and injects trainable rank decomposition matrices B [d_out, r] and A [r, d_in] with r << d. During forward pass, h = W_0 x + (alpha / r) B A x merges cleanly at inference time with zero extra latency.',
  },
]

/**
 * Seeds the canvas with a cohesive initial showcase demonstrating all 4 custom nodes:
 * ConceptNode (x2) -> QnABranchNode (dashed) + StickySpecNode (steering) + AgentTaskNode.
 */
export function seedInitialWhiteboard(editor: Editor): void {
  const existing = editor.getCurrentPageShapes()
  if (existing.length > 0) return

  editor.run(() => {
    drawConceptNode(editor, {
      id: 'concept_attn',
      title: 'Scaled Dot-Product Attention',
      summary: 'Query와 Key의 내적을 √d_k로 스케일링해 어텐션 가중치를 안정화하고 Value를 가중 합산합니다.',
      latex:
        '\\mathrm{Attn}(Q,K,V)=\\mathrm{softmax}\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V',
      tensor_shape: '[B, H, T, d_k] -> [B, H, T, d_v]',
      step_badge: 'CONCEPT 01',
      x: 60,
      y: 160,
    })

    drawConceptNode(editor, {
      id: 'concept_ffn',
      title: 'Position-Wise FFN & Residual',
      summary: '각 토큰 벡터에 독립적으로 2계층 MLP(GELU)를 적용하고 Residual LayerNorm으로 출력합니다.',
      latex: '\\mathrm{FFN}(x)=\\mathrm{GELU}(xW_1+b_1)W_2+b_2',
      tensor_shape: '[B, T, D] -> [B, T, 4D] -> [B, T, D]',
      step_badge: 'CONCEPT 02',
      x: 590,
      y: 160,
    })

    connectNodes(editor, {
      from_id: 'concept_attn',
      to_id: 'concept_ffn',
      style: 'solid',
      label: 'proj + LN',
    })

    createQnABranch(
      editor,
      {
        parent_id: 'concept_attn',
        target_excerpt: '\\frac{QK^\\top}{\\sqrt{d_k}}',
        question: '왜 d_k가 아니라 √d_k로 나누나요?',
        explanation:
          '독립 표준정규 벡터 q, k의 내적 q·k는 평균 0, 분산 d_k를 갖습니다. 따라서 표준편차인 √d_k로 나누어야 분산이 1로 유지되어 Softmax 포화와 기울기 소실을 막습니다.',
        example_latex:
          'd_k=64 \\Rightarrow \\mathrm{Var}(q\\cdot k)=64,\\; \\mathrm{Var}\\!\\left(\\frac{q\\cdot k}{\\sqrt{64}}\\right)=1',
      },
      'qna_sqrt_dk',
    )

    createStickySpecNode(editor, {
      id: 'sticky_router',
      instruction: '이 레이어에 Dynamic Top-2 Router 추가 (load-balancing aux loss 포함)',
      priority: 'high',
      x: 680,
      y: 556,
      attachToConceptId: 'concept_ffn',
    })

    const taskId = convertToAgentTask(editor, {
      concept_node_ids: ['concept_attn', 'concept_ffn'],
      sticky_spec_ids: ['sticky_router'],
      task_id: 'task_seed_moe',
      title: 'Attention + Dynamic Top-2 MoE FFN',
    })

    updateTaskStatus(editor, {
      task_id: taskId,
      status: 'pending',
      summary: '상단 [Run Agent] 버튼을 클릭하면 Sticky Spec을 반영해 코드 Diff와 테스트를 실행합니다.',
      code_preview: {
        io_signature: 'def forward(x: Tensor[B, T, D]) -> tuple[Tensor[B, T, D], Tensor[]]',
        code_diff: [
          '@@ -14,6 +14,12 @@ class TransformerBlock(nn.Module):',
          '-        out = self.ffn(norm_x)',
          '+        gates, idx, aux_loss = self.router(norm_x)  # Top-2',
          '+        out = self.dispatch_experts(norm_x, gates, idx)',
          '+        assert out.shape == x.shape',
        ].join('\n'),
        test_log: '$ pytest -q tests/test_router.py\n(실행 대기 중 — [Run Agent] 클릭 시 상태가 파란색 → 초록색으로 전환됩니다)',
        hidden_impl_summary: '검증된 Attention/LayerNorm 구현체 64줄 숨김',
      },
    })
  })

  requestAnimationFrame(() => {
    editor.zoomToFit({ animation: { duration: 0 } })
  })
}
