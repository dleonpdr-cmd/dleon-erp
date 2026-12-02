-- ─────────────────────────────────────────────────────────────────────────────
-- 016_individual_pricing.sql
-- Avaliação individual sem preço pelo técnico + precificação pelo escritório.
--
-- Sumário de mudanças:
--   • documents: + pricing_delegated, vehicle_condition, vehicle_notes
--   • documents: approval_status CHECK + 'pricing_pending'
--   • document_items: + dent_count; unit_price / subtotal / original_price → nullable
--   • document_review_events: event_type CHECK + novos eventos de precificação
--   • Triggers: guards atualizados para pricing_pending
--   • save_panel_for_review: + p_dent_count, p_press_line; p_price ignorado (NULL)
--   • submit_estimate: + p_vehicle_condition, p_vehicle_notes; valida docs pricing_delegated
--   • process_estimate_review: aceita 'returned' de pricing_pending;
--                              bloqueia 'approved' de submitted se pricing_delegated
--   • NOVA start_pricing: submitted → pricing_pending
--   • NOVA set_item_price: define preço por peça durante pricing_pending
--   • NOVA confirm_estimate_pricing: pricing_pending → approved
--
-- Compatibilidade retroativa:
--   • Todos os documentos existentes ficam com pricing_delegated = false → fluxo inalterado
--   • Novos parâmetros em RPCs existentes têm DEFAULT → chamadas antigas continuam válidas
--   • unit_price NULL apenas em itens criados após esta migration com pricing_delegated = true
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── 1. documents — novas colunas ────────────────────────────────────────────

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS pricing_delegated  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vehicle_condition  TEXT,
  ADD COLUMN IF NOT EXISTS vehicle_notes      TEXT;

-- CHECK em vehicle_condition
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.documents'::regclass
      AND contype  = 'c'
      AND conname  = 'documents_vehicle_condition_check'
  ) THEN
    ALTER TABLE public.documents
      ADD CONSTRAINT documents_vehicle_condition_check
      CHECK (vehicle_condition IN ('bom', 'regular', 'ruim', 'nao_avaliado'));
  END IF;
END $$;

-- CHECK em approval_status — recria incluindo 'pricing_pending'
ALTER TABLE public.documents
  DROP CONSTRAINT IF EXISTS documents_approval_status_check;

ALTER TABLE public.documents
  ADD CONSTRAINT documents_approval_status_check
  CHECK (approval_status IN (
    'pending',              -- legado admin
    'not_required',         -- admin novos (emissão direta)
    'draft',                -- mobile: rascunho
    'submitted',            -- mobile: enviado para revisão/avaliação
    'pricing_pending',      -- ← novo: aguardando precificação pelo escritório
    'revision_requested',   -- devolvido para correção
    'approved',             -- precificação confirmada / aprovado
    'rejected'              -- rejeitado definitivamente
  ));

-- ─── 2. document_items — dent_count + nullable prices + auditoria de preço ───

ALTER TABLE public.document_items
  ADD COLUMN IF NOT EXISTS dent_count         INT          NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_modified_by  UUID         REFERENCES public.perfis(id),
  ADD COLUMN IF NOT EXISTS price_modified_at  TIMESTAMPTZ;

-- unit_price, subtotal, original_price passam a ser nullable
-- (DEFAULT 0 é mantido para novos inserts sem valor explícito)
-- Registros existentes nunca são NULL — compatibilidade garantida.
ALTER TABLE public.document_items
  ALTER COLUMN unit_price    DROP NOT NULL,
  ALTER COLUMN subtotal      DROP NOT NULL,
  ALTER COLUMN original_price DROP NOT NULL;

-- ─── 3. document_review_events — novos tipos de evento ───────────────────────

ALTER TABLE public.document_review_events
  DROP CONSTRAINT IF EXISTS document_review_events_event_type_check;

ALTER TABLE public.document_review_events
  ADD CONSTRAINT document_review_events_event_type_check
  CHECK (event_type IN (
    'submitted',
    'approved',
    'returned',
    'assigned',
    'pricing_started',       -- ← novo: admin iniciou precificação
    'pricing_confirmed',     -- ← novo: admin confirmou todos os preços
    'pricing_returned'       -- ← novo: admin devolveu durante precificação
  ));

-- ─── 4. Trigger: documents_review_guard — atualizado ─────────────────────────
-- Adiciona pricing_pending à proteção do conteúdo econômico.

CREATE OR REPLACE FUNCTION public.documents_review_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, auth
AS $$
BEGIN
  -- (a) Campos de revisão: só via funções autorizadas (review_bypass)
  IF (
       NEW.approval_status              IS DISTINCT FROM OLD.approval_status
    OR NEW.submitted_at                 IS DISTINCT FROM OLD.submitted_at
    OR NEW.submitted_by                 IS DISTINCT FROM OLD.submitted_by
    OR NEW.approved_at                  IS DISTINCT FROM OLD.approved_at
    OR NEW.approved_by                  IS DISTINCT FROM OLD.approved_by
    OR NEW.returned_at                  IS DISTINCT FROM OLD.returned_at
    OR NEW.returned_by                  IS DISTINCT FROM OLD.returned_by
    OR NEW.revision_note                IS DISTINCT FROM OLD.revision_note
    OR NEW.submission_version           IS DISTINCT FROM OLD.submission_version
    OR NEW.submitted_by_assigned_to     IS DISTINCT FROM OLD.submitted_by_assigned_to
    OR NEW.submitted_by_assigned_by     IS DISTINCT FROM OLD.submitted_by_assigned_by
    OR NEW.submitted_by_assigned_at     IS DISTINCT FROM OLD.submitted_by_assigned_at
  )
  AND COALESCE(current_setting('app.review_bypass', true), '') <> 'true'
  THEN
    RAISE EXCEPTION
      'Campos de revisão só podem ser alterados pelas funções autorizadas do sistema';
  END IF;

  -- (b) Conteúdo econômico: protegido em submitted, pricing_pending e approved
  IF OLD.approval_status IN ('submitted', 'pricing_pending', 'approved')
     AND COALESCE(current_setting('app.review_bypass', true), '') <> 'true'
     AND (
       NEW.total_amount  IS DISTINCT FROM OLD.total_amount  OR
       NEW.subtotal      IS DISTINCT FROM OLD.subtotal      OR
       NEW.tax_amount    IS DISTINCT FROM OLD.tax_amount    OR
       NEW.operation_id  IS DISTINCT FROM OLD.operation_id  OR
       NEW.case_id       IS DISTINCT FROM OLD.case_id
     )
  THEN
    RAISE EXCEPTION
      'Orçamento não pode ser alterado enquanto está em revisão (estado: %)',
      OLD.approval_status;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS documents_review_guard_trigger ON public.documents;
CREATE TRIGGER documents_review_guard_trigger
  BEFORE UPDATE ON public.documents
  FOR EACH ROW EXECUTE FUNCTION public.documents_review_guard();

-- ─── 5. Trigger: document_items_state_guard — atualizado ─────────────────────
-- Adiciona pricing_pending ao bloqueio total (bypass via review_bypass).

CREATE OR REPLACE FUNCTION public.document_items_state_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, auth
AS $$
DECLARE
  v_status       TEXT;
  v_submitted_by UUID;
  v_assigned_to  UUID;
  v_responsavel  UUID;
  v_doc_id       UUID := COALESCE(NEW.document_id, OLD.document_id);
BEGIN
  SELECT approval_status, submitted_by, submitted_by_assigned_to
  INTO   v_status, v_submitted_by, v_assigned_to
  FROM   public.documents
  WHERE  id = v_doc_id;

  -- Bloqueio total: submitted, pricing_pending e approved (RPCs usam review_bypass)
  IF v_status IN ('submitted', 'pricing_pending', 'approved') THEN
    IF COALESCE(current_setting('app.review_bypass', true), '') = 'true' THEN
      RETURN COALESCE(NEW, OLD);
    END IF;
    RAISE EXCEPTION
      'Painel não pode ser editado: orçamento está em estado "%"', v_status;
  END IF;

  -- Após devolução: só o responsável efetivo pode corrigir
  IF v_status = 'revision_requested' THEN
    v_responsavel := COALESCE(v_submitted_by, v_assigned_to);
    IF v_responsavel IS NULL THEN
      RAISE EXCEPTION
        'Responsável não atribuído: peça a um admin para atribuir o responsável';
    END IF;
    IF auth.uid() <> v_responsavel
       AND COALESCE(current_setting('app.review_bypass', true), '') <> 'true'
    THEN
      RAISE EXCEPTION
        'Acesso negado: apenas o responsável pode corrigir os painéis';
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS document_items_state_guard_trigger ON public.document_items;
CREATE TRIGGER document_items_state_guard_trigger
  BEFORE INSERT OR UPDATE OR DELETE ON public.document_items
  FOR EACH ROW EXECUTE FUNCTION public.document_items_state_guard();

-- ─── 6. save_panel_for_review — novos parâmetros ─────────────────────────────
-- Adiciona p_dent_count e p_press_line; p_price torna-se DEFAULT NULL (ignorado
-- para docs pricing_delegated, ainda aceito para compatibilidade retroativa).

DROP FUNCTION IF EXISTS public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT);
DROP FUNCTION IF EXISTS public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT,INT,BOOLEAN);

CREATE FUNCTION public.save_panel_for_review(
  p_document_id  UUID,
  p_part_id      TEXT,
  p_part_label   TEXT,
  p_state        TEXT,         -- 'none' | 'ok' | 'light' | 'severe'
  p_price        NUMERIC  DEFAULT NULL,
  p_damage_level TEXT     DEFAULT NULL,
  p_dent_count   INT      DEFAULT 0,
  p_press_line   BOOLEAN  DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor            UUID    := auth.uid();
  v_doc              RECORD;
  v_responsavel      UUID;
  v_pricing_delegated BOOLEAN;
  v_effective_price  NUMERIC;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  SELECT d.approval_status,
         d.submitted_by,
         d.submitted_by_assigned_to,
         d.pricing_delegated,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado';
  END IF;

  -- Bloqueio por estado (inclui pricing_pending)
  IF v_doc.approval_status IN ('submitted', 'pricing_pending', 'approved') THEN
    RAISE EXCEPTION
      'Painel não pode ser editado: orçamento em estado "%"', v_doc.approval_status;
  END IF;

  IF v_doc.approval_status = 'revision_requested' THEN
    v_responsavel := COALESCE(v_doc.submitted_by, v_doc.submitted_by_assigned_to);
    IF v_responsavel IS NULL THEN
      RAISE EXCEPTION
        'Responsável não atribuído: peça a um admin para atribuir o responsável';
    END IF;
    IF v_responsavel <> v_actor THEN
      RAISE EXCEPTION
        'Acesso negado: apenas o responsável pode corrigir o orçamento';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM   public.technicians t
    JOIN   public.operation_members   om ON om.technician_id = t.id
    JOIN   public.technician_permissions tp ON tp.technician_id = t.id
    WHERE  t.user_id             = v_actor
      AND  om.operation_id       = v_doc.resolved_op_id
      AND  om.left_at           IS NULL
      AND  tp.permission         = 'can_create_individual_estimate'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: sem permissão ou vínculo ativo com a operação';
  END IF;

  -- Para docs pricing_delegated: preço sempre NULL (admin precifica depois).
  -- Para docs legado (pricing_delegated = false): usa p_price normalmente.
  v_effective_price := CASE
    WHEN v_doc.pricing_delegated THEN NULL
    ELSE COALESCE(p_price, 0)
  END;

  DELETE FROM public.document_items
  WHERE  document_id = p_document_id
    AND  part_id     = p_part_id
    AND  source_type = 'mobile_estimate';

  IF p_state <> 'none' THEN
    INSERT INTO public.document_items (
      document_id, part_id, part_label, item_type, section,
      damage_level, dent_count, press_line,
      unit_price, quantity, subtotal, original_price,
      source_type, sort_order
    ) VALUES (
      p_document_id, p_part_id, p_part_label, 'pdr_repair', 'pdr',
      p_damage_level, p_dent_count, p_press_line,
      v_effective_price, 1, v_effective_price, v_effective_price,
      'mobile_estimate', 0
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT,INT,BOOLEAN) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT,INT,BOOLEAN) TO authenticated;

-- ─── 7. submit_estimate — novos parâmetros de estado geral ───────────────────
-- Adiciona p_vehicle_condition e p_vehicle_notes (DEFAULT NULL).
-- Para docs pricing_delegated, valida vehicle_condition e, se 'nao_avaliado',
-- exige vehicle_notes. Total = 0 (itens sem preço ainda); admin precifica depois.

DROP FUNCTION IF EXISTS public.submit_estimate(UUID,INT);
DROP FUNCTION IF EXISTS public.submit_estimate(UUID,INT,TEXT,TEXT);

CREATE FUNCTION public.submit_estimate(
  p_document_id       UUID,
  p_expected_version  INT,
  p_vehicle_condition TEXT DEFAULT NULL,
  p_vehicle_notes     TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor        UUID    := auth.uid();
  v_doc          RECORD;
  v_responsavel  UUID;
  v_item_count   INT;
  v_subtotal     NUMERIC;
  v_tax_amount   NUMERIC;
  v_total_amount NUMERIC;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  SELECT d.approval_status,
         d.submission_version,
         d.submitted_by,
         d.submitted_by_assigned_to,
         d.pricing_delegated,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento não encontrado'; END IF;

  IF v_doc.submission_version <> p_expected_version THEN
    RAISE EXCEPTION
      'Decisão inválida: o orçamento foi reenviado após você abri-lo '
      '(versão atual: %, esperada: %)',
      v_doc.submission_version, p_expected_version;
  END IF;

  -- ── Validações de estado geral (somente pricing_delegated) ───────────────
  IF v_doc.pricing_delegated THEN
    IF p_vehicle_condition IS NULL THEN
      RAISE EXCEPTION 'Informe o estado geral do veículo antes de enviar';
    END IF;
    IF p_vehicle_condition = 'nao_avaliado'
       AND (p_vehicle_notes IS NULL OR trim(p_vehicle_notes) = '')
    THEN
      RAISE EXCEPTION
        'Explique o motivo de não ter sido possível avaliar o estado geral';
    END IF;
  END IF;

  -- ── Primeiro envio: draft / pending ──────────────────────────────────────
  IF v_doc.approval_status IN ('draft', 'pending') THEN

    IF v_doc.approval_status = 'pending' THEN
      SELECT COUNT(*) INTO v_item_count
      FROM   public.document_items
      WHERE  document_id = p_document_id
        AND  source_type = 'mobile_estimate';
      IF v_item_count = 0 THEN
        RAISE EXCEPTION
          'Orçamento pending sem itens mobile: não elegível para envio pelo app';
      END IF;
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM   public.technicians t
      JOIN   public.operation_members   om ON om.technician_id = t.id
      JOIN   public.technician_permissions tp ON tp.technician_id = t.id
      WHERE  t.user_id       = v_actor
        AND  om.operation_id = v_doc.resolved_op_id
        AND  om.left_at     IS NULL
        AND  tp.permission   = 'can_create_individual_estimate'
    ) THEN
      RAISE EXCEPTION 'Acesso negado: sem permissão ou vínculo ativo com a operação';
    END IF;

  -- ── Reenvio: revision_requested ──────────────────────────────────────────
  ELSIF v_doc.approval_status = 'revision_requested' THEN

    v_responsavel := COALESCE(v_doc.submitted_by, v_doc.submitted_by_assigned_to);
    IF v_responsavel IS NULL THEN
      RAISE EXCEPTION
        'Responsável não atribuído: peça a um admin para atribuir o responsável';
    END IF;
    IF v_responsavel <> v_actor THEN
      RAISE EXCEPTION
        'Acesso negado: apenas o responsável pelo último envio pode reenviar';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM   public.technicians t
      JOIN   public.operation_members   om ON om.technician_id = t.id
      JOIN   public.technician_permissions tp ON tp.technician_id = t.id
      WHERE  t.user_id       = v_actor
        AND  om.operation_id = v_doc.resolved_op_id
        AND  om.left_at     IS NULL
        AND  tp.permission   = 'can_create_individual_estimate'
    ) THEN
      RAISE EXCEPTION 'Acesso negado: permissão ou vínculo com a operação perdido';
    END IF;

  ELSE
    RAISE EXCEPTION 'Estado inválido para envio: %', v_doc.approval_status;
  END IF;

  SELECT COUNT(*) INTO v_item_count
  FROM   public.document_items
  WHERE  document_id = p_document_id
    AND  source_type = 'mobile_estimate';
  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Avalie ao menos um painel antes de enviar';
  END IF;

  -- ── Calcular totais ───────────────────────────────────────────────────────
  -- Para pricing_delegated: subtotal = 0 (preços ainda NULL), total = 0.
  -- Para legado: soma normal dos itens.
  SELECT COALESCE(SUM(subtotal), 0)
  INTO   v_subtotal
  FROM   public.document_items
  WHERE  document_id = p_document_id;

  v_tax_amount   := ROUND(v_subtotal * 0.1);
  v_total_amount := v_subtotal + v_tax_amount;

  -- ── UPDATE + evento ───────────────────────────────────────────────────────
  UPDATE public.documents SET
    approval_status    = 'submitted',
    submission_version = submission_version + 1,
    submitted_at       = now(),
    submitted_by       = v_actor,
    revision_note      = NULL,
    subtotal           = v_subtotal,
    tax_amount         = v_tax_amount,
    total_amount       = v_total_amount,
    vehicle_condition  = COALESCE(p_vehicle_condition, vehicle_condition),
    vehicle_notes      = COALESCE(p_vehicle_notes,     vehicle_notes)
  WHERE id = p_document_id;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id, 'submitted', v_actor, NULL, now());
END;
$$;

REVOKE ALL ON FUNCTION public.submit_estimate(UUID,INT,TEXT,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.submit_estimate(UUID,INT,TEXT,TEXT) TO authenticated;

-- ─── 8. process_estimate_review — guards atualizados ─────────────────────────
-- • Aceita 'returned' de pricing_pending (além de submitted)
-- • Bloqueia 'approved' de submitted se pricing_delegated = true

DROP FUNCTION IF EXISTS public.process_estimate_review(UUID,TEXT,INT,TEXT);

CREATE FUNCTION public.process_estimate_review(
  p_document_id      UUID,
  p_action           TEXT,     -- 'approved' | 'returned'
  p_expected_version INT,
  p_note             TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_doc   RECORD;
  v_rows  INT;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  IF p_action NOT IN ('approved', 'returned') THEN
    RAISE EXCEPTION 'Ação inválida: %', p_action;
  END IF;

  IF p_action = 'returned' THEN
    IF p_note IS NULL OR trim(p_note) = '' THEN
      RAISE EXCEPTION 'Motivo obrigatório para devolução';
    END IF;
    IF char_length(trim(p_note)) > 500 THEN
      RAISE EXCEPTION
        'Motivo não pode exceder 500 caracteres (atual: % caracteres)',
        char_length(trim(p_note));
    END IF;
  END IF;

  SELECT d.approval_status,
         d.submission_version,
         d.pricing_delegated,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  -- Estado válido para esta ação
  IF p_action = 'approved' THEN
    -- 'approved' só de submitted (e somente se pricing_delegated = false)
    IF v_doc.approval_status <> 'submitted' THEN
      RAISE EXCEPTION
        'Decisão inválida: estado incompatível para aprovação (atual: %)',
        v_doc.approval_status;
    END IF;
    IF v_doc.pricing_delegated THEN
      RAISE EXCEPTION
        'Inicie e confirme a precificação antes de aprovar esta avaliação';
    END IF;
  ELSIF p_action = 'returned' THEN
    -- 'returned' de submitted OU pricing_pending
    IF v_doc.approval_status NOT IN ('submitted', 'pricing_pending') THEN
      RAISE EXCEPTION
        'Decisão inválida: estado incompatível para devolução (atual: %)',
        v_doc.approval_status;
    END IF;
  END IF;

  IF v_doc.submission_version <> p_expected_version THEN
    RAISE EXCEPTION
      'Decisão inválida: o orçamento foi reenviado após você abri-lo '
      '(versão atual: %, esperada: %)',
      v_doc.submission_version, p_expected_version;
  END IF;

  -- Autorização: admin ativo ou supervisor com vínculo ativo na operação
  IF NOT (
    EXISTS (
      SELECT 1 FROM public.perfis
      WHERE id = v_actor AND perfil = 'admin' AND ativo = true
    )
    OR EXISTS (
      SELECT 1
      FROM   public.perfis p
      JOIN   public.technicians t        ON t.user_id        = p.id
      JOIN   public.operation_members om ON om.technician_id = t.id
      WHERE  p.id          = v_actor
        AND  p.perfil       = 'supervisor'
        AND  p.ativo        = true
        AND  om.operation_id = v_doc.resolved_op_id
        AND  om.left_at    IS NULL
    )
  ) THEN
    RAISE EXCEPTION
      'Acesso negado: somente admin ou supervisor da operação pode decidir';
  END IF;

  UPDATE public.documents SET
    approval_status = CASE p_action
                        WHEN 'approved' THEN 'approved'
                        ELSE 'revision_requested'
                      END,
    approved_at     = CASE WHEN p_action = 'approved' THEN now() ELSE approved_at END,
    approved_by     = CASE WHEN p_action = 'approved' THEN v_actor ELSE approved_by END,
    returned_at     = CASE WHEN p_action = 'returned' THEN now() ELSE returned_at END,
    returned_by     = CASE WHEN p_action = 'returned' THEN v_actor ELSE returned_by END,
    revision_note   = CASE WHEN p_action = 'returned' THEN trim(p_note) ELSE revision_note END
  WHERE id = p_document_id;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN
    RAISE EXCEPTION 'Falha ao atualizar o documento: nenhuma linha alterada';
  END IF;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id,
     CASE p_action WHEN 'approved' THEN 'approved' ELSE 'pricing_returned' END,
     v_actor, p_note, now());
END;
$$;

REVOKE ALL ON FUNCTION public.process_estimate_review(UUID,TEXT,INT,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.process_estimate_review(UUID,TEXT,INT,TEXT) TO authenticated;

-- ─── 9. start_pricing — submitted → pricing_pending ──────────────────────────
-- Somente admin ativo. Apenas docs com pricing_delegated = true.

DROP FUNCTION IF EXISTS public.start_pricing(UUID);

CREATE FUNCTION public.start_pricing(
  p_document_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_doc   RECORD;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  -- Apenas admin ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND perfil = 'admin' AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente administrador pode iniciar a precificação';
  END IF;

  SELECT approval_status, pricing_delegated
  INTO   v_doc
  FROM   public.documents
  WHERE  id = p_document_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  IF NOT v_doc.pricing_delegated THEN
    RAISE EXCEPTION
      'Este orçamento não usa precificação delegada ao escritório';
  END IF;

  IF v_doc.approval_status <> 'submitted' THEN
    RAISE EXCEPTION
      'Precificação só pode ser iniciada a partir do estado submitted (atual: %)',
      v_doc.approval_status;
  END IF;

  UPDATE public.documents
  SET approval_status = 'pricing_pending'
  WHERE id = p_document_id;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id, 'pricing_started', v_actor, NULL, now());
END;
$$;

REVOKE ALL ON FUNCTION public.start_pricing(UUID) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.start_pricing(UUID) TO authenticated;

-- ─── 10. set_item_price — define preço de uma peça durante pricing_pending ───
-- O preço é o valor do serviço por peça; NÃO é multiplicado por dent_count.
-- p_price >= 0: 0 = confirmado como isento; NULL não é aceito.

DROP FUNCTION IF EXISTS public.set_item_price(UUID,TEXT,NUMERIC);

CREATE FUNCTION public.set_item_price(
  p_document_id UUID,
  p_part_id     TEXT,
  p_price       NUMERIC       -- >= 0; zero = isento confirmado
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_status TEXT;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND perfil = 'admin' AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente administrador pode definir preços';
  END IF;

  IF p_price IS NULL OR p_price < 0 THEN
    RAISE EXCEPTION
      'Preço inválido: informe 0 para isento ou o valor do serviço em ienes';
  END IF;

  SELECT approval_status INTO v_status
  FROM   public.documents
  WHERE  id = p_document_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  IF v_status <> 'pricing_pending' THEN
    RAISE EXCEPTION
      'Preços só podem ser editados durante a precificação (estado atual: %)',
      v_status;
  END IF;

  -- Atualiza preço; quantity = 1 (preço por peça, não × dent_count)
  UPDATE public.document_items SET
    unit_price        = p_price,
    subtotal          = p_price,       -- quantity = 1, sem multiplicar dent_count
    original_price    = p_price,
    price_modified_by = v_actor,
    price_modified_at = now()
  WHERE document_id = p_document_id
    AND part_id     = p_part_id
    AND source_type = 'mobile_estimate';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Painel "%" não encontrado neste orçamento', p_part_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_item_price(UUID,TEXT,NUMERIC) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.set_item_price(UUID,TEXT,NUMERIC) TO authenticated;

-- ─── 11. confirm_estimate_pricing — pricing_pending → approved ────────────────
-- Somente admin. Falha se qualquer item de dano ainda tiver unit_price IS NULL.
-- Recalcula total e grava approved_at / approved_by.

DROP FUNCTION IF EXISTS public.confirm_estimate_pricing(UUID,INT);

CREATE FUNCTION public.confirm_estimate_pricing(
  p_document_id      UUID,
  p_expected_version INT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor        UUID    := auth.uid();
  v_doc          RECORD;
  v_pending_count INT;
  v_subtotal     NUMERIC;
  v_tax_amount   NUMERIC;
  v_total_amount NUMERIC;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND perfil = 'admin' AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente administrador pode confirmar o orçamento';
  END IF;

  SELECT approval_status, submission_version
  INTO   v_doc
  FROM   public.documents
  WHERE  id = p_document_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  IF v_doc.approval_status <> 'pricing_pending' THEN
    RAISE EXCEPTION
      'Confirmação só pode ser feita durante a precificação (estado: %)',
      v_doc.approval_status;
  END IF;

  IF v_doc.submission_version <> p_expected_version THEN
    RAISE EXCEPTION
      'Versão incorreta (atual: %, esperada: %)',
      v_doc.submission_version, p_expected_version;
  END IF;

  -- Verificar itens com preço ainda pendente (NULL)
  SELECT COUNT(*)
  INTO   v_pending_count
  FROM   public.document_items
  WHERE  document_id  = p_document_id
    AND  source_type  = 'mobile_estimate'
    AND  damage_level IS NOT NULL   -- só peças com dano precisam de preço
    AND  unit_price   IS NULL;

  IF v_pending_count > 0 THEN
    RAISE EXCEPTION
      'Defina o preço de todos os serviços antes de confirmar (% pendente(s))',
      v_pending_count;
  END IF;

  -- Recalcular totais (unit_price pode ser 0 = isento, que é válido)
  SELECT COALESCE(SUM(subtotal), 0)
  INTO   v_subtotal
  FROM   public.document_items
  WHERE  document_id = p_document_id
    AND  source_type = 'mobile_estimate';

  v_tax_amount   := ROUND(v_subtotal * 0.1);
  v_total_amount := v_subtotal + v_tax_amount;

  UPDATE public.documents SET
    approval_status = 'approved',
    approved_at     = now(),
    approved_by     = v_actor,
    subtotal        = v_subtotal,
    tax_amount      = v_tax_amount,
    total_amount    = v_total_amount
  WHERE id = p_document_id;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id, 'pricing_confirmed', v_actor, NULL, now());
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_estimate_pricing(UUID,INT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.confirm_estimate_pricing(UUID,INT) TO authenticated;
