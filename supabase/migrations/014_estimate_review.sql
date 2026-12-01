-- ─────────────────────────────────────────────────────────────────────────────
-- 014_estimate_review.sql
-- Etapa 5 — Aprovar e Devolver Orçamentos
--
-- O que esta migration faz:
--   1. Adiciona campos de revisão em documents
--   2. Cria tabela document_review_events (somente via função)
--   3. Trigger documents_review_guard — protege campos de revisão e conteúdo
--      enquanto o orçamento está em avaliação
--   4. Trigger document_items_state_guard — bloqueia edição de itens por
--      estado e por responsável (após devolução)
--   5. Funções SECURITY DEFINER (search_path fixo, nomes qualificados):
--        save_panel_for_review   — edição de painel com FOR UPDATE no doc
--        submit_estimate         — primeiro envio e reenvio com FOR UPDATE
--        process_estimate_review — aprovar / devolver (escritório)
--        assign_estimate_responsible — admin atribui responsável legado
--        get_review_history      — leitura segura do histórico
--   6. Backfill idempotente dos orçamentos já submetidos
--
-- Compatibilidade:
--   • Fluxos existentes do ERP (escrita em subject, notes, veículo, etc.)
--     NÃO são afetados pelo trigger — apenas campos de revisão e conteúdo
--     econômico são protegidos enquanto status = 'submitted' | 'approved'.
--   • submission_version DEFAULT 0: docs existentes têm versão 0.
--     Primeiro envio passa p_expected_version = 0.
-- ─────────────────────────────────────────────────────────────────────────────

SET search_path = public, auth;

-- ─── 1. Novos campos em documents ────────────────────────────────────────────

ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS submission_version         INT          NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS returned_at                TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS returned_by                UUID         REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS revision_note              TEXT,
  ADD COLUMN IF NOT EXISTS submitted_by_assigned_to   UUID         REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS submitted_by_assigned_by   UUID         REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS submitted_by_assigned_at   TIMESTAMPTZ;

-- ─── 2. Tabela document_review_events ────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.document_review_events (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID        NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  event_type  TEXT        NOT NULL
                          CHECK (event_type IN ('submitted','approved','returned','assigned')),
  actor_id    UUID        REFERENCES auth.users(id),
  note        TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_review_events_document
  ON public.document_review_events (document_id, created_at);

-- Índice parcial: garante idempotência do backfill (uma linha por doc)
CREATE UNIQUE INDEX IF NOT EXISTS idx_review_events_migrated
  ON public.document_review_events (document_id)
  WHERE note LIKE 'migrado:etapa5%';

ALTER TABLE public.document_review_events ENABLE ROW LEVEL SECURITY;

-- Bloqueia todo acesso direto; somente funções SECURITY DEFINER podem gravar/ler
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'document_review_events'
      AND policyname = 'review_events_deny_direct'
  ) THEN
    CREATE POLICY "review_events_deny_direct"
      ON public.document_review_events
      FOR ALL TO authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;

-- ─── 3. Trigger: documents_review_guard ──────────────────────────────────────
-- Protege (a) campos de revisão contra escrita direta e
-- (b) campos de conteúdo econômico quando o orçamento está em avaliação.
-- As funções autorizadas definem 'app.review_bypass = true' antes de gravar.

CREATE OR REPLACE FUNCTION public.documents_review_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, auth
AS $$
BEGIN
  -- (a) Campos de revisão: protegidos independentemente do estado
  IF (
    NEW.approval_status            IS DISTINCT FROM OLD.approval_status            OR
    NEW.submission_version         IS DISTINCT FROM OLD.submission_version         OR
    NEW.approved_at                IS DISTINCT FROM OLD.approved_at                OR
    NEW.approved_by                IS DISTINCT FROM OLD.approved_by                OR
    NEW.returned_at                IS DISTINCT FROM OLD.returned_at                OR
    NEW.returned_by                IS DISTINCT FROM OLD.returned_by                OR
    NEW.revision_note              IS DISTINCT FROM OLD.revision_note              OR
    NEW.submitted_by               IS DISTINCT FROM OLD.submitted_by               OR
    NEW.submitted_at               IS DISTINCT FROM OLD.submitted_at               OR
    NEW.submitted_by_assigned_to   IS DISTINCT FROM OLD.submitted_by_assigned_to   OR
    NEW.submitted_by_assigned_by   IS DISTINCT FROM OLD.submitted_by_assigned_by   OR
    NEW.submitted_by_assigned_at   IS DISTINCT FROM OLD.submitted_by_assigned_at
  )
  AND COALESCE(current_setting('app.review_bypass', true), '') <> 'true'
  THEN
    RAISE EXCEPTION
      'Campos de revisão só podem ser alterados pelas funções autorizadas do sistema';
  END IF;

  -- (b) Conteúdo econômico: protegido quando o documento está em avaliação
  IF OLD.approval_status IN ('submitted', 'approved')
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

-- ─── 4. Trigger: document_items_state_guard ───────────────────────────────────
-- Bloqueia INSERT/UPDATE/DELETE em document_items quando:
--   • approval_status IN ('submitted', 'approved')  → bloqueio total
--   • approval_status = 'revision_requested'        → só o responsável efetivo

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

  IF v_status IN ('submitted', 'approved') THEN
    RAISE EXCEPTION
      'Painel não pode ser editado: orçamento está em estado "%"', v_status;
  END IF;

  IF v_status = 'revision_requested' THEN
    v_responsavel := COALESCE(v_submitted_by, v_assigned_to);
    IF v_responsavel IS NULL THEN
      RAISE EXCEPTION
        'Responsável não atribuído: peça a um admin para atribuir o responsável';
    END IF;
    IF auth.uid() <> v_responsavel THEN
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

-- ─── 5a. Função: save_panel_for_review ───────────────────────────────────────
-- Edita um painel mobile com FOR UPDATE no documento.
-- Serializa com submit_estimate: os dois compartilham o mesmo lock.

DROP FUNCTION IF EXISTS public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT);

CREATE FUNCTION public.save_panel_for_review(
  p_document_id  UUID,
  p_part_id      TEXT,
  p_part_label   TEXT,
  p_state        TEXT,     -- 'none' | 'ok' | 'light' | 'severe'
  p_price        NUMERIC,
  p_damage_level TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor       UUID := auth.uid();
  v_doc         RECORD;
  v_responsavel UUID;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  -- Usuário ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  -- Lock exclusivo no documento (serializa com submit_estimate)
  SELECT d.approval_status,
         d.submitted_by,
         d.submitted_by_assigned_to,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orçamento não encontrado';
  END IF;

  -- Bloqueio por estado
  IF v_doc.approval_status IN ('submitted', 'approved') THEN
    RAISE EXCEPTION
      'Painel não pode ser editado: orçamento em estado "%"', v_doc.approval_status;
  END IF;

  -- Após devolução: só o responsável efetivo pode corrigir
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

  -- Autorização mobile: membro ativo + permissão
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

  -- Upsert do painel (delete + insert condicional)
  DELETE FROM public.document_items
  WHERE  document_id = p_document_id
    AND  part_id     = p_part_id
    AND  source_type = 'mobile_estimate';

  IF p_state <> 'none' THEN
    INSERT INTO public.document_items (
      document_id, part_id, part_label, item_type, section,
      damage_level, unit_price, quantity, subtotal, original_price,
      source_type, sort_order
    ) VALUES (
      p_document_id, p_part_id, p_part_label, 'pdr_repair', 'pdr',
      p_damage_level, p_price, 1, p_price, p_price,
      'mobile_estimate', 0
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.save_panel_for_review(UUID,TEXT,TEXT,TEXT,NUMERIC,TEXT) TO authenticated;

-- ─── 5b. Função: submit_estimate ─────────────────────────────────────────────
-- Primeiro envio (draft/pending) e reenvio (revision_requested).
-- Usa o mesmo FOR UPDATE que save_panel_for_review.
-- Diferencia os dois caminhos internamente e preserva a regra de 'pending' legado.

DROP FUNCTION IF EXISTS public.submit_estimate(UUID,INT);

CREATE FUNCTION public.submit_estimate(
  p_document_id      UUID,
  p_expected_version INT    -- 0 para docs que nunca passaram pelo novo fluxo
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor       UUID := auth.uid();
  v_doc         RECORD;
  v_responsavel UUID;
  v_item_count  INT;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  -- Mesmo lock que save_panel_for_review
  SELECT d.approval_status,
         d.submission_version,
         d.submitted_by,
         d.submitted_by_assigned_to,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN RAISE EXCEPTION 'Orçamento não encontrado'; END IF;

  -- Versão esperada (otimistic lock)
  IF v_doc.submission_version <> p_expected_version THEN
    RAISE EXCEPTION
      'Decisão inválida: o orçamento foi reenviado após você abri-lo '
      '(versão atual: %, esperada: %)',
      v_doc.submission_version, p_expected_version;
  END IF;

  -- ── Primeiro envio: draft / pending ──────────────────────────────────────
  IF v_doc.approval_status IN ('draft', 'pending') THEN

    -- Regra de elegibilidade de 'pending' legado (preservada)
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

    -- Autorização mobile padrão (qualquer técnico autorizado da operação)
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

    -- Responsável efetivo: submitted_by ?? submitted_by_assigned_to
    v_responsavel := COALESCE(v_doc.submitted_by, v_doc.submitted_by_assigned_to);
    IF v_responsavel IS NULL THEN
      RAISE EXCEPTION
        'Responsável não atribuído: peça a um admin para atribuir o responsável';
    END IF;
    IF v_responsavel <> v_actor THEN
      RAISE EXCEPTION
        'Acesso negado: apenas o responsável pelo último envio pode reenviar';
    END IF;

    -- Verificar que ainda é membro ativo com permissão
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

  -- Ao menos um painel avaliado
  SELECT COUNT(*) INTO v_item_count
  FROM   public.document_items
  WHERE  document_id = p_document_id
    AND  source_type = 'mobile_estimate';
  IF v_item_count = 0 THEN
    RAISE EXCEPTION 'Avalie ao menos um painel antes de enviar';
  END IF;

  -- UPDATE + evento na mesma transação
  -- Se o INSERT falhar → ROLLBACK automático → UPDATE desfeito
  UPDATE public.documents SET
    approval_status    = 'submitted',
    submission_version = submission_version + 1,
    submitted_at       = now(),
    submitted_by       = v_actor,
    revision_note      = NULL
  WHERE id = p_document_id;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id, 'submitted', v_actor, NULL, now());
END;
$$;

REVOKE ALL ON FUNCTION public.submit_estimate(UUID,INT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.submit_estimate(UUID,INT) TO authenticated;

-- ─── 5c. Função: process_estimate_review ─────────────────────────────────────
-- Aprovar ('approved') ou devolver ('returned') um orçamento submetido.
-- Requer admin ativo ou supervisor com vínculo ativo na operação.
-- Motivo obrigatório e limitado a 500 chars na devolução (validado no banco).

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

  -- Usuário ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário inativo ou não autenticado';
  END IF;

  -- Ação válida
  IF p_action NOT IN ('approved', 'returned') THEN
    RAISE EXCEPTION 'Ação inválida: %', p_action;
  END IF;

  -- Motivo obrigatório e limite para devolução (validado no banco)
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

  -- Lock exclusivo
  SELECT d.approval_status,
         d.submission_version,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id
  FOR UPDATE OF d;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  -- Estado deve ser 'submitted'
  IF v_doc.approval_status <> 'submitted' THEN
    RAISE EXCEPTION
      'Decisão inválida: estado incompatível (atual: %)', v_doc.approval_status;
  END IF;

  -- Versão esperada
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

  -- UPDATE + evento (rollback automático se INSERT falhar)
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
    (p_document_id, p_action, v_actor, p_note, now());
END;
$$;

REVOKE ALL ON FUNCTION public.process_estimate_review(UUID,TEXT,INT,TEXT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.process_estimate_review(UUID,TEXT,INT,TEXT) TO authenticated;

-- ─── 5d. Função: assign_estimate_responsible ─────────────────────────────────
-- Admin atribui um técnico como responsável por um orçamento legado
-- (submitted_by IS NULL). Registra quem atribuiu e quando.

DROP FUNCTION IF EXISTS public.assign_estimate_responsible(UUID,UUID);

CREATE FUNCTION public.assign_estimate_responsible(
  p_document_id        UUID,
  p_technician_user_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor     UUID := auth.uid();
  v_doc       RECORD;
  v_tech_id   UUID;
  v_op_id     UUID;
BEGIN
  PERFORM set_config('app.review_bypass', 'true', true);

  -- Admin ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND perfil = 'admin' AND ativo = true
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente admin pode atribuir responsável';
  END IF;

  -- Documento
  SELECT d.approval_status,
         d.submitted_by,
         COALESCE(d.operation_id, c.operation_id) AS resolved_op_id
  INTO   v_doc
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  IF v_doc.submitted_by IS NOT NULL THEN
    RAISE EXCEPTION 'submitted_by já preenchido; atribuição não é necessária';
  END IF;

  IF v_doc.approval_status NOT IN ('submitted', 'revision_requested') THEN
    RAISE EXCEPTION
      'Atribuição só possível em orçamentos submitted ou revision_requested (atual: %)',
      v_doc.approval_status;
  END IF;

  -- Técnico deve ter permissão e vínculo ativo na mesma operação
  SELECT t.id INTO v_tech_id
  FROM   public.technicians t
  WHERE  t.user_id = p_technician_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário não cadastrado como técnico';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM   public.operation_members   om
    JOIN   public.technician_permissions tp ON tp.technician_id = om.technician_id
    WHERE  om.technician_id  = v_tech_id
      AND  om.operation_id   = v_doc.resolved_op_id
      AND  om.left_at       IS NULL
      AND  tp.permission     = 'can_create_individual_estimate'
  ) THEN
    RAISE EXCEPTION
      'Técnico não é membro ativo da operação com a permissão necessária';
  END IF;

  -- Atribuição (preserva submitted_by intacto)
  UPDATE public.documents SET
    submitted_by_assigned_to  = p_technician_user_id,
    submitted_by_assigned_by  = v_actor,
    submitted_by_assigned_at  = now()
  WHERE id = p_document_id;

  -- Evento de atribuição no histórico
  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES (
    p_document_id,
    'assigned',
    v_actor,
    'Responsável atribuído: ' || p_technician_user_id::text,
    now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assign_estimate_responsible(UUID,UUID) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.assign_estimate_responsible(UUID,UUID) TO authenticated;

-- ─── 5e. Função: get_review_history ──────────────────────────────────────────
-- Retorna o histórico de revisão de um orçamento.
-- Acesso restrito: admin, supervisor da operação ou técnico autorizado.

DROP FUNCTION IF EXISTS public.get_review_history(UUID);

CREATE FUNCTION public.get_review_history(p_document_id UUID)
RETURNS TABLE (
  event_id    UUID,
  event_type  TEXT,
  actor_id    UUID,
  note        TEXT,
  created_at  TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_op_id UUID;
BEGIN
  -- Resolver operação do documento
  SELECT COALESCE(d.operation_id, c.operation_id)
  INTO   v_op_id
  FROM   public.documents d
  LEFT JOIN public.cases c ON c.id = d.case_id
  WHERE  d.id = p_document_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Documento não encontrado'; END IF;

  -- Verificar acesso
  IF NOT (
    -- Admin ativo
    EXISTS (
      SELECT 1 FROM public.perfis
      WHERE id = v_actor AND perfil = 'admin' AND ativo = true
    )
    -- Supervisor ativo na operação
    OR EXISTS (
      SELECT 1
      FROM   public.perfis p
      JOIN   public.technicians t        ON t.user_id        = p.id
      JOIN   public.operation_members om ON om.technician_id = t.id
      WHERE  p.id          = v_actor
        AND  p.perfil       = 'supervisor'
        AND  p.ativo        = true
        AND  om.operation_id = v_op_id
        AND  om.left_at    IS NULL
    )
    -- Técnico autorizado na operação
    OR EXISTS (
      SELECT 1
      FROM   public.technicians t
      JOIN   public.operation_members   om ON om.technician_id = t.id
      JOIN   public.technician_permissions tp ON tp.technician_id = t.id
      WHERE  t.user_id       = v_actor
        AND  om.operation_id = v_op_id
        AND  om.left_at     IS NULL
        AND  tp.permission   = 'can_create_individual_estimate'
    )
  ) THEN
    RAISE EXCEPTION 'Acesso negado ao histórico deste orçamento';
  END IF;

  RETURN QUERY
  SELECT e.id, e.event_type, e.actor_id, e.note, e.created_at
  FROM   public.document_review_events e
  WHERE  e.document_id = p_document_id
  ORDER  BY e.created_at;
END;
$$;

REVOKE ALL ON FUNCTION public.get_review_history(UUID) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.get_review_history(UUID) TO authenticated;

-- ─── 6. Backfill idempotente ──────────────────────────────────────────────────
-- Registra orçamentos já submetidos como eventos de migração.
-- • submitted_at IS NOT NULL → created_at = submitted_at (data real de envio)
-- • submitted_at IS NULL     → created_at = now() + note 'migrado:etapa5:data-desconhecida'
-- O UNIQUE INDEX idx_review_events_migrated impede duplicação em re-execuções.

INSERT INTO public.document_review_events
  (document_id, event_type, actor_id, note, created_at)
SELECT
  d.id,
  'submitted',
  d.submitted_by,
  CASE
    WHEN d.submitted_at IS NOT NULL THEN 'migrado:etapa5'
    ELSE                                 'migrado:etapa5:data-desconhecida'
  END,
  CASE
    WHEN d.submitted_at IS NOT NULL THEN d.submitted_at
    ELSE                                 now()
  END
FROM public.documents d
WHERE d.doc_type        = 'estimate'
  AND d.approval_status IN ('submitted', 'revision_requested', 'approved')
  AND NOT EXISTS (
    SELECT 1 FROM public.document_review_events e
    WHERE  e.document_id = d.id
      AND  e.note LIKE 'migrado:etapa5%'
  );
