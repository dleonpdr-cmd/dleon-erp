# Documentação — D'LEON ERP

> Índice de toda a documentação do projeto.  
> Leia sempre que iniciar uma nova sessão de desenvolvimento.

---

## Documentos por categoria

### Visão geral e processo

| Arquivo | Descrição |
|---|---|
| [`PROJECT_MEMORY.md`](PROJECT_MEMORY.md) | Estado atual do projeto, módulos concluídos, decisões tomadas |
| [`ROADMAP.md`](ROADMAP.md) | O que está feito e as próximas fases planejadas |
| [`CHANGELOG.md`](CHANGELOG.md) | Histórico de mudanças por sprint e fase |
| [`WORKFLOW.md`](WORKFLOW.md) | Processo obrigatório de desenvolvimento (leitura → proposta → implementação → docs → commit) |
| [`AUDIT_PROTOCOL.md`](AUDIT_PROTOCOL.md) | Checklist de auditoria técnica pós-funcionalidade |

### Regras e arquitetura

| Arquivo | Descrição |
|---|---|
| [`BUSINESS_RULES.md`](BUSINESS_RULES.md) | Regras de negócio do workflow PDR e módulo financeiro |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Estrutura de pastas, padrões de código, fluxo de dados |
| [`DESIGN_DECISIONS.md`](DESIGN_DECISIONS.md) | DD-001 a DD-015 — registro das decisões arquitetônicas |

### Referência técnica

| Arquivo | Descrição |
|---|---|
| [`DATABASE.md`](DATABASE.md) | Schema completo — tabelas, views, migrations |
| [`API_CONTRACT.md`](API_CONTRACT.md) | Assinatura das server actions públicas |
| [`UI_GUIDELINES.md`](UI_GUIDELINES.md) | Paleta de cores, tipografia, layout mobile, componentes |

### Pendências

| Arquivo | Descrição |
|---|---|
| [`TODO.md`](TODO.md) | Débitos técnicos conhecidos e pendências identificadas |

---

## Ordem de leitura recomendada

Para uma nova sessão de desenvolvimento:

1. `../CLAUDE.md` — visão geral rápida (raiz do projeto)
2. `PROJECT_MEMORY.md` — estado atual e decisões
3. `BUSINESS_RULES.md` — o que não pode ser alterado
4. `ARCHITECTURE.md` — padrões de código
5. Arquivo específico do módulo que será trabalhado

---

## Regra de atualização

**Sempre atualizar após funcionalidade concluída:**

- `PROJECT_MEMORY.md` — marcar módulo como concluído, registrar decisões
- `CHANGELOG.md` — registrar o que foi implementado (com data)
- `ROADMAP.md` — atualizar fases concluídas/em andamento
- `TODO.md` — registrar novos débitos identificados

Ver `WORKFLOW.md` para o processo completo.
