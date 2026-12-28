-- ============================================================
-- D'LEON ERP — Correção da view v_operations
-- Migration: 030_fix_v_operations.sql
-- STATUS: JÁ APLICADA EM PRODUÇÃO (Supabase arikuodlfpjrtbwlxnvl, 2026-12-28)
--         e em homologação. Registrada aqui para reaplicar em outros ambientes.
--         Esta migration NÃO restringe sozinha as permissões a somente leitura:
--         isso é garantido pela 031_v_operations_select_only.sql, que deve rodar
--         logo depois desta.
--
-- O que corrige:
--  1. View inexistente em homologação → tela Operações vazia (a página
--     engole o erro e devolve lista vazia).
--  2. security_invoker = true: a view respeita a RLS de quem consulta
--     (técnico só vê totais das operações a que pertence).
--  3. Privilégios: revoga de PUBLIC e anon e concede SELECT a authenticated e
--     service_role. Onde a view já tinha ACL ampla (produção), authenticated e
--     service_role mantiveram INSERT/UPDATE/DELETE etc.; o acesso somente para
--     leitura é garantido pela 031_v_operations_select_only.sql.
--  4. Contagens por subconsultas laterais. No 008 o JOIN com
--     operation_members multiplicava as linhas de cases e inflava
--     SUM(total_amount) (uma vez por membro ativo).
--  5. Expõe tracking_mode e qc_required (migration 017), lidos pela tela.
--  6. Garante start_date, end_date, target_vehicle_count e notes: o
--     formulário "Nova operação" grava esses campos; a tabela de
--     homologação não os tinha. Onde já existem (008) é no-op.
--  7. Status 'draft' aceito (o formulário oferece "Rascunho").
--  8. CONTADORES POR ORDEM DE SERVIÇO (cada carro conta uma vez):
--       OS válida = work_orders.status <> 'cancelled'
--       Pendente     : sem OS válida, ou todas as OS válidas em 'waiting'
--       Em operação  : alguma OS válida em in_progress, paused, qc_rejected
--                      ou waiting_qc; ou (alguma concluída e alguma ainda
--                      em 'waiting')
--       Finalizado   : todas as OS válidas concluíram o reparo
--                      (completed, ready_to_invoice, invoiced)
--     Qualquer status válido não listado conta como "em operação".
--     total_cases = pendentes + em operação + finalizados, sempre.
--
-- Ordem das colunas: a view do 008 (produção) e a view temporária de
-- homologação têm ordens diferentes (esta tem tracking_mode/qc_required no
-- meio). CREATE OR REPLACE VIEW exige manter as colunas existentes na mesma
-- ordem, então o script detecta a ordem da view atual e a preserva, sem
-- apagar a view:
--   - sem view, ou view do 008: ordem do 008 + tracking_mode, qc_required ao final
--   - view de homologação (tracking_mode na posição 5): essa mesma ordem
-- ============================================================

BEGIN;

-- ─── 1. Colunas usadas pelo formulário (no-op se já existirem) ────────────────
ALTER TABLE public.operations
  ADD COLUMN IF NOT EXISTS start_date           DATE,
  ADD COLUMN IF NOT EXISTS end_date             DATE,
  ADD COLUMN IF NOT EXISTS target_vehicle_count INT,
  ADD COLUMN IF NOT EXISTS notes                TEXT;

-- ─── 2. Status 'draft' aceito (só recria o CHECK se faltar) ───────────────────
DO $$
DECLARE
  v_name text;
  v_def  text;
BEGIN
  SELECT c.conname, pg_get_constraintdef(c.oid)
    INTO v_name, v_def
    FROM pg_constraint c
   WHERE c.conrelid = 'public.operations'::regclass
     AND c.contype = 'c'
     AND pg_get_constraintdef(c.oid) ILIKE '%status%active%'
   LIMIT 1;

  IF v_name IS NOT NULL AND v_def NOT ILIKE '%draft%' THEN
    EXECUTE format('ALTER TABLE public.operations DROP CONSTRAINT %I', v_name);
    ALTER TABLE public.operations
      ADD CONSTRAINT operations_status_check
      CHECK (status IN ('draft','active','paused','completed','cancelled'));
  END IF;
END $$;

-- ─── 3. View (preserva a ordem de colunas da view existente) ──────────────────
DO $migration$
DECLARE
  v_cols text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = to_regclass('public.v_operations')
       AND attnum = 5 AND attname = 'tracking_mode' AND NOT attisdropped
  ) THEN
    v_cols := 'op.id, op.name, op.status, op.budget_type_default,
      op.tracking_mode, op.qc_required, op.workflow_template_id,
      op.start_date, op.end_date, op.target_vehicle_count, op.notes,
      op.created_at, op.updated_at, op.customer_id,
      cu.name AS customer_name,
      COALESCE(c.total_cases, 0)::bigint       AS total_cases,
      COALESCE(c.completed_cases, 0)::bigint   AS completed_cases,
      COALESCE(c.in_progress_cases, 0)::bigint AS in_progress_cases,
      COALESCE(c.pending_cases, 0)::bigint     AS pending_cases,
      COALESCE(c.total_amount, 0)              AS total_amount,
      COALESCE(m.active_members, 0)::bigint    AS active_members';
  ELSE
    v_cols := 'op.id, op.name, op.status, op.budget_type_default,
      op.workflow_template_id,
      op.start_date, op.end_date, op.target_vehicle_count, op.notes,
      op.created_at, op.updated_at, op.customer_id,
      cu.name AS customer_name,
      COALESCE(c.total_cases, 0)::bigint       AS total_cases,
      COALESCE(c.completed_cases, 0)::bigint   AS completed_cases,
      COALESCE(c.in_progress_cases, 0)::bigint AS in_progress_cases,
      COALESCE(c.pending_cases, 0)::bigint     AS pending_cases,
      COALESCE(c.total_amount, 0)              AS total_amount,
      COALESCE(m.active_members, 0)::bigint    AS active_members,
      op.tracking_mode, op.qc_required';
  END IF;

  EXECUTE 'CREATE OR REPLACE VIEW public.v_operations WITH (security_invoker = true) AS
  SELECT ' || v_cols || '
  FROM public.operations op
  LEFT JOIN public.customers cu ON cu.id = op.customer_id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*)                                          AS total_cases,
      COUNT(*) FILTER (WHERE x.faixa = ''completed'')   AS completed_cases,
      COUNT(*) FILTER (WHERE x.faixa = ''in_progress'') AS in_progress_cases,
      COUNT(*) FILTER (WHERE x.faixa = ''pending'')     AS pending_cases,
      COALESCE(SUM(x.total_amount), 0)                  AS total_amount
    FROM (
      SELECT
        cs.total_amount,
        CASE
          WHEN w.n_valid = 0 OR w.n_wait = w.n_valid THEN ''pending''
          WHEN w.n_valid - w.n_wait - w.n_done > 0   THEN ''in_progress''
          WHEN w.n_done > 0 AND w.n_wait > 0         THEN ''in_progress''
          ELSE ''completed''
        END AS faixa
      FROM public.cases cs
      CROSS JOIN LATERAL (
        SELECT
          COUNT(*) FILTER (WHERE wo.status <> ''cancelled'')                                   AS n_valid,
          COUNT(*) FILTER (WHERE wo.status = ''waiting'')                                      AS n_wait,
          COUNT(*) FILTER (WHERE wo.status IN (''completed'',''ready_to_invoice'',''invoiced'')) AS n_done
        FROM public.work_orders wo
        WHERE wo.case_id = cs.id
      ) w
      WHERE cs.operation_id = op.id
    ) x
  ) c ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS active_members
    FROM public.operation_members om
    WHERE om.operation_id = op.id AND om.left_at IS NULL
  ) m ON true';
END
$migration$;

-- ─── 4. Privilégios ───────────────────────────────────────────────────────────
REVOKE ALL ON public.v_operations FROM PUBLIC, anon;
GRANT SELECT ON public.v_operations TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
