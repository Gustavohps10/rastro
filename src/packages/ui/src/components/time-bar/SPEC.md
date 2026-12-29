# Spec — Orquestração de Ações de IA, Streaming, Perguntas e Modais (`components/time-bar`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar `agent-actions-context.tsx`, `agent-actions-runner.ts`, `agent-actions-modals.tsx` ou o fluxo de `Reconstruir dia`.**

---

## 1. O que FAZER

1. **Split Button por dia + Modal de execução explícita (`<Dialog>`):**
   - O sistema expõe **3 comandos padrão** (`Fechar dia`, `Reconstruir dia` e `Resumo da Daily`), extensíveis com comandos personalizados do usuário.
   - No cabeçalho de cada dia, exibir um **Split Button**: lado principal `Fechar dia` (com ícone do agente configurado e estilo shadcn natural) e seta `▾` com cabeçalho `Agentes & Comandos` + atalho de configuração (`Settings2`) e lista vertical (scrollável) contendo `Reconstruir dia`, `Resumo da Daily` e comandos personalizados.
   - Clicar em `Fechar dia` ou escolher qualquer item na seta `▾` **abre imediatamente o `<Dialog>` centralizado sem auto-executar**: se ainda não há resultado salvo no dia, mostra o estado pronto com botão explícito **`Executar <ação>`**; se já existe resultado salvo, mostra o resultado na hora com **`Executar novamente`**; se está rodando em segundo plano, clicar no botão do dia reabre o modal direto nos logs ao vivo.
   - Processamento, logs ao vivo, perguntas guiadas, tabela editável e resposta Markdown DEVEM abrir sempre em `<Dialog>` centralizado (nunca transformar em drawer/sidebar lateral sem aprovação explícita do usuário).
2. **Streamar logs em tempo real sem degradar performance:**
   - Consumir progresso/logs pelo `bridge.events` agnóstico com estado isolado dentro do `<Dialog>` (com ring buffer limitado de linhas) para não re-renderizar os cards dos dias da `TimeEntriesPage` durante a execução.
   - Exibir progresso legível por padrão e painel colapsável opcional de **logs ao vivo** para quem quiser acompanhar.
3. **Interação guiada em 2 etapas separadas (Triagem/Perguntas → Resultado Final):**
   - **Etapa 1 (quando `questions.length > 0`):** exibir o modal em modo enxuto (`max-w-3xl`) focado apenas no card de `questions` (opções clicáveis + campo de resposta personalizada limpo sem exibir slugs técnicos de `option.value` + botão `Responder e reanalisar`) e nos logs colapsados automaticamente após concluir. Enriquecer IDs citados (`#12345`, `PROJ-123`) via `useQuery` cirúrgico (`sourceId: { $in }`) no RxDB local com chip contendo `<DataSourceLogo>`, `#ID`, título truncado e tooltip (título completo, status e responsável) — sem `SELECT *` nem chamadas HTTP. **Não** renderizar o bloco de resumo `markdown`, a tabela editável, os switches de aplicação, o aviso técnico `"A IA devolveu 0 sugestões"` nem o botão `Aplicar fechamento no dia`. Caso a IA ainda devolva sugestões parciais junto com perguntas, oferecer apenas um botão secundário discreto para pular as perguntas e revisar a prévia.
   - **Etapa 2 (quando não há mais `questions`):** expandir o modal (`max-w-6xl`) exibindo o resultado final definitivo (tabela editável, totalizador vs ponto, switches e CTA `Aplicar fechamento no dia` / `Aplicar reconstrução no dia`).
   - Manter compatibilidade com todas as CLIs (`codex`, `claude`, `agy`, `opencode`, `custom`) sem depender de sessão interativa PTY presa em stdin.
4. **Tabela editável no modal para `Fechar dia` e `Reconstruir dia`:**
   - Exibir o resultado consolidado em tabela horizontal no padrão da `TimeEntriesPage` **dentro do modal** (`Ticket`, `Origem` — `Já apontado` / `Estender` / `Nova` / `@autosuggest`, `Atividade`, `Comentários`, `Tempo`, `Remover`/`Restaurar`), acompanhada de `Já apontado + Ajustes = Total final` vs meta do ponto, e aplicar ou salvar como sugestão somente após confirmação explícita do usuário.
   - **Não** adicionar botão "Mesclar com a próxima linha" na tabela (consolidação pertence à IA e não deve unir linhas com lacunas de horário).
   - Entradas já confirmadas (`status !== 'suggestion'`) podem ser estendidas via `localRuntime.update` com `excludeEntryId`, nunca duplicadas nem alteradas automaticamente se `status === 'running'`.
   - **Proteção de saldo do dia (`dayBalance`) vs `Reconstruir dia`:** enviar explicitamente no contexto `confirmedTotalSeconds`, `punchGoalSeconds`, `remainingToPunchGoalSeconds`, `alreadyMeetsPunchGoal` (exigindo `punchContext.status === 'ok'` e tolerância ≤ 5 min — nunca suprimir triagem quando o ponto estiver incoerente/incompleto) e `hasSyntheticConnectorTimestamps`. Em `Fechar dia` (`rebuildMode: false`), quando `alreadyMeetsPunchGoal: true`, o agente não deve abrir perguntas de triagem de ponto/ruídos nem propor `create`/`extend` cosméticos para redistribuir horários sintéticos (`12:00`) de conectores — devolve `suggestions: []` informando que o dia já está fechado. Em `Reconstruir dia` (`action.id === 'day-rebuild'`, `ignoreExistingEntries: true`, `rebuildMode: true`), o construtor de contexto preserva todos os blocos do Observar mesmo sobrepostos a entradas confirmadas, envia `existingEntries: []` com `alreadyMeetsPunchGoal: false` e `rebuildFromScratch: true` para reconstruir a jornada do zero (`operation: "create"`), e o modal não mistura `confirmedEntries` como linhas `keep` para evitar contagem dupla no total nem bloqueia o salvamento como sugestões `@ia` para revisão. Ao fechar dia parcial, descontar sempre todas as entradas de `existingEntries` mantidas intactas.
5. **Preservar personalização do usuário + catálogo dinâmico de modelos:**
   - Configurações salvas em `localStorage` pelo usuário NUNCA devem ser sobrescritas por atualizações automáticas do catálogo `models.dev` / `agy models`.
   - Workspaces sem customização explícita, novos comandos (`+ Novo`) e cliques em presets devem refletir dinamicamente o catálogo atualizado via `useQuery` (`useFastModelsCatalogQuery`).
   - Todo prompt e ação padrão deve continuar 100% editável pelo usuário no modal de configuração, com botão funcional de `Restaurar padrão`.
6. **Seguir estritamente `metric/AGENTS.md`, `vercel-react-best-practices` e `styles/SPEC.md`:**
   - Zero `useEffect + useState` para data fetching ou estado derivado (calcular com `useMemo`/render).
   - Zero `any`, `unknown`, `as`, `else`, `??`/`||` cegos em produção.
   - Respeitar integralmente os tokens semânticos do `shadcn/tweakcn` definidos em `packages/ui/src/styles/SPEC.md` (sem CSS customizado que quebre temas light/dark).

---

## 2. O que NÃO FAZER

1. **NUNCA despejar dezenas de rascunhos direto na tabela principal em `Reconstruir dia`:**
   - Gravar 30–50 sugestões picadas automaticamente no RxDB polui a tela de Entrada de Tempo e obriga o usuário a apagar linha por linha.
2. **NUNCA bloquear a lista de dias com múltiplas instâncias de runner:**
   - Toda execução e listeners IPC ficam centralizados em `AgentActionsProvider` (nunca duplicar `useAgentActionsRunner` por card de dia).
3. **NUNCA ignorar a data do card ao re-executar ou descartar resultados:**
   - Toda chave de resultado segue `makeAgentResultKey(actionId, date)` (`actionId::YYYY-MM-DD`).
4. **NUNCA formatar `source === 'ai_suggestion'` como `@ai_suggestion`:**
   - Exibir sempre como `@ia` com ícone Sparkles no `TimeEntrySuggestionBanner`.
5. **NUNCA misturar etapa de perguntas (`questions`) com a tabela/CTA de resultado final no mesmo estado:**
   - Enquanto houver perguntas pendentes, ocultar tabela vazia, switches de aplicação, mensagem técnica de `0 sugestões` e o botão `Aplicar fechamento no dia (0)`.
