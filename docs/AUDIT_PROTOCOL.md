# Protocolo de Auditoria Técnica — D'LEON ERP

> Executar após cada funcionalidade importante concluída.  
> **Apenas registrar problemas — não refatorar automaticamente.**  
> Registrar achados em `docs/TODO.md` ou `docs/DESIGN_DECISIONS.md`.

---

## Quando executar

- Ao concluir uma Fase do roadmap
- Ao concluir um módulo novo
- Ao modificar arquivos com mais de 500 linhas
- Ao criar 3 ou mais novos componentes
- Periodicamente (a cada 5-10 sessões de desenvolvimento)

---

## Checklist de auditoria

### 1. Código duplicado

```
□ Verificar se há lógica de busca de dados repetida entre componentes
□ Verificar se há server actions com lógica idêntica
□ Verificar se há helpers duplicados entre lib/ e outros locais
□ Verificar se tipos TypeScript estão duplicados (ex: types/ vs lib/types/)
□ Verificar se hooks estão reimplementados inline em componentes
```

**Critério:** qualquer bloco de 10+ linhas repetido em 2+ lugares.

---

### 2. Componentes candidatos a divisão

```
□ Listar componentes com mais de 400 linhas
□ Verificar se mistura responsabilidades (UI + lógica + dados)
□ Verificar se pode ser dividido em subcomponentes reutilizáveis
□ Verificar se server actions inline deveriam estar em app/api/
```

**Referência atual (não refatorar agora — apenas monitorar):**
- `EstimativaShell.tsx` ~44KB
- `CommissionShell.tsx` ~26KB
- `OperationShell.tsx` ~24KB
- `OperationQueueShell.tsx` ~24KB
- `WorkflowTemplateShell.tsx` ~20KB
- `MobileHomeSupervisor.tsx` ~20KB

---

### 3. Arquivos órfãos

```
□ Verificar arquivos .bak, .tmp, .old
□ Verificar arquivos de debug (prompt_debug*.md, test_*.ts, etc.)
□ Verificar componentes que não são importados por nenhuma página
□ Verificar server actions que não são chamadas de nenhum lugar
□ Verificar tipos que não são usados
```

---

### 4. Inconsistências de nomenclatura

```
□ Verificar componentes que misturam inglês e português no mesmo módulo
□ Verificar server actions que não seguem camelCase
□ Verificar rotas que não seguem kebab-case
□ Verificar tabelas SQL que não seguem snake_case
□ Verificar se props seguem camelCase
```

---

### 5. Imports e dependências

```
□ Verificar imports não utilizados (TypeScript/ESLint acusará)
□ Verificar imports de caminhos absolutos fora do padrão @/
□ Verificar se createBrowserClient está sendo usado no servidor
□ Verificar se há imports circulares
```

---

### 6. Arquitetura e padrões

```
□ Verificar se há lógica de banco em componentes (deve estar em server actions)
□ Verificar se páginas são Server Components (não Client Components)
□ Verificar se há queries inline que deveriam usar v_workflow_queue
□ Verificar se params.id é usado diretamente (deve ser await params)
□ Verificar se novos componentes mobile seguem o padrão Server→Client
□ Verificar se flash messages usam setTimeout 3000ms padrão
□ Verificar se timers usam useElapsed de @/hooks/useElapsed
```

---

### 7. Banco de dados e migrations

```
□ Verificar se novas tabelas têm RLS habilitado
□ Verificar se migrations seguem numeração sequencial
□ Verificar se migrations estão em supabase/migrations/ (não na raiz)
□ Verificar se DATABASE.md está atualizado com novas tabelas/views
```

---

### 8. Oportunidades de simplificação

```
□ Verificar se há lógica que poderia ser movida para a view v_workflow_queue
□ Verificar se há componentes que poderiam usar um hook já existente
□ Verificar se há server actions que poderiam ser unificadas
□ Verificar se há constantes repetidas que deveriam estar centralizadas
```

---

## Como registrar achados

### Em docs/TODO.md

```markdown
## [Data] — Auditoria pós [Fase/Módulo]

### Código duplicado
- [ ] `componente1.tsx` e `componente2.tsx` têm lógica de X repetida
  - Impacto: baixo
  - Sugestão: extrair para hook useX

### Arquivos grandes
- [ ] `ComponenteX.tsx` com NNN linhas — candidato a divisão
  - Impacto: zero (só organização)
  - Sugestão: dividir em ComponenteXForm + ComponenteXTable

### Arquivos órfãos
- [ ] `arquivo.bak` pode ser removido
```

### Em docs/DESIGN_DECISIONS.md

Registrar quando um achado revela uma decisão arquitetônica que deve ser documentada.

---

## O que NÃO fazer durante a auditoria

- ❌ Não mover arquivos
- ❌ Não renomear arquivos
- ❌ Não refatorar componentes
- ❌ Não criar migrations
- ❌ Não alterar regras de negócio

A auditoria é de **observação e registro**. As correções são decididas separadamente.
