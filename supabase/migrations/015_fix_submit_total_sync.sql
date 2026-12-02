-- ─────────────────────────────────────────────────────────────────────────────
-- 015_fix_submit_total_sync.sql
-- Corrige submit_estimate para sincronizar subtotal / tax_amount / total_amount
-- a partir de document_items na mesma transação do envio.
--
-- Raiz do problema: save_panel_for_review só gravava em document_items; a coluna
-- documents.total_amount permanecia com o valor antigo (¥0 para orçamentos
-- mobile criados sem itens iniciais).  A lista "Aguardando revisão" lia
-- total_amount enquanto o detalhe somava document_items dinamicamente —
-- divergência visível.
--
-- Solução: calcular uma vez (SUM(di.subtotal)) antes do UPDATE de envio e
-- incluir subtotal / tax_amount / total_amount no mesmo UPDATE + evento.
-- Cobre primeiro envio (draft/pending) e reenvio (revision_requested).
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.submit_estimate(
  p_document_id      UUID,
  p_expected_version INT    -- 0 para docs que nunca passaram pelo novo fluxo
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

  -- ── Recalcular totais dos itens ───────────────────────────────────────────
  -- Calculado uma vez antes do UPDATE para usar nas três colunas financeiras.
  -- Inclui todos os itens do documento (mobile + eventuais legados), igual ao
  -- cálculo do detalhe em EstimativaShell.tsx.
  SELECT COALESCE(SUM(subtotal), 0)
  INTO   v_subtotal
  FROM   public.document_items
  WHERE  document_id = p_document_id;

  v_tax_amount   := ROUND(v_subtotal * 0.1);
  v_total_amount := v_subtotal + v_tax_amount;

  -- ── UPDATE + evento na mesma transação ───────────────────────────────────
  -- Se o INSERT de evento falhar → ROLLBACK automático → UPDATE desfeito.
  UPDATE public.documents SET
    approval_status    = 'submitted',
    submission_version = submission_version + 1,
    submitted_at       = now(),
    submitted_by       = v_actor,
    revision_note      = NULL,
    subtotal           = v_subtotal,
    tax_amount         = v_tax_amount,
    total_amount       = v_total_amount
  WHERE id = p_document_id;

  INSERT INTO public.document_review_events
    (document_id, event_type, actor_id, note, created_at)
  VALUES
    (p_document_id, 'submitted', v_actor, NULL, now());
END;
$$;

REVOKE ALL ON FUNCTION public.submit_estimate(UUID,INT) FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION public.submit_estimate(UUID,INT) TO authenticated;
