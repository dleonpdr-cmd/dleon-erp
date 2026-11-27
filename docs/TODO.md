# TODO — D'LEON ERP

> Débitos técnicos, bugs conhecidos e melhorias pendentes.  
> Atualizar sempre que identificar um novo item ou resolver um existente.

---

## Débitos técnicos

### Alta prioridade

- [ ] **Migrations fora do lugar**: `003_pagamentos.sql` e `004_commissions.sql` estão na raiz do projeto, não em `supabase/migrations/`. Devem ser movidos para o diretório padrão.  
  _Risco: baixo (só organização). Não afeta banco pois já foram aplicados manualmente._

- [ ] **Tipos duplicados**: `types/pagamentos.ts` e `lib/types/pagamentos.ts` têm o mesmo conteúdo. Manter apenas em `types/` e atualizar imports.  
  _Arquivos afetados: ~3-5 imports._

- [ ] **`types/database.types.ts` possivelmente vazio**: arquivo tem apenas 27 bytes. Verificar se precisa ser regenerado via `supabase gen types typescript`.

### Média prioridade

- [ ] **`components/pagamentos/` vs `components/payments/`**: dois módulos para o mesmo domínio financeiro com nomenclatura diferente (PT vs EN). Devem ser unificados em uma pasta única no futuro.

- [ ] **`app/api/pagamentos/` vs `app/api/payments/`**: mesma situação. Verificar qual é o primário e unificar.

- [ ] **`components/pagamentos/ModalNovaFatura.tsx.bak`**: arquivo de backup órfão. Remover após confirmar que não contém código útil.

- [ ] **`prompt_debug_v2.md` na raiz**: arquivo de debug pessoal que não deve estar no repositório. Deletar.

### Baixa prioridade (componentes grandes — candidatos a divisão)

- [ ] **`EstimativaShell.tsx` (~44KB)**: editor, preview A4 e modal de envio misturados. Candidato a divisão em `EstimativaEditor.tsx` + `EstimativaSendModal.tsx`.

- [ ] **`CommissionShell.tsx` (~26KB)**: lógica de comissões, fechamento e pagamento misturados. Candidato a divisão.

- [ ] **`OperationShell.tsx` (~24KB)**: shell principal da operação com múltiplas seções. Candidato a divisão.

- [ ] **`OperationQueueShell.tsx` (~24KB)**: fila da operação (admin). Candidato a divisão.

- [ ] **`WorkflowTemplateShell.tsx` (~20KB)**: editor de templates. Candidato a divisão.

- [ ] **`MobileHomeSupervisor.tsx` (~20KB)**: dashboard supervisor. Candidato a divisão.

- [ ] **`workflow/actions.ts` (~711 linhas)**: mistura mutações com queries. Candidato a divisão em `actions.ts` + `queries.ts`.

- [ ] **`work-orders/actions.ts` (~582 linhas)**: CRUD + lógica de status. Candidato a divisão.

### Segurança

- [ ] **[CRÍTICO] Verificar GitHub PAT revogado**: Durante sessão de 2026-11-27, um Personal Access Token do GitHub foi acidentalmente exposto em chat durante uma operação de git push. O usuário foi alertado para revogar em github.com/settings/tokens. **Verificar se foi feito.**

### Testes pendentes

- [ ] **Fluxo "Finalizar orçamento" em produção**: O botão foi implementado mas não foi testado manualmente em produção (clique → transição para `review` → redirect para `/mobile`). Testar com documento real.
- [ ] **VehicleMapRevisao com `approval_status = 'review'`**: Confirmar que o botão aparece desabilitado ("✓ Enviado para revisão") corretamente.

### Bugs conhecidos

- [ ] **`CommissionShell.tsx` — TS2367**: comparação com `'awaiting_liberation'` que não existe no tipo de status atual. Corrigir o enum de status ou remover a comparação.

- [ ] **`documents.sent_at` inexistente**: `enviarEmailAction` em `app/api/estimativas/actions.ts` (linha ~345) executa `.update({ send_status: 'sent', sent_at: now })`, mas a coluna `sent_at` **não existe** na tabela `documents`. O PostgREST pode ignorar silenciosamente a coluna desconhecida ou retornar erro. Corrigir adicionando a coluna via migration de limpeza ou removendo o campo do update.  
  _Confirmado via `information_schema.columns` em 2026-08-26. Não faz parte da migration 011._

---

## Melhorias UX (mobile)

- [ ] **Fotos na inspeção**: placeholder `📷 Foto — em breve` já existe no formulário de inspeção. Implementar upload quando `inspection_findings.photo_url` for populado (Fase G).
- [ ] **Timer offline**: timer para quando o técnico perde conexão e a task continua in_progress.
- [ ] **Pull-to-refresh**: substituir `router.refresh()` por um gesto de pull-to-refresh na home mobile.

---

## Infraestrutura

- [ ] **`.env.example`** não existe. Criar com as variáveis necessárias documentadas (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, RESEND_API_KEY, etc.).
- [ ] **Testes automatizados**: zero coverage atualmente. Adicionar testes E2E (Playwright) para o fluxo crítico de workflow.
- [ ] **CI/CD**: configurar GitHub Actions para rodar `tsc --noEmit` e lint em cada PR.
- [ ] **`docs/README.md`**: estava vazio — substituído com índice completo (2026-08-25).

---

## Funcionalidades futuras (ver ROADMAP.md)

- [ ] Fase F — KPIs e relatórios de operação (Admin)
- [ ] Fase G — Upload de fotos (inspection_findings)
- [ ] Fase H — Push notifications
- [ ] Fase I — Assinatura digital de estimativas
- [ ] Fase J — Relatórios e BI
- [ ] Fase K — Multi-empresa
