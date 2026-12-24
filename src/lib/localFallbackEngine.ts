import type {
  CanvasDAG,
  CanvasToolCall,
  PinpointAskRequestContext,
} from '../types/canvas'

function slug(value: string, fallback = 'item'): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return cleaned.slice(0, 24) || fallback
}

export function localGenerateChalkTalk(payload: {
  title: string
  text: string
  base_x: number
  base_y: number
}): CanvasToolCall[] {
  const lower = `${payload.title} ${payload.text}`.toLowerCase()
  const prefix = `paper_${Math.floor(Date.now() / 1000) % 10000}`
  const bx = payload.base_x
  const by = payload.base_y
  const gap = 520

  type SpecTuple = [string, string, string, string, string, string, string]
  let specs: SpecTuple[]

  if (
    ['moe', 'mixture-of-experts', 'router', 'routing', 'expert'].some((k) =>
      lower.includes(k),
    )
  ) {
    specs = [
      [
        `${prefix}_gate`,
        'Dynamic Top-2 Router',
        '토큰별 게이팅 로짓을 계산하고 상위 k=2 Expert 가중치를 Softmax로 정규화합니다.',
        'g(x)=\\mathrm{softmax}(\\mathrm{TopK}(x W_g,\\, k=2))',
        '[B, T, D] -> [B, T, E] -> [B, T, 2]',
        'MOE 01',
        '',
      ],
      [
        `${prefix}_dispatch`,
        'Sparse Expert Dispatch',
        '선택된 2개의 FFN Expert로 토큰을 라우팅하고 병렬 연산으로 희소 활성화를 수행합니다.',
        'y_i = \\sum_{e \\in \\mathcal{T}(x_i)} g_e(x_i)\\,\\mathrm{FFN}_e(x_i)',
        '[B, T, 2, D] -> [E, C, D] -> [B, T, D]',
        'MOE 02',
        'top-2 tokens',
      ],
      [
        `${prefix}_balance`,
        'Load-Balancing Aux Loss',
        '특정 Expert로 토큰이 쏠리는 현상을 막기 위해 배치 빈도 f_e와 평균 확률 P_e의 내적을 최소화합니다.',
        '\\mathcal{L}_{\\mathrm{aux}} = \\alpha \\cdot E \\sum_{e=1}^{E} f_e \\cdot P_e',
        '[B*T, E] -> scalar',
        'MOE 03',
        'aux loss',
      ],
    ]
  } else if (
    ['lora', 'low-rank', 'adaptation', 'peft'].some((k) => lower.includes(k))
  ) {
    specs = [
      [
        `${prefix}_freeze`,
        'Frozen Pretrained Base W_0',
        '사전학습된 가중치 행렬 W_0를 동결하여 대규모 파인튜닝 메모리 비용을 제거합니다.',
        'h_0 = W_0 x,\\quad \\nabla_{W_0}\\mathcal{L} = 0',
        '[B, T, d_{in}] -> [B, T, d_{out}]',
        'LORA 01',
        '',
      ],
      [
        `${prefix}_adapter`,
        'Low-Rank Decomposition (B·A)',
        '랭크 r << min(d_in, d_out)인 학습 가능한 저랭크 행렬 A(가우시안 초기화)와 B(0 초기화)를 삽입합니다.',
        '\\Delta W = \\frac{\\alpha}{r} B A,\\quad A\\in\\mathbb{R}^{r\\times d_{in}},\\; B\\in\\mathbb{R}^{d_{out}\\times r}',
        '[B, T, d_{in}] -> [B, T, r] -> [B, T, d_{out}]',
        'LORA 02',
        'parallel path',
      ],
      [
        `${prefix}_merge`,
        'Zero-Overhead Inference Merge',
        '추론 시점에 W_merged = W_0 + (α/r)BA로 선형 병합하여 추가 지연(latency) 없이 실행합니다.',
        'h = W_0 x + \\frac{\\alpha}{r}BAx = \\left(W_0 + \\frac{\\alpha}{r}BA\\right)x',
        '[d_{out}, d_{in}] + [d_{out}, d_{in}]',
        'LORA 03',
        'merge weights',
      ],
    ]
  } else if (
    ['transformer', 'attention', 'softmax', 'query', 'key', 'value'].some((k) =>
      lower.includes(k),
    )
  ) {
    specs = [
      [
        `${prefix}_qkv`,
        'Linear QKV Projection',
        '입력 임베딩을 Query, Key, Value로 선형 투영하고 Multi-Head 차원 H로 분할합니다.',
        'Q=xW_Q,\\; K=xW_K,\\; V=xW_V',
        '[B, T, D] -> [B, H, T, d_k]',
        'STAGE 01',
        '',
      ],
      [
        `${prefix}_sdpa`,
        'Scaled Dot-Product Attention',
        '내적 값을 √d_k로 스케일링해 Softmax 안정성을 확보하고 Value의 가중 합을 계산합니다.',
        '\\mathrm{Attn}(Q,K,V)=\\mathrm{softmax}\\!\\left(\\frac{QK^\\top}{\\sqrt{d_k}}\\right)V',
        '[B, H, T, d_k] -> [B, H, T, d_v]',
        'STAGE 02',
        'Q, K, V',
      ],
      [
        `${prefix}_ffn`,
        'Concat + Residual FFN',
        '헤드 출력을 결합해 원래 차원 D로 복원하고 Residual LayerNorm과 Position-wise FFN을 통과시킵니다.',
        'y = \\mathrm{LN}\\!\\big(x + \\mathrm{FFN}(\\mathrm{Concat}(h_1,\\dots,h_H)W_O)\\big)',
        '[B, H, T, d_v] -> [B, T, D]',
        'STAGE 03',
        'residual add',
      ],
    ]
  } else {
    const sentences = payload.text
      .split(/(?<=[.!?다요])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 10)
    const chosen = (sentences.length > 0 ? sentences : [payload.text || payload.title]).slice(0, 3)
    const shapeMatches = payload.text.match(/\[[A-Za-z0-9_,\s*]+\]/g) ?? []
    const defaultEqs = [
      'z_0 = \\mathrm{Encoder}(x;\\,\\theta_0)',
      'h = \\mathrm{Transform}(z_0) + z_0',
      '\\hat{y} = \\mathrm{Head}(\\mathrm{LN}(h))',
    ]
    const defaultShapes = [
      '[B, T, D_{in}] -> [B, T, D]',
      '[B, T, D] -> [B, T, D\']',
      '[B, T, D\'] -> [B, T, C]',
    ]
    specs = chosen.map((sentence, idx) => {
      const shortTitle =
        sentence
          .split(/\s+/)
          .slice(0, 4)
          .join(' ')
          .replace(/[,.:;]+$/, '') || `Stage ${idx + 1}`
      const shp =
        idx + 1 < shapeMatches.length
          ? `${shapeMatches[idx]} -> ${shapeMatches[idx + 1]}`
          : shapeMatches[idx] || defaultShapes[idx % 3]
      return [
        `${prefix}_s${idx + 1}`,
        shortTitle.slice(0, 36),
        sentence.slice(0, 120),
        defaultEqs[idx % 3],
        shp,
        `PAPER ${String(idx + 1).padStart(2, '0')}`,
        idx > 0 ? `step ${idx}→${idx + 1}` : '',
      ]
    })
  }

  const calls: CanvasToolCall[] = []
  let prevId: string | null = null
  specs.forEach(([id, title, summary, latex, tensorShape, badge, edgeLabel], idx) => {
    calls.push({
      tool: 'draw_concept_node',
      args: {
        id,
        title,
        summary,
        latex,
        tensor_shape: tensorShape,
        step_badge: badge,
        x: bx + idx * gap,
        y: by,
      },
    })
    if (prevId) {
      calls.push({
        tool: 'connect_nodes',
        args: {
          from_id: prevId,
          to_id: id,
          style: 'solid',
          label: edgeLabel || 'flow',
        },
      })
    }
    prevId = id
  })

  return calls
}

export function localGeneratePinpointQnA(
  context: PinpointAskRequestContext,
  question: string,
): CanvasToolCall[] {
  const blob = `${context.targetExcerpt} ${question} ${context.parentTitle}`.toLowerCase()
  let explanation: string
  let exampleLatex: string

  if (['sqrt', 'd_k', '스케일', '분산', '루트'].some((k) => blob.includes(k))) {
    explanation =
      'q, k의 각 원소가 평균 0·분산 1일 때 내적 q·k는 d_k개의 항이 더해지므로 분산이 d_k배 커집니다. 큰 값은 Softmax를 [1, 0, 0]처럼 한쪽으로 쏠리게 해 기울기가 거의 0이 됩니다.\n√d_k로 나누면 분산이 1로 복원되어 Softmax 기울기가 살아납니다.'
    exampleLatex =
      '\\text{ex) } d_k=4:\\; q=[2,0,-2,1],\\; k=[2,1,-1,2] \\Rightarrow q\\cdot k = 8 \\xrightarrow{\\div\\sqrt{4}} 4'
  } else if (['softmax', '가중치', '확률', 'top'].some((k) => blob.includes(k))) {
    explanation =
      'Softmax는 임의의 실수 로짓 벡터를 합이 1인 양수 확률 분포로 바꿉니다. 아래처럼 [2.0, 1.0, 0.1]을 넣으면 가장 큰 항목이 약 65.9%의 비중을 차지하며 미분 가능한 선택을 수행합니다.'
    exampleLatex =
      '\\mathrm{softmax}([2.0,\\,1.0,\\,0.1]) \\approx \\frac{[7.39,\\,2.72,\\,1.11]}{11.22} = [0.66,\\,0.24,\\,0.10]'
  } else if (['shape', '차원', '텐서', 'b, t', 'b, h', '->'].some((k) => blob.includes(k))) {
    explanation =
      '배치(B), 헤드(H), 시퀀스 길이(T), 헤드 차원(d_k)이 행렬곱에서 어떻게 축소·유지되는지 작은 숫자로 확인합니다. Q(T×d_k)와 Kᵀ(d_k×T)가 만나 (T×T) 어텐션 맵이 되고, 이를 V(T×d_v)에 곱하면 다시 (T×d_v)가 됩니다.'
    exampleLatex =
      '(B{=}1,H{=}2,T{=}3,d_k{=}4)\\times(1,2,4,3)\\rightarrow(1,2,3,3)\\times(1,2,3,4)\\rightarrow(1,2,3,4)'
  } else if (['router', 'moe', 'expert', 'aux', 'balance'].some((k) => blob.includes(k))) {
    explanation =
      'Top-2 Router는 각 토큰마다 N개 Expert 점수를 매긴 뒤 상위 2개만 통과시켜 연산량을 일정하게 유지합니다. 보조 손실(aux loss)은 특정 Expert만 과부하되는 라우팅 붕괴를 방지합니다.'
    exampleLatex =
      '\\text{logits}=[0.3,\\,2.1,\\,1.4,\\,-0.2] \\xrightarrow{\\text{Top-2}} (e_1{=}0.67,\\; e_2{=}0.33)'
  } else if (['lora', 'rank', 'ba', 'merge'].some((k) => blob.includes(k))) {
    explanation =
      '큰 행렬 W(4096×4096) 대신 얇은 두 행렬 B(4096×8)와 A(8×4096)만 학습합니다. B를 0으로 초기화하므로 학습 시작 시점의 ΔW = BA = 0이 되어 사전학습 성능이 그대로 보존됩니다.'
    exampleLatex =
      '4096^2 = 16.78\\text{M} \\quad \\text{vs.} \\quad 2\\times 4096\\times 8 = 65.5\\text{K}\\; (0.39\\%)'
  } else {
    explanation = `선택하신 ‘${context.targetExcerpt.slice(0, 36)}’ 영역은 '${context.parentTitle || context.parentId}' 단계의 핵심 변환을 담당합니다.\n작은 배치(B=1, T=2, D=2)의 2×2 행렬 예시를 대입하면 출력 차원과 수치 스케일 보존 여부를 즉시 검산할 수 있습니다.`
    exampleLatex =
      'x = \\begin{bmatrix}1.0 & -0.5\\\\ 0.2 & 0.8\\end{bmatrix} \\xrightarrow{\\text{block}} \\hat{x}\\in\\mathbb{R}^{2\\times 2}'
  }

  return [
    {
      tool: 'create_qna_branch',
      args: {
        parent_id: context.parentId,
        target_excerpt: context.targetExcerpt,
        question,
        explanation,
        example_latex: exampleLatex,
      },
    },
  ]
}

export function localBuildAgentRunSteps(payload: {
  dag: CanvasDAG
  selected_concept_ids?: string[]
  selected_sticky_ids?: string[]
  force_task_id?: string
}): CanvasToolCall[] {
  const { dag } = payload
  let concepts = dag.nodes.filter((n) => n.type === 'concept-node')
  const stickies = dag.nodes.filter((n) => n.type === 'sticky-spec-node')

  if (payload.selected_concept_ids && payload.selected_concept_ids.length > 0) {
    const sel = new Set(payload.selected_concept_ids)
    const filtered = concepts.filter((c) => sel.has(c.id))
    if (filtered.length > 0) concepts = filtered
  }

  const boundIds = new Set(dag.steeringBindings.map((b) => b.stickyId))
  let activeStickies = stickies.filter((s) => boundIds.has(s.id))
  if (payload.selected_sticky_ids && payload.selected_sticky_ids.length > 0) {
    const ss = new Set(payload.selected_sticky_ids)
    activeStickies = stickies.filter((s) => ss.has(s.id))
  } else if (activeStickies.length === 0) {
    activeStickies = stickies
  }

  const conceptIds = concepts.map((c) => c.id)
  const stickyIds = activeStickies.map((s) => s.id)
  const stickyTexts = activeStickies
    .map((s) => String((s.props as { instruction?: string }).instruction ?? '').trim())
    .filter(Boolean)
  const conceptTitles = concepts.map((c) =>
    String((c.props as { title?: string }).title ?? c.id),
  )

  const taskId =
    payload.force_task_id ||
    `task_${slug(conceptIds[0] || 'graph')}_${Math.floor(Date.now() / 1000) % 1000}`
  const combinedSpecs = stickyTexts.join(' ').toLowerCase()
  const hasErrorTrigger = ['[에러 테스트]', '에러 테스트', 'conflict', '충돌', 'force error'].some(
    (kw) => combinedSpecs.includes(kw),
  )
  const usesRouter = ['router', 'dynamic', 'moe', '라우터'].some((k) =>
    combinedSpecs.includes(k),
  )
  const usesLora = ['lora', 'low-rank', '어댑터'].some((k) => combinedSpecs.includes(k))

  let primaryTitle =
    conceptTitles.length > 0
      ? `Impl: ${conceptTitles.slice(0, 2).join(' → ')}`
      : 'Impl: Whiteboard Architecture Spec'
  if (usesRouter) {
    primaryTitle = `Dynamic Router Patch (${conceptTitles[conceptTitles.length - 1] || 'Layer'})`
  }

  const firstShape =
    concepts.length > 0
      ? String((concepts[0].props as { tensorShape?: string }).tensorShape ?? '[B, T, D] -> [B, T, D]')
      : '[B, T, D] -> [B, T, D]'
  const inShape = firstShape.split('->')[0].trim()
  const outShape = firstShape.split('->').slice(-1)[0].trim()
  const constraintComment =
    stickyTexts.slice(0, 2).join(' | ') || '기본 Concept 아키텍처 스펙 유지'

  const steps: CanvasToolCall[] = [
    {
      tool: 'convert_to_agent_task',
      args: {
        concept_node_ids: conceptIds,
        sticky_spec_ids: stickyIds,
        task_id: taskId,
        title: primaryTitle,
      },
    },
    {
      tool: 'update_task_status',
      args: {
        task_id: taskId,
        status: 'running',
        summary: `Concept ${conceptIds.length}개와 Sticky Spec ${stickyIds.length}건을 파싱하여 모듈 인터페이스·패치·단위 테스트를 생성 중입니다...`,
        code_preview: {
          io_signature: 'synthesizing typed forward() contract...',
          code_diff: '+ # Analyzing DAG dependencies & steering constraints...',
          test_log: '$ pytest -q tests/test_architecture.py\ncollecting ... running shape assertions',
          hidden_impl_summary: '코드 생성 및 테스트 검증 중',
        },
      },
    },
  ]

  if (hasErrorTrigger) {
    steps.push({
      tool: 'update_task_status',
      args: {
        task_id: taskId,
        status: 'error',
        summary:
          'Sticky Spec 제약 충돌로 shape 검증에 실패했습니다. 자동으로 Semantic Zoom(볼 코드)을 펼쳐 확인하세요.',
        code_preview: {
          io_signature: `def forward(x: Tensor${inShape}) -> Tensor${outShape}`,
          code_diff: [
            '@@ -12,5 +12,9 @@ class SteeredModule(nn.Module):',
            '     def forward(self, x: Tensor) -> Tensor:',
            '-        return self.base_layer(x)',
            `+        # Constraint: ${constraintComment}`,
            '+        out = self.conflicting_projection(x)  # shape mismatch!',
            '+        assert out.shape == x.shape  # FAIL: [B, T, 2D] != [B, T, D]',
          ].join('\n'),
          test_log:
            '$ pytest -q tests/test_architecture.py\nFAILED tests/test_architecture.py::test_output_shape\nAssertionError: tensor shape mismatch [2, 16, 1024] != [2, 16, 512]\n-> Sticky Spec 제약 조건 검토 및 인간 개입이 필요합니다.',
          hidden_impl_summary: '에러 발생 위치 외 보일러플레이트 48줄 숨김',
        },
      },
    })
  } else if (usesRouter) {
    steps.push({
      tool: 'update_task_status',
      args: {
        task_id: taskId,
        status: 'completed',
        summary: `완료: Sticky Spec(${stickyIds.length}건)을 반영해 Dynamic Top-2 Router와 load-balancing loss 테스트를 통과했습니다.`,
        code_preview: {
          io_signature: `def forward(x: Tensor${inShape}) -> tuple[Tensor${outShape}, Tensor[]]`,
          code_diff: [
            '@@ -18,6 +18,16 @@ class ArchitectureBlock(nn.Module):',
            '     def __init__(self, d_model: int, n_experts: int = 4, top_k: int = 2):',
            '-        self.ffn = DenseFFN(d_model)',
            `+        # Steering Spec: ${constraintComment}`,
            '+        self.router = DynamicTopKRouter(d_model, n_experts=n_experts, k=top_k)',
            '+        self.experts = nn.ModuleList([DenseFFN(d_model) for _ in range(n_experts)])',
            ' ',
            '     def forward(self, x: Tensor) -> tuple[Tensor, Tensor]:',
            '-        return self.ffn(self.norm(x))',
            '+        h = self.norm(x)',
            '+        gates, indices, aux_loss = self.router(h)  # [B, T, 2]',
            '+        y = self._dispatch_topk(h, gates, indices)',
            '+        assert y.shape == x.shape',
            '+        return x + y, aux_loss',
          ].join('\n'),
          test_log: [
            '$ pytest -q tests/test_dynamic_router.py',
            'PASSED test_topk_gate_sums_to_one [0.02s]',
            'PASSED test_aux_loss_scalar_finite [0.01s]',
            `PASSED test_tensor_shape_invariant ${outShape} [0.01s]`,
            '3 passed in 0.04s',
          ].join('\n'),
          hidden_impl_summary: '검증 완료된 _dispatch_topk 커널·LayerNorm·dropout 76줄 숨김',
        },
      },
    })
  } else if (usesLora) {
    steps.push({
      tool: 'update_task_status',
      args: {
        task_id: taskId,
        status: 'completed',
        summary: '완료: LoRA 저랭크 어댑터 패치 및 가중치 병합(merge) 동치 테스트를 통과했습니다.',
        code_preview: {
          io_signature: `def forward(x: Tensor${inShape}) -> Tensor${outShape}`,
          code_diff: [
            '@@ -9,4 +9,12 @@ class LinearAdapter(nn.Module):',
            `+    # Steering Spec: ${constraintComment}`,
            '+    def __init__(self, base: nn.Linear, r: int = 8, alpha: float = 16.0):',
            '+        self.base = base.requires_grad_(False)',
            '+        self.lora_A = nn.Parameter(torch.randn(r, base.in_features) * 0.02)',
            '+        self.lora_B = nn.Parameter(torch.zeros(base.out_features, r))',
            '+        self.scale = alpha / r',
            '     def forward(self, x: Tensor) -> Tensor:',
            '-        return self.base(x)',
            '+        return self.base(x) + (x @ self.lora_A.T @ self.lora_B.T) * self.scale',
          ].join('\n'),
          test_log:
            '$ pytest -q tests/test_lora_adapter.py\nPASSED test_zero_init_identity [0.01s]\nPASSED test_base_weights_frozen [0.01s]\nPASSED test_merge_weight_equivalence [0.02s]\n3 passed in 0.04s',
          hidden_impl_summary: '검증 완료된 merge/unmerge 유틸 52줄 숨김',
        },
      },
    })
  } else {
    steps.push({
      tool: 'update_task_status',
      args: {
        task_id: taskId,
        status: 'completed',
        summary: `완료: Concept ${conceptIds.length}개와 제약 조건 ${stickyIds.length}건을 반영해 구현 및 검증을 마쳤습니다.`,
        code_preview: {
          io_signature: `def forward(x: Tensor${inShape}) -> Tensor${outShape}`,
          code_diff: [
            '@@ -10,5 +10,11 @@ class WhiteboardPipeline(nn.Module):',
            `+    # Concepts: ${conceptTitles.join(', ') || 'DAG'}`,
            `+    # Steering Spec: ${constraintComment}`,
            '     def forward(self, x: Tensor) -> Tensor:',
            '-        return self.identity(x)',
            '+        h = self.stage_0(x)',
            '+        h = self.apply_constraints(h)  # steered via StickySpecNode',
            '+        assert h.ndim == x.ndim',
            '+        return self.norm(x + h)',
          ].join('\n'),
          test_log: `$ pytest -q tests/test_whiteboard_dag.py\nPASSED test_dag_topo_order (${conceptIds.length} nodes) [0.01s]\nPASSED test_sticky_constraints (${stickyIds.length} applied) [0.01s]\nPASSED test_backward_grad_norm_finite [0.02s]\n3 passed in 0.04s`,
          hidden_impl_summary: '검증 완료된 보일러플레이트(초기화·로깅·캐스팅) 58줄 숨김',
        },
      },
    })
  }

  return steps
}
