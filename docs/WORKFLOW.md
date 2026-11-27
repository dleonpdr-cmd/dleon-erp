# Workflow de Desenvolvimento — D'LEON ERP

> Processo obrigatório para qualquer nova funcionalidade ou alteração significativa.  
> Este fluxo garante continuidade do contexto, sem duplicações e sem quebrar decisões existentes.

---

## Por que este workflow existe

Este projeto é desenvolvido em sessões de IA onde o contexto pode ser perdido entre conversas. O workflow garante que qualquer agente (humano ou IA) que retome o projeto:

1. Entenda o estado atual antes de agir
2. Não reimplemente o que já existe
3. Respeite as decisões arquitetônicas já tomadas
4. Deixe a documentação atualizada para a próxima sessão

---

## Fase 1 — Leitura obrigatória

Antes de qualquer implementação, leia:

```
✅ CLAUDE.md                    — visão geral, regras, convenções
✅ docs/PROJECT_MEMORY.md       — estado atual do projeto
✅ docs/ROADMAP.md              — o que está feito, o que vem a seguir
✅ docs/BUSINESS_RULES.md       — regras de negócio (não violar)
✅ docs/ARCHITECTURE.md         — padrões de código
✅ docs/UI_GUIDELINES.md        — padrões visuais (se for UI)
✅ docs/CHANGELOG.md            — últimas mudanças
```

Para implementações que envolvam banco de dados:
```
✅ docs/DATABASE.md             — schema, tabelas, views
```

Para decisões arquitetônicas novas:
```
✅ docs/DESIGN_DECISIONS.md     — por que as decisões existentes foram tomadas
```

---

## Fase 2 — Análise do projeto

Antes de escrever qualquer código:

```
1. Mapear arquivos relacionados à funcionalidade
2. Identificar server actions existentes que podem ser reutilizadas
3. Identificar componentes existentes que podem ser reutilizados
4. Verificar se a view v_workflow_queue já cobre os dados necessários
5. Verificar docs/TODO.md para débitos relacionados
6. Identificar possíveis impactos em outras partes do sistema
```

Perguntas a responder antes de implementar:
- Já existe algo parecido? Onde?
- Essa funcionalidade quebra alguma regra de negócio existente?
- Ela exige migration de banco? (se sim: discutir antes)
- Ela afeta o fluxo mobile? Admin? Ambos?

---

## Fase 3 — Proposta de arquitetura

Antes de implementar, descrever:

```
- Quais arquivos serão criados
- Quais arquivos serão modificados
- Quais server actions serão adicionadas
- Se há necessidade de migration
- Se há impacto na v_workflow_queue
- Estimativa de complexidade
```

---

## Fase 4 — Implementação

Seguir rigorosamente os padrões em `docs/ARCHITECTURE.md`:

```
- Server actions em app/api/<domínio>/actions.ts
- Páginas como Server Components (buscam dados)
- Componentes interativos como Client Components (recebem props)
- useTransition para chamar server actions
- router.refresh() após mutações
- Sem lógica de banco em componentes
- Sem createBrowserClient() no servidor
- Sem params.id direto (Next.js 15: await params)
```

---

## Fase 5 — Atualização de documentação

Após implementar qualquer funcionalidade significativa:

```
✅ docs/PROJECT_MEMORY.md   → atualizar módulos concluídos, decisões novas
✅ docs/CHANGELOG.md        → registrar o que foi feito (com data)
✅ docs/ROADMAP.md          → mover fase de "em desenvolvimento" para "concluído"
✅ docs/TODO.md             → registrar novos débitos encontrados (se houver)
✅ docs/DESIGN_DECISIONS.md → registrar novas decisões arquitetônicas (DD-NNN)
```

Quando atualizar cada arquivo:

| Arquivo | Quando atualizar |
|---|---|
| `PROJECT_MEMORY.md` | Ao concluir qualquer módulo ou funcionalidade grande |
| `CHANGELOG.md` | Após qualquer commit significativo |
| `ROADMAP.md` | Ao concluir ou iniciar uma Fase |
| `TODO.md` | Ao identificar débitos técnicos novos |
| `DESIGN_DECISIONS.md` | Ao tomar uma decisão arquitetônica nova |

---

## Fase 6 — Checklist pré-commit

```
□ TypeScript sem erros:    tsc --noEmit
□ Build sem erros:         next build (ou verificação manual de imports)
□ Lint:                    eslint . (se disponível)
□ Sem imports não usados
□ Sem console.log esquecidos
□ Sem código comentado desnecessário
□ Sem arquivos .bak ou debug
□ Sem lógica de banco fora de server actions
□ Sem código duplicado (verificar manualmente)
□ Sem createBrowserClient() no servidor
□ Params via await params (não params.id direto)
□ RLS verificado em novas tabelas
□ Documentação atualizada (Fase 5)
```

---

## Fase 7 — Auditoria pós-funcionalidade

Após cada funcionalidade grande, executar o protocolo em `docs/AUDIT_PROTOCOL.md`.

Registrar qualquer problema encontrado em `docs/TODO.md`.  
Não refatorar automaticamente — apenas documentar.

---

## Processo para alterações de banco (migrations)

```
1. Discutir a necessidade antes de criar
2. Verificar se a mudança pode ser feita sem migration
3. Testar a migration localmente
4. Nomear: NNN_descricao_curta.sql (próximo número sequencial)
5. Salvar em supabase/migrations/
6. Documentar em docs/DATABASE.md
7. Aplicar em produção via Supabase dashboard
8. Nunca colocar migration na raiz do projeto
```

---

## Processo para novas decisões arquitetônicas

```
1. Verificar se a decisão já foi tomada em docs/DESIGN_DECISIONS.md
2. Descrever o problema
3. Listar alternativas consideradas
4. Explicar o motivo da escolha
5. Registrar como DD-NNN (próximo número)
```

---

## Resumo visual

```
RECEBER TAREFA
     ↓
[1] Ler documentação
     ↓
[2] Analisar projeto (o que já existe?)
     ↓
[3] Propor arquitetura
     ↓
[4] Implementar (seguindo padrões)
     ↓
[5] Atualizar documentação
     ↓
[6] Checklist pré-commit
     ↓
[7] Auditoria (registrar, não refatorar)
     ↓
COMMIT
```
