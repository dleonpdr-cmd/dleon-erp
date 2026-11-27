# HANDOVER — D'LEON ERP

> **Propósito:** Documento de transferência de contexto entre IAs (Claude, ChatGPT) e qualquer desenvolvedor.  
> Este arquivo é a **fonte central de verdade** sobre o estado atual do projeto.  
> Deve ser atualizado ao final de cada fase ou funcionalidade importante.  
> **Não contém senhas, tokens, API keys ou credenciais.**
>
> Última atualização: 2026-11-27  
> Atualizado por: Claude (Anthropic)  
> Fase concluída: Mobile Estimativa — Tela de Revisão (VehicleMapRevisao)

---

## 1. Estado atual do projeto

O D'LEON ERP é um sistema de gestão para empresas de PDR (Paintless Dent Repair) focado no mercado japonês. O sistema está **em produção** com as seguintes camadas funcionais:

- **Admin web** (desktop): gestão de operações, casos, veículos, financeiro, ordens de serviço, workflows
- **Mobile app** (rotas `/mobile`): app para técnicos PDR, inspetores, montadores e supervisores
- **Mobile estimativa** (rotas `/mobile/estimativa`): módulo separado para criação de orçamentos via mapa SVG do veículo

**Status geral:** Estável em produção. Fases A–E concluídas. A tela de Revisão do Orçamento (ponto final do fluxo de estimativa mobile) foi implementada e validada em 2026-11-27.

**URL de produção:** https://dleon-erp.vercel.app  
**Repositório:** https://github.com/dleonpdr-cmd/dleon-erp  
**Banco de dados:** Supabase (PostgreSQL gerenciado)

---

## 2. Último commit e status do deploy

| Campo | Valor |
|---|---|
| Último commit | `9fef85b` |
| Mensagem | `feat: tela de revisão do orçamento mobile (VehicleMapRevisao)` |
| Branch | `main` |
| Deploy | Vercel — automático via push em `main` |
| Status do deploy | ✅ Produção saudável |
| Status do Supabase | ✅ Healthy (foi necessário reativar manualmente em 2026-11-27 após pausa automática por inatividade) |

**⚠️ Atenção:** O Supabase free tier pausa projetos após 7 dias de inatividade. Caso o site retorne 504 MIDDLEWARE_INVOCATION_TIMEOUT, acessar o dashboard do Supabase e aguardar o projeto voltar ao status "Healthy" (~2 minutos).

---

## 3. Funcionalidades concluídas

### Infraestrutura
- Setup Next.js 15 (App Router) + Supabase + TypeScript + Vercel
- Autenticação completa com middleware e RLS
- Layout admin (AppShell, sidebar) + layout mobile (dark, 430px)

### Módulo Financeiro Admin
- Tabela de preços (`/precos`)
- Estimativas/Orçamentos — editor completo, geração de PDF, envio por email (Resend)
- Pagamentos — registro e listagem
- Comissões — cálculo, fechamento, pagamento
- Repasse — solicitação, liberação, registro
- Dashboard consolidado

### Módulo Operacional Admin
- Clientes, Veículos, Casos
- Ordens de Serviço (Work Orders)
- Operações (blocos de trabalho por cliente/concessionária)
- Perfis de técnicos, roles, sessão de operação

### Workflow Engine
- Templates de workflow (etapas configuráveis)
- Fila de tasks (`v_workflow_queue`)
- Server actions: `startTask`, `completeTask`, `submitInspection`
- Auto-criação da próxima task via `advanceToStepId`

### Mobile App — Técnico (Fases A–E)
- **Fase A** — Auth mobile, seleção de role e operação, session state
- **Fase B** — PDR Tech: fila de reparos, timer, iniciar/concluir
- **Fase C** — Inspector: formulário de 13 painéis, rounds de repasse
- **Fase D** — Assembler: desmontagem/montagem, auto-criação de repair task
- **Fase E** — Supervisor: dashboard KPIs, gargalos, fila filtrada (read-only)

### Mobile Estimativa (módulo separado)
- **VehicleMap** — mapa SVG interativo do veículo (12 painéis), seleção de dano e preço por painel, persistência via `document_items` com `source_type = 'mobile_estimate'`, stepper dinâmico por `approval_status`
- **VehicleMapRevisao** — tela de revisão final do orçamento: agrupamento por severidade, stats cards, total em ¥, botão "Finalizar orçamento" que avança `approval_status → 'review'` via server action `finalizarEstimativaMobile`

---

## 4. Funcionalidades em desenvolvimento

Nenhuma fase em andamento no momento. O projeto está estável aguardando definição da próxima fase.

---

## 5. Arquivos criados ou modificados (histórico recente)

### Commit `9fef85b` — Tela de Revisão (2026-11-27)
| Arquivo | Operação | Descrição |
|---|---|---|
| `app/mobile/estimativa/[id]/revisao/page.tsx` | CRIADO | Server Component — busca documento + items, renderiza VehicleMapRevisao |
| `components/mobile/VehicleMapRevisao.tsx` | CRIADO | Client Component — tela de revisão completa (~280 linhas) |
| `app/api/estimativas/actions.ts` | MODIFICADO | Nova server action `finalizarEstimativaMobile` adicionada |
| `components/mobile/VehicleMap.tsx` | MODIFICADO | Stepper dinâmico (era hardcoded no step 0) |

### Commits anteriores relevantes
| Commit | Arquivo | Descrição |
|---|---|---|
| `35455c3` | `components/mobile/VehicleMap.tsx` | Implementação inicial do mapa SVG |
| `075fd76` | `components/mobile/VehicleMap.tsx` | Fix de positions + join cases.vehicles |
| `c6f2527` | `docs/` | Documentação completa das Fases A–E |
| `1a361c9` | `components/mobile/MobileHomeSupervisor.tsx` | Fase E — Supervisor Dashboard |

---

## 6. Alterações no banco de dados

### Tabelas relevantes para o módulo de estimativa mobile
| Tabela | Campo relevante | Uso |
|---|---|---|
| `documents` | `approval_status` | Estado do orçamento: `pending/draft → review → approved → issued → sent` |
| `document_items` | `source_type = 'mobile_estimate'` | Filtra itens do VehicleMap vs. editor admin |
| `document_items` | `part_id`, `part_label`, `damage_level`, `unit_price` | Dados de cada painel avaliado |

### Nenhuma migration nova no commit `9fef85b`
Todos os campos utilizados já existiam. A server action `finalizarEstimativaMobile` apenas executa:
```sql
UPDATE documents SET approval_status = 'review' WHERE id = $1
```

### Bugs conhecidos no banco
- **`documents.sent_at` inexistente**: `enviarEmailAction` tenta atualizar `sent_at`, mas a coluna não existe. O PostgREST ignora silenciosamente. Corrigir via migration de limpeza (adicionar coluna ou remover do update).

---

## 7. Decisões técnicas e justificativas

### `source_type = 'mobile_estimate'` em `document_items`
O módulo de estimativa mobile grava items com `source_type = 'mobile_estimate'`. Isso isola os painéis do VehicleMap dos itens criados pelo editor admin, que usa `source_type = 'admin'` ou null. Sem esse filtro, a tela de revisão mostraria linhas de ambas as origens misturadas.

### Stepper por `approval_status` (não hardcoded)
O VehicleMap exibia sempre o step 0 ativo. Corrigido com mapa `STEP_MAP`:
```ts
const STEP_MAP = { pending: 0, draft: 0, review: 1, approved: 2, issued: 3, sent: 4 }
```
Isso reflete o estado real do documento ao navegar de volta após enviar para revisão.

### CSS embarcado no componente (não Tailwind)
Os componentes mobile de estimativa (`VehicleMap.tsx`, `VehicleMapRevisao.tsx`) usam `<style>` inline com classes prefixadas (`vm-*`, `vr-*`) em vez de Tailwind. Decisão tomada para manter máxima fidelidade ao design dark mobile sem risco de conflito com utilitários globais e sem compilação de Tailwind purge.

### `params: Promise<{ id: string }>` — Next.js 15
Todos os `page.tsx` com parâmetros dinâmicos usam `const { id } = await params`. Nunca acessar `params.id` diretamente — Next.js 15 retorna uma Promise.

### `revalidatePath` duplo na server action
`finalizarEstimativaMobile` invalida tanto a rota `/mobile/estimativa/[id]` (VehicleMap) quanto `/mobile/estimativa/[id]/revisao` (VehicleMapRevisao). Isso garante que o stepper atualize corretamente ao navegar de volta ao mapa após enviar para revisão.

### Sem ORM
Todas as queries usam Supabase PostgREST diretamente. Sem Prisma, Drizzle ou equivalente. Ver padrões em `PROJECT_MEMORY.md`.

---

## 8. Testes realizados e resultados

### Tela de revisão — 2026-11-27 (produção)
- **URL testada:** `https://dleon-erp.vercel.app/mobile/estimativa/54964775-4756-4413-879f-21911dda3e38/revisao`
- **Documento:** Aichi test 0101 · Toyota Teste01 / Revisão do orçamento
- **Resultado:** ✅ Renderizou corretamente

**Dados validados no screenshot:**
- Header com veículo e subtítulo "Revisão do orçamento"
- Stepper mostrando "Rascunho" ativo (step 0)
- 3 cards: 1 Sem dano | 5 Dano leve | 4 Médio/grave
- Total: ¥196,000 em laranja
- Lista de painéis ordenada por severidade (Médio/grave → Dano leve → Sem dano)
- Seção "NÃO AVALIADOS (2)" com badge "Pendente"
- Botões "Finalizar orçamento →" e "← Voltar ao mapa" fixos na base

**Testes manuais não realizados ainda:**
- Fluxo completo: clicar "Finalizar orçamento" → confirmar transição para `review` → confirmar redirect para `/mobile`
- Comportamento quando `approval_status = 'review'` (botão desabilitado "✓ Enviado para revisão")
- Comportamento com 0 painéis avaliados
- Comportamento com `approval_status = 'approved'` ou superior

---

## 9. Bugs conhecidos

| ID | Componente | Descrição | Prioridade |
|---|---|---|---|
| BUG-01 | `CommissionShell.tsx` | TS2367: comparação com `'awaiting_liberation'` que não existe no tipo de status atual | Média |
| BUG-02 | `app/api/estimativas/actions.ts` | `enviarEmailAction` tenta atualizar `sent_at` na tabela `documents`, mas a coluna não existe. Falha silenciosa no PostgREST. | Alta |
| BUG-03 | `types/database.types.ts` | Arquivo com apenas 27 bytes — possivelmente vazio. Verificar se precisa ser regenerado via `supabase gen types typescript` | Baixa |

---

## 10. Riscos identificados

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| Supabase free tier pausa após 7 dias de inatividade | Alta | Alta (site retorna 504) | Monitorar atividade ou migrar para plano pago |
| Componentes grandes (>500 linhas) com lógica misturada | Média | Média (manutenção difícil) | Refatorar `EstimativaShell`, `workflow/actions.ts` etc. em fases futuras |
| Tipos TypeScript desatualizados (`database.types.ts`) | Média | Baixa (erros em tempo de compilação, não em produção) | Regenerar via `supabase gen types typescript` |
| Sem testes automatizados | Alta | Alta (regressões silenciosas) | Implementar testes E2E com Playwright (backlog) |
| Dependência de um único deploy (Vercel free tier) | Baixa | Alta | Considerar plano Pro ou backup de deploy |

---

## 11. Possíveis problemas de segurança

| Problema | Descrição | Recomendação |
|---|---|---|
| GitHub PAT exposto em sessão anterior | Um Personal Access Token foi acidentalmente exibido em chat durante operação de git push em 2026-11-27. O usuário foi alertado para revogar imediatamente. | **Verificar se o token foi revogado em github.com/settings/tokens. Se não, revogar agora.** |
| RLS habilitado mas não auditado | As políticas RLS do Supabase foram criadas no início do projeto e não foram revisadas formalmente desde então | Auditar todas as políticas RLS antes da Fase F |
| `any` casting em Server Components | `doc.cases as any` e `c.vehicles as any` em `revisao/page.tsx` e `estimativa/page.tsx` suprimem verificação de tipo | Substituir por tipos explícitos gerados via `supabase gen types` |
| Server Actions sem rate limiting | As server actions não têm proteção contra chamadas excessivas | Implementar rate limiting antes de expor o app publicamente |

---

## 12. Possíveis problemas de desempenho

| Problema | Descrição | Recomendação |
|---|---|---|
| `v_workflow_queue` sem índice otimizado | A view faz múltiplos joins — pode ser lenta com muitas tasks | Analisar `EXPLAIN ANALYZE` em produção com dados reais |
| `VehicleMap.tsx` renderiza SVG completo no cliente | O SVG de 12 painéis é renderizado inteiro a cada interação | Memoizar zonas não alteradas com `React.memo` |
| Sem cache de rotas mobile | Cada navegação rebusca dados do Supabase | Avaliar uso de `revalidate` ou cache estratégico |
| Componentes >500 linhas carregam tudo no bundle | `EstimativaShell.tsx` (~44KB source) é um único chunk | Dividir em subcomponentes com lazy loading |

---

## 13. Próximas etapas recomendadas

### Curto prazo (próxima sessão)
1. **Validar BUG-02** — confirmar se `sent_at` está causando falha silenciosa e aplicar migration de correção
2. **Testar fluxo completo do "Finalizar orçamento"** — clicar o botão em produção e confirmar transição de estado
3. **Verificar revogação do GitHub PAT** exposto (item de segurança crítico)

### Médio prazo
4. **Fase F — Gestão de Operações Admin**: KPIs de operação, throughput por step, relatório por técnico, exportação CSV
5. **Fase G — Módulo de Fotos**: upload por painel no VehicleMap e na inspeção, galeria por veículo
6. **Refatorar componentes grandes**: `EstimativaShell.tsx`, `workflow/actions.ts` (ver TODO.md)

### Longo prazo
7. **Fase H** — Notificações push
8. **Fase I** — Assinatura digital
9. **Fase J** — Relatórios e BI
10. **Fase K** — Multi-empresa

---

## 14. Pontos que precisam de revisão ou aprovação do ChatGPT

> Esta seção lista decisões arquiteturais ou de UX que aguardam revisão antes de serem implementadas.

| Item | Descrição | Status |
|---|---|---|
| Arquitetura do Módulo de Fotos (Fase G) | Upload direto para Supabase Storage ou via server action com presigned URL? Galeria como rota separada ou modal? | Aguarda proposta técnica |
| Estratégia de cache do app mobile | Usar `next/cache` com `revalidate`, React Query, ou SWR no cliente? Trade-offs de cada abordagem | Aguarda análise |
| Rate limiting nas server actions | Implementar no middleware Next.js, em cada action individualmente, ou via edge config do Vercel? | Aguarda decisão |
| Estratégia de testes | Playwright E2E, Vitest para server actions, ou ambos? Prioridade de cobertura | Aguarda plano |
| Upgrade do Supabase | Plano free está pausando após inatividade. Vale pagar o plano Pro para garantir uptime? | Aguarda decisão da Kamila |

---

## 15. Pendências que dependem da aprovação da Kamila

| Item | Descrição | Urgência |
|---|---|---|
| Revogar GitHub PAT exposto | Um token foi acidentalmente exposto em chat em 2026-11-27. Verificar em github.com/settings/tokens se já foi revogado e gerar um novo. | **CRÍTICO** |
| Escolha da próxima fase | Fase F (Gestão de Operações), Fase G (Fotos), ou outro item | Alta |
| Upgrade do Supabase | Manter free tier (risco de pause) ou migrar para Pro (~$25/mês) | Média |
| Testar "Finalizar orçamento" manualmente | Clicar o botão em produção e confirmar o fluxo completo até o redirect | Alta |

---

## Protocolo de atualização deste arquivo

Ao final de cada fase ou funcionalidade importante:

1. Atualizar **seção 1** (estado atual) com a nova situação
2. Atualizar **seção 2** (último commit) com hash e mensagem
3. Mover itens de "em desenvolvimento" (seção 4) para "concluídas" (seção 3)
4. Adicionar entradas em **seção 5** (arquivos modificados)
5. Documentar alterações de banco em **seção 6**
6. Registrar decisões novas em **seção 7**
7. Descrever testes realizados em **seção 8**
8. Atualizar bugs em **seção 9** (resolver os corrigidos)
9. Revisar riscos e segurança (seções 10 e 11)
10. Atualizar **seções 13–15** com novos próximos passos e pendências
11. Atualizar também: `PROJECT_MEMORY.md`, `ROADMAP.md`, `CHANGELOG.md`, `TODO.md`

---

## Referência rápida de arquivos-chave

```
app/
  mobile/
    estimativa/[id]/
      page.tsx                    ← Server Component — VehicleMap
      revisao/
        page.tsx                  ← Server Component — VehicleMapRevisao
  api/
    estimativas/
      actions.ts                  ← Server actions do módulo mobile (incluindo finalizarEstimativaMobile)

components/
  mobile/
    VehicleMap.tsx                ← Mapa SVG interativo (12 painéis)
    VehicleMapRevisao.tsx         ← Tela de revisão do orçamento

lib/
  supabase/
    server.ts                     ← createSupabaseServerClient()
    client.ts                     ← createBrowserClient()

docs/
  HANDOVER.md                     ← Este arquivo
  PROJECT_MEMORY.md               ← Memória permanente do projeto
  ROADMAP.md                      ← Fases concluídas e futuras
  CHANGELOG.md                    ← Histórico de entregas
  TODO.md                         ← Débitos técnicos e bugs
  ARCHITECTURE.md                 ← Arquitetura detalhada
  BUSINESS_RULES.md               ← Regras de negócio
  DATABASE.md                     ← Schema e relações
  UI_GUIDELINES.md                ← Padrões de UI/UX
  API_CONTRACT.md                 ← Contratos de API
  DESIGN_DECISIONS.md             ← ADRs
```
