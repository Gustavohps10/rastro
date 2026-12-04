# Especificação de Design: Aba de Monitoramento de Atividades (Timeline em Trilhas Paralelas)

Data: 2026-11-30  
Status: Proposta aprovada em brainstorming  
Componentes afetados: `@rastrokit/sdk`, `@rastrokit/application`, `@rastrokit/desktop`, `@rastrokit/ui`

---

## 1. Intenção e Por Quê

O Popover do Olho na Timerbar resolve a visibilidade rápida **ao vivo** (*"o que está sendo observado agora?"*), mas não tem espaço para o usuário revisar o dia inteiro, comparar o que apontou contra o que realmente trabalhou ou fechar gaps no fim do turno.

A nova aba na Sidebar (**Monitoramento**) oferece uma **timeline horizontal em trilhas paralelas** alinhadas pela mesma régua horária, agrupando e separando visualmente cada origem (Core vs cada addon observador) de forma **100% agnóstica**.

---

## 2. Arquitetura Visual (UI/UX)

1. **Barra Superior:**
   - Seletor de data (`◀ Hoje · DD MMM ▶`).
   - Totais do dia: `⏱ Apontado`, `👁 Observado` e `⚠ Gaps` (intervalos sem apontamento com atividade observada).
   - Controle de zoom da régua (`15m`, `30m`, `1h`).
2. **Régua Horária Unificada:**
   - Implementada com **CSS Grid / Flex + Shadcn Tooltip/Popover** (sem dependências pesadas de Gantt, herdando 100% os temas do Rastro).
3. **Agrupamento por Origem (com respiro visual, sem cards pesados):**
   - **Grupo Core:** trilha `⏱ Apontado` (blocos confirmados/pendentes + destaque de `⚠ Gap`) e trilha `☕ Ociosidade (AFK)`.
   - **Seções por Addon (`watcher`):** cada addon conectado aparece em sua própria seção separada por espaçamento/divisor limpo, exibindo `addonIconUrl` + `addonName` + total de tempo capturado no dia, com sua trilha de blocos (cada bloco usando seu `iconUrl` próprio, ex.: ícone Base64 do app ou logo do servidor Discord).
4. **Painel de Detalhe / Conversão Rápida:**
   - Clicar em um bloco observado ou em um `⚠ Gap` exibe as evidências daquele intervalo (título completo, aplicativo/canal, duração exata) e a ação direta **`+ Transformar em Apontamento`** (ou ações declaradas pelo addon).

---

## 3. Contrato Agnóstico (Core + SDK)

- **Core:**
  - Persiste intervalos de ociosidade emitidos pelo `SystemIdleMonitor` (`system:idle` → `system:active`) para compor a trilha `Ociosidade`.
  - Cruza os `TimeEntry` locais do dia com os blocos observados para destacar `Gaps`.
- **Addons (`watcher`):**
  - Podem registrar um provedor leve `observerTimelineProvider({ scope, date })` retornando blocos do dia (`itemId`, `title`, `subtitle`, `iconUrl`, `startedAt`, `endedAt`, `availableActions`).
  - Nenhuma lógica específica de Discord ou Window Watcher entra na UI do Core.

---

## 4. Critérios de Aceitação
- Cada addon `watcher` aparece separado visualmente na timeline com seu `addonIconUrl` e `addonName` do manifesto.
- Blocos de `Apontado`, `Ociosidade` e de todos os observadores ficam alinhados pela mesma escala horária do dia.
- Clicar em um bloco ou Gap permite converter em apontamento/sugestão sem abrir o modal de configurações de addons.
- `typecheck`, `lint:fix` e testes de UI/aplicação passam integralmente.
