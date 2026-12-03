-- ============================================================
-- D'LEON ERP — Patch: Conferência de QC simples restrita a admin
-- Arquivo: homolog/018_patch_qc_admin_permission.sql
--
-- Aplique SOMENTE em homologação (krvqidwcmbuhivnjzslf).
-- Para produção, criar migration 018 separada após aprovação.
--
-- Altera: aprovar_qc_simples, devolver_qc_simples
-- Regra: somente perfil='admin' AND ativo=true pode conferir ou devolver.
-- ============================================================

-- ─── aprovar_qc_simples (admin only) ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.aprovar_qc_simples(p_work_order_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID        := auth.uid();
  v_now   TIMESTAMPTZ := now();
  v_wo    RECORD;
BEGIN
  -- Auth: somente admin ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND ativo = true AND perfil = 'admin'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente administradores podem conferir OS';
  END IF;

  -- Carregar OS
  SELECT status, tracking_mode, case_id INTO v_wo
  FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OS não encontrada';
  END IF;

  IF v_wo.status <> 'waiting_qc' THEN
    RAISE EXCEPTION 'OS não está aguardando conferência (status atual: %)', v_wo.status;
  END IF;

  IF v_wo.tracking_mode <> 'simple' THEN
    RAISE EXCEPTION 'Conferência simples disponível apenas em OS no modo simples. Use o QC completo.';
  END IF;

  -- Gravar decisão: quem conferiu e quando
  INSERT INTO public.quality_checks (work_order_id, status, reviewer_id, reviewed_at)
  VALUES (p_work_order_id, 'approved', v_actor, v_now);

  -- Atualizar OS: completed + qc_approved_at preenchido
  UPDATE public.work_orders
  SET status        = 'completed',
      qc_approved_at = v_now,
      updated_at    = v_now
  WHERE id = p_work_order_id;

  -- Auditoria
  INSERT INTO public.work_order_events (work_order_id, event_type, user_id, payload)
  VALUES (p_work_order_id, 'qc_approved', v_actor,
          jsonb_build_object('mode', 'simple', 'reviewed_at', v_now));
END;
$$;

-- ─── devolver_qc_simples (admin only) ─────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.devolver_qc_simples(
  p_work_order_id UUID,
  p_motivo        TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor UUID        := auth.uid();
  v_now   TIMESTAMPTZ := now();
  v_wo    RECORD;
BEGIN
  -- Auth: somente admin ativo
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND ativo = true AND perfil = 'admin'
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente administradores podem devolver OS para reparo';
  END IF;

  -- Motivo obrigatório
  IF p_motivo IS NULL OR trim(p_motivo) = '' THEN
    RAISE EXCEPTION 'Motivo da devolução é obrigatório';
  END IF;

  -- Carregar OS
  SELECT status, tracking_mode INTO v_wo
  FROM public.work_orders WHERE id = p_work_order_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OS não encontrada';
  END IF;

  IF v_wo.status <> 'waiting_qc' THEN
    RAISE EXCEPTION 'OS não está aguardando conferência (status atual: %)', v_wo.status;
  END IF;

  IF v_wo.tracking_mode <> 'simple' THEN
    RAISE EXCEPTION 'Devolução simples disponível apenas em OS no modo simples.';
  END IF;

  -- Gravar decisão: quem devolveu, quando e motivo
  INSERT INTO public.quality_checks (work_order_id, status, reviewer_id, reviewed_at, rejection_reason)
  VALUES (p_work_order_id, 'rejected', v_actor, v_now, p_motivo);

  -- Devolver para in_progress; resetar finished_at para técnico poder finalizar de novo
  UPDATE public.work_orders
  SET status        = 'in_progress',
      finished_at   = NULL,
      qc_approved_at = NULL,
      updated_at    = v_now
  WHERE id = p_work_order_id;

  -- Auditoria
  INSERT INTO public.work_order_events (work_order_id, event_type, user_id, payload)
  VALUES (p_work_order_id, 'returned_to_repair', v_actor,
          jsonb_build_object('mode', 'simple', 'motivo', p_motivo, 'reviewed_at', v_now));
END;
$$;

-- ─── Re-grants (mesmos de antes) ──────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.aprovar_qc_simples(UUID)       FROM PUBLIC;
REVOKE ALL ON FUNCTION public.devolver_qc_simples(UUID, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.aprovar_qc_simples(UUID)       TO authenticated;
GRANT EXECUTE ON FUNCTION public.devolver_qc_simples(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
