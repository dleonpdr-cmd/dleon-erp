-- Migration: 013_estimate_permission_rls.sql
-- Objetivo: proteger escrita em technician_permissions (somente admins ativos)
--           e substituir o padrão DELETE-tudo + INSERT-tudo por uma função atômica
--           que preserva granted_by e granted_at das permissões já existentes.
--
-- Contexto:
--   • technician_permissions.id    = auth.uid()  (coluna da tabela perfis)
--   • A política anterior 'tech_perms_auth' permitia qualquer autenticado ler e gravar.
--   • A função usa SECURITY INVOKER: a RLS aplica como o chamador; auth.uid() retorna
--     corretamente o usuário da sessão JWT mesmo dentro do plpgsql.
--   • A verificação explícita de administrador ativo dentro da função é a primeira
--     linha de defesa — funciona inclusive quando a lista de permissões está vazia
--     (pois o DELETE também seria bloqueado pela RLS, mas o RAISE é mais claro).
--   • Não altera dados existentes nem o CHECK constraint das permissões.

-- ─── 1. Remover política aberta anterior ─────────────────────────────────────

DROP POLICY IF EXISTS "tech_perms_auth" ON technician_permissions;

-- ─── 2. Remover versão anterior da função (assinatura com 3 parâmetros) ───────
-- granted_by agora é derivado de auth.uid() dentro da função.

DROP FUNCTION IF EXISTS set_technician_permissions(UUID, TEXT[], UUID);

-- ─── 3. Leitura: qualquer usuário autenticado ─────────────────────────────────
-- Mobile lê a própria permissão; painel admin lê todos os técnicos.

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'technician_permissions' AND policyname = 'tech_perms_read'
  ) THEN
    CREATE POLICY "tech_perms_read"
      ON technician_permissions
      FOR SELECT TO authenticated
      USING (true);
  END IF;
END $$;

-- ─── 4. INSERT: somente admin ativo ──────────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'technician_permissions' AND policyname = 'tech_perms_insert_admin'
  ) THEN
    CREATE POLICY "tech_perms_insert_admin"
      ON technician_permissions
      FOR INSERT TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM perfis
          WHERE id = auth.uid() AND perfil = 'admin' AND ativo = true
        )
      );
  END IF;
END $$;

-- ─── 5. DELETE: somente admin ativo ──────────────────────────────────────────

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'technician_permissions' AND policyname = 'tech_perms_delete_admin'
  ) THEN
    CREATE POLICY "tech_perms_delete_admin"
      ON technician_permissions
      FOR DELETE TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM perfis
          WHERE id = auth.uid() AND perfil = 'admin' AND ativo = true
        )
      );
  END IF;
END $$;

-- ─── 6. Função atômica de substituição de permissões ─────────────────────────
--
-- Comportamento:
--   • Rejeita explicitamente qualquer chamador que não seja admin ativo —
--     inclusive quando p_permissions estiver vazio (intenção de revogar tudo).
--   • DELETE remove apenas as permissões ausentes da nova lista; as que
--     permanecem na lista NÃO são tocadas → granted_by e granted_at originais
--     ficam preservados.
--   • INSERT adiciona somente as permissões novas; usa auth.uid() como granted_by.
--   • Todo o bloco roda na mesma transação implícita do plpgsql: se o INSERT
--     falhar (valor fora do CHECK constraint, etc.), o DELETE é revertido e as
--     permissões anteriores ficam intactas.
--
-- SECURITY INVOKER (padrão): RLS aplica como o chamador; auth.uid() retorna
-- o usuário da sessão JWT, o mesmo usado pelas políticas acima.

CREATE OR REPLACE FUNCTION set_technician_permissions(
  p_technician_id UUID,
  p_permissions   TEXT[]          -- lista completa desejada; NULL ou '{}' revoga tudo
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
  -- Verificação explícita: rejeita quem não é administrador ativo.
  -- Funciona inclusive para lista vazia (intenção de revogar todas as permissões).
  IF NOT EXISTS (
    SELECT 1 FROM perfis
    WHERE id = auth.uid() AND perfil = 'admin' AND ativo = true
  ) THEN
    RAISE EXCEPTION
      'Acesso negado: somente administradores ativos podem alterar permissões de técnicos';
  END IF;

  -- Remove permissões que não estão na nova lista.
  -- Lógica de cobertura:
  --   p_permissions IS NULL   → 'IS NULL' é verdadeiro → apaga tudo
  --   p_permissions = '{}'    → 'perm <> ALL({})' é verdadeiro para todos → apaga tudo
  --   p_permissions não vazio → apaga somente quem não está na lista
  DELETE FROM technician_permissions
  WHERE technician_id = p_technician_id
    AND (p_permissions IS NULL OR permission <> ALL(p_permissions));

  -- Insere somente as permissões novas (as que já existem são mantidas intactas).
  -- granted_by = auth.uid() (admin que está salvando agora)
  -- granted_at = DEFAULT now() (aplicado pelo banco na inserção)
  IF p_permissions IS NOT NULL AND cardinality(p_permissions) > 0 THEN
    INSERT INTO technician_permissions (technician_id, permission, granted_by)
    SELECT p_technician_id, perm, auth.uid()
    FROM   unnest(p_permissions) AS perm
    WHERE  NOT EXISTS (
      SELECT 1 FROM technician_permissions
      WHERE  technician_id = p_technician_id AND permission = perm
    );
  END IF;
END;
$$;

-- Permite que autenticados chamem a função via RPC
-- (a verificação interna + RLS da tabela são as guardas reais)
GRANT EXECUTE ON FUNCTION set_technician_permissions(UUID, TEXT[]) TO authenticated;

-- ─── Verificações pós-migration (executar manualmente) ───────────────────────
--
-- 1. Políticas ativas:
-- SELECT policyname, cmd, roles
-- FROM pg_policies WHERE tablename = 'technician_permissions'
-- ORDER BY policyname;
-- → tech_perms_delete_admin | DELETE | {authenticated}
-- → tech_perms_insert_admin | INSERT | {authenticated}
-- → tech_perms_read         | SELECT | {authenticated}
--
-- 2. Função registrada:
-- SELECT routine_name, security_type FROM information_schema.routines
-- WHERE routine_name = 'set_technician_permissions';
-- → set_technician_permissions | INVOKER
--
-- 3. Teste de rejeição (como usuário não-admin):
-- SELECT set_technician_permissions('<uuid-tecnico>', ARRAY['can_approve_qc']);
-- → ERROR: Acesso negado: somente administradores ativos podem alterar permissões
