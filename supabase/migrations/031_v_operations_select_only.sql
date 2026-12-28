-- ============================================================
-- D'LEON ERP — v_operations: somente leitura
-- Migration: 031_v_operations_select_only.sql
-- Complementa a 030.
--
-- Motivo: a 030 revogava só de PUBLIC e anon. Onde a view já existia com
-- ACL ampla (ex.: produção, vinda do 008 com default privileges do Supabase),
-- authenticated e service_role ficaram com INSERT/UPDATE/DELETE/TRUNCATE/etc.
-- Esta migration deixa a view somente com SELECT para authenticated e
-- service_role, e sem nenhum acesso para anon e PUBLIC.
-- Idempotente: pode ser reaplicada em qualquer ambiente.
-- O dono (postgres) mantém seus privilégios.
-- ============================================================

BEGIN;

REVOKE ALL ON public.v_operations FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.v_operations TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
