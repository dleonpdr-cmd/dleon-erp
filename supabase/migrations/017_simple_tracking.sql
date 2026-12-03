-- ============================================================
-- D'LEON ERP — Modo Simples de Acompanhamento + Bridge Faturamento
-- Migration: 017_simple_tracking.sql
--
-- SEGURO para produção: todas as instruções são idempotentes.
-- Aplique SOMENTE em arikuodlfpjrtbwlxnvl (produção).
-- ============================================================

-- ─── 1. operations: config de modo de acompanhamento ────────────────────────

ALTER TABLE public.operations
  ADD COLUMN IF NOT EXISTS tracking_mode TEXT NOT NULL DEFAULT 'detailed'
    CHECK (tracking_mode IN ('detailed', 'simple')),
  ADD COLUMN IF NOT EXISTS qc_required BOOLEAN NOT NULL DEFAULT true;

COMMENT ON COLUMN public.operations.tracking_mode IS
  'Modo de acompanhamento da OS: detailed (fluxo completo) ou simple (iniciar/finalizar)';
COMMENT ON COLUMN public.operations.qc_required IS
  'Se true, exige conferência final antes de concluir (válido em ambos os modos)';

-- ─── 2. work_orders: snapshot de modo + guard de faturamento ────────────────

ALTER TABLE public.work_orders
  ADD COLUMN IF NOT EXISTS tracking_mode TEXT NOT NULL DEFAULT 'detailed'
    CHECK (tracking_mode IN ('detailed', 'simple')),
  ADD COLUMN IF NOT EXISTS qc_required BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS fatura_id UUID REFERENCES public.faturas(id);

-- Novo status 'invoiced': OS faturada pelo financeiro
ALTER TABLE public.work_orders
  DROP CONSTRAINT IF EXISTS work_orders_status_check;
ALTER TABLE public.work_orders
  ADD CONSTRAINT work_orders_status_check
    CHECK (status IN (
      'waiting', 'in_progress', 'paused',
      'waiting_qc', 'qc_rejected',
      'completed', 'ready_to_invoice', 'invoiced', 'cancelled'
    ));

COMMENT ON COLUMN public.work_orders.tracking_mode IS
  'Herdado da operação no momento de criação — não muda depois';
COMMENT ON COLUMN public.work_orders.qc_required IS
  'Herdado da operação — se false, finishRepair vai direto para completed';
COMMENT ON COLUMN public.work_orders.fatura_id IS
  'Preenchido pela RPC faturar_work_orders. Guard contra faturamento duplo.';

-- ─── 3. faturas: suporte ao novo sistema (work_orders) ──────────────────────
-- Faturas legadas: cliente_id SET, customer_id NULL, work_order_ids = {}
-- Faturas novas:   cliente_id NULL, customer_id SET, work_order_ids = [...]

ALTER TABLE public.faturas
  ALTER COLUMN cliente_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES public.customers(id),
  ADD COLUMN IF NOT EXISTS work_order_ids UUID[] NOT NULL DEFAULT '{}';

-- Sequência para numeração de faturas novas (independente das legadas)
CREATE SEQUENCE IF NOT EXISTS public.faturas_wo_numero_seq START 1;

-- ─── 4. v_work_orders: expor colunas novas ──────────────────────────────────
-- IMPORTANTE: as colunas existentes são preservadas na mesma ordem (posições 1-26).
-- tracking_mode, qc_required e fatura_id são acrescentadas no final (posições 27-29)
-- para não deslocar código que acessa colunas por posição.

CREATE OR REPLACE VIEW public.v_work_orders AS
SELECT
  wo.id,
  wo.wo_number,
  wo.status,
  wo.started_at,
  wo.finished_at,
  wo.qc_approved_at,
  wo.ready_to_invoice_at,
  wo.created_at,
  wo.updated_at,
  wo.case_id,
  c.case_number,
  c.type          AS case_type,
  c.total_amount,
  wo.document_id,
  wo.responsible_technician_id,
  t.name          AS responsible_name,
  c.customer_id,
  cu.name         AS customer_name,
  c.vehicle_id,
  v.make          AS vehicle_make,
  v.model         AS vehicle_model,
  v.year          AS vehicle_year,
  v.plate         AS vehicle_plate,
  -- contagem de painéis
  (SELECT COUNT(*) FROM public.work_order_items wi WHERE wi.work_order_id = wo.id)                                      AS total_items,
  (SELECT COUNT(*) FROM public.work_order_items wi WHERE wi.work_order_id = wo.id AND wi.status = 'completed')          AS completed_items,
  -- pausa ativa
  (SELECT COUNT(*) FROM public.work_order_pauses wp WHERE wp.work_order_id = wo.id AND wp.ended_at IS NULL) > 0        AS is_paused,
  -- colunas novas (acrescentadas no final para não deslocar as existentes)
  wo.tracking_mode,
  wo.qc_required,
  wo.fatura_id
FROM public.work_orders wo
JOIN public.cases     c  ON c.id  = wo.case_id
JOIN public.customers cu ON cu.id = c.customer_id
JOIN public.vehicles  v  ON v.id  = c.vehicle_id
LEFT JOIN public.technicians t ON t.id = wo.responsible_technician_id;

-- ─── 5. RPC: aprovar_qc_simples ─────────────────────────────────────────────
-- Grava decisão + responsável + data, preenche qc_approved_at, muda status.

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
  -- Auth: usuário ativo
  IF NOT EXISTS (SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true) THEN
    RAISE EXCEPTION 'Usuário não autorizado ou inativo';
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

-- ─── 6. RPC: devolver_qc_simples ────────────────────────────────────────────
-- Exige motivo, grava decisão, devolve para in_progress.
-- Técnico pode finalizar novamente (finished_at resetado).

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
  -- Auth: usuário ativo
  IF NOT EXISTS (SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo = true) THEN
    RAISE EXCEPTION 'Usuário não autorizado ou inativo';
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

-- ─── 7. RPC: faturar_work_orders ────────────────────────────────────────────
-- Atômica e à prova de concorrência.
-- Trava as linhas em ordem estável (ORDER BY id) para evitar deadlock.
-- Valida: lista vazia, IDs repetidos, OS inelegível, clientes distintos,
--         cliente correto, valor positivo.
-- Exige perfil 'admin' ou 'financeiro'.

CREATE OR REPLACE FUNCTION public.faturar_work_orders(
  p_work_order_ids  UUID[],
  p_customer_id     UUID,
  p_valor_total     NUMERIC,
  p_data_vencimento DATE,
  p_observacoes     TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_actor      UUID        := auth.uid();
  v_locked_ids UUID[];
  v_fatura_id  UUID;
  v_numero     TEXT;
  v_expected   INT;
  v_distinct   INT;
  v_cust_count INT;
BEGIN
  -- ── Auth: financeiro ou admin ──────────────────────────────────────────────
  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = v_actor AND ativo = true
      AND perfil IN ('admin', 'financeiro')
  ) THEN
    RAISE EXCEPTION 'Acesso negado: somente financeiro ou admin podem faturar';
  END IF;

  -- ── Validar lista ──────────────────────────────────────────────────────────
  IF p_work_order_ids IS NULL OR array_length(p_work_order_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'Lista de OS vazia';
  END IF;
  v_expected := array_length(p_work_order_ids, 1);

  -- Rejeitar IDs repetidos
  SELECT COUNT(DISTINCT x) INTO v_distinct FROM unnest(p_work_order_ids) x;
  IF v_distinct < v_expected THEN
    RAISE EXCEPTION 'Lista contém % ID(s) duplicado(s)', (v_expected - v_distinct);
  END IF;

  -- ── Validar valor ──────────────────────────────────────────────────────────
  IF p_valor_total IS NULL OR p_valor_total <= 0 THEN
    RAISE EXCEPTION 'Valor da fatura deve ser maior que zero';
  END IF;

  -- ── Validar cliente ────────────────────────────────────────────────────────
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id) THEN
    RAISE EXCEPTION 'Cliente não encontrado';
  END IF;

  -- ── Travar em ordem estável (evita deadlock entre requests concorrentes) ───
  SELECT ARRAY_AGG(id ORDER BY id) INTO v_locked_ids
  FROM (
    SELECT id
    FROM public.work_orders
    WHERE id = ANY(p_work_order_ids)
      AND status = 'ready_to_invoice'
      AND fatura_id IS NULL
    ORDER BY id
    FOR UPDATE
  ) locked;

  -- ── Verificar que todas as OS solicitadas foram travadas e são elegíveis ───
  IF v_locked_ids IS NULL OR array_length(v_locked_ids, 1) <> v_expected THEN
    RAISE EXCEPTION
      'OS inelegíveis: % de % disponíveis (já faturadas, status inválido ou não encontradas)',
      COALESCE(array_length(v_locked_ids, 1), 0), v_expected;
  END IF;

  -- ── Validar: todas as OS pertencem ao mesmo cliente ───────────────────────
  SELECT COUNT(DISTINCT ca.customer_id) INTO v_cust_count
  FROM public.work_orders wo
  JOIN public.cases ca ON ca.id = wo.case_id
  WHERE wo.id = ANY(v_locked_ids);

  IF v_cust_count > 1 THEN
    RAISE EXCEPTION 'OS pertencem a clientes distintos. Fature separadamente por cliente.';
  END IF;

  -- ── Validar: cliente informado corresponde ao cliente das OS ──────────────
  IF NOT EXISTS (
    SELECT 1
    FROM public.work_orders wo
    JOIN public.cases ca ON ca.id = wo.case_id
    WHERE wo.id = v_locked_ids[1]
      AND ca.customer_id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'Cliente informado não corresponde ao cliente das OS';
  END IF;

  -- ── Gerar número da fatura ─────────────────────────────────────────────────
  v_numero := 'FAT-' || TO_CHAR(NOW(), 'YYYY') || '-' ||
              LPAD(NEXTVAL('public.faturas_wo_numero_seq')::TEXT, 6, '0');

  -- ── Criar fatura (mesma transação) ────────────────────────────────────────
  -- cliente_id NULL = fatura do sistema novo; customer_id = novo sistema
  INSERT INTO public.faturas (
    numero, cliente_id, customer_id,
    work_order_ids, os_ids,
    valor_total, data_vencimento, observacoes, status
  ) VALUES (
    v_numero, NULL, p_customer_id,
    v_locked_ids, '{}',
    p_valor_total, p_data_vencimento, p_observacoes, 'aberta'
  ) RETURNING id INTO v_fatura_id;

  -- ── Vincular e fechar OS (mesma transação) ────────────────────────────────
  UPDATE public.work_orders
  SET status    = 'invoiced',
      fatura_id = v_fatura_id,
      updated_at = now()
  WHERE id = ANY(v_locked_ids);

  -- ── Auditoria por OS ──────────────────────────────────────────────────────
  INSERT INTO public.work_order_events (work_order_id, event_type, user_id, payload)
  SELECT wo_id,
         'ready_to_invoice',
         v_actor,
         jsonb_build_object('fatura_id', v_fatura_id, 'numero', v_numero, 'action', 'invoiced')
  FROM unnest(v_locked_ids) AS t(wo_id);

  RETURN v_fatura_id;
END;
$$;

-- ─── Grants ──────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.aprovar_qc_simples(UUID)                              FROM PUBLIC;
REVOKE ALL ON FUNCTION public.devolver_qc_simples(UUID, TEXT)                       FROM PUBLIC;
REVOKE ALL ON FUNCTION public.faturar_work_orders(UUID[], UUID, NUMERIC, DATE, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.aprovar_qc_simples(UUID)                              TO authenticated;
GRANT EXECUTE ON FUNCTION public.devolver_qc_simples(UUID, TEXT)                       TO authenticated;
GRANT EXECUTE ON FUNCTION public.faturar_work_orders(UUID[], UUID, NUMERIC, DATE, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
