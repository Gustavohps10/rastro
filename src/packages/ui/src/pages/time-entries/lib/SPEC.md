# Spec — Contexto de IA, Pré-Consolidação, Ponto e Privacidade (`time-entries/lib`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar `day-close.ts`, `day-close-command.ts` ou builders de contexto de IA.**
> Estas regras existem a partir de falhas reais observadas em produção (ex.: dia `22/12/2026` com 669 eventos reduzidos de forma errada para 53 micro-rascunhos ou amputados antes do almoço).

---

## 1. O que FAZER

1. **Pré-consolidar blocos ANTES de enviar para a IA:**
   - Agrupar janelas consecutivas com mesmo contexto/assunto/tarefa antes de numerar `b1..bN`.
   - Absorver micro-interrupções curtas (ex.: Alt-Tab de `< 2–3 min` em Discord, navegador, Rastro ou ociosidade breve) dentro de sessões contínuas do mesmo trabalho.
   - Objetivo: transformar centenas de micro-trocas de janela (~450–700 eventos/dia) em ~15–35 blocos de trabalho coerentes.
2. **Enviar horários explícitos no fuso local do usuário:**
   - Incluir horário local legível (`HH:mm` + offset/timezone) além do ISO para evitar erros de início/fim ou troca de dia.
3. **Respeitar o contrato de consolidação, janelas contínuas e extensão de entradas:**
   - Suportar `blockId`, `blockIds: string[]`, além de `localStart` / `localEnd` (`HH:mm`), `operation` (`create | extend | keep`) e `targetEntryId` na resposta JSON.
   - Tolerar variações de chaves vindas de CLIs sem `--json-schema` (como `opencode`: `rationale`, `taskTitle`, `activityId` numérico, campos informativos extras).
   - Tratar `status === 'suggestion'` (`@autosuggest` / `@ia`) separadamente em `pendingSuggestions` — **nunca** ocultar blocos do Observar em `blockOverlapsEntries` por causa de sugestões ainda não aceitas.
   - Proteger entradas com `status === 'running'` contra extensão/alteração automática no fechamento.
4. **Usar batidas de ponto como âncora guiada por hábito e escolha do usuário (sem horários fixos):**
   - Quando o switch de ponto estiver ativo, enviar as batidas do dia alvo **e** o histórico recente (~10 dias com registro) para a IA aprender o **hábito real do usuário** (independentemente de trabalhar de madrugada, manhã, tarde ou noite).
   - Detectar também **batida duplicada / a mais** (`<= 5 min` entre marcações seguidas ou contagem acima do hábito), além de contagem ímpar ou abaixo do hábito.
   - Deixar a política de perguntar se/como considerar batidas e o fluxo dos 2 caminhos (Observar suficiente vs pouca evidência) nos prompts editáveis, sem regras fixas em TypeScript.
   - Quando a IA devolver perguntas pendentes em `questions`, instruir nos prompts que ela retorne `suggestions: []` com resumo curto em `markdown` (evitando gerar sugestões descartáveis na 1ª rodada) e `summarizeDayCloseResult` deve omitir o aviso de `0 sugestões` nessa etapa.
5. **Parear estilo e autoria com os dados reais do usuário (sem hardcode):**
   - Enviar `currentUsersByConnection` (membro logado por conexão) e expor em cada tarefa `assignedTo`, `author`, `updatedAt`, `isAssignedToCurrentUser` (`boolean | null`) e `recentStatusChanges` (até 3 últimas transições).
   - Incluir `taskTitle` e `activityName` em `recentStyleExamples` e incluir tarefas dos últimos 7 dias na priorização de candidatas (`buildDayCloseContext`) para que tarefas recorrentes (ex.: apoio, daily, gestão) não sejam cortadas.
   - Marcar `isZeroDuration: true` em `pendingSuggestions` (`@autosuggest` de `0s`) para deixar explícito que são apenas palpites não confirmados de vínculo.
   - Incluir chamadas medidas com início/fim/duração real (como chamadas de voz Discord ou reuniões com `durationMeasured: true` ou `category: 'voice_call'` / `'meeting'`) diretamente em `blocks` em vez de rebaixá-las a eventos sem duração; manter eventos pontuais (GitLab/Redmine) em `events`.
   - Enriquecer tarefas candidatas com evidência objetiva do dia (`hasExplicitEventToday`, `observedMinutesInBlocks`), vínculo recorrente com o histórico (`isRecurringInHistory`, `recentEntriesCount`, `blockedByQualityGate`, `possibleSuccessorRefs`), além de `withinPunchWindow` nos blocos e `outsidePunchBlocksCount`/`outsidePunchMinutes` em `observedSummary` quando houver batidas de ponto válidas.
   - Aceitar `taskKey: null` em propostas (`resolveDayCloseDrafts`) para permitir ao usuário deixar um bloco recorrente sem tarefa nova (salvo como sugestão pendente sem tarefa) quando a tarefa habitual estiver encerrada/restrita e nenhuma substituta existir ainda.
6. **Aplicar shift-left do Quality Gate no fechamento por IA (`qualityGatePolicy`):**
   - Quando houver Blueprint ativo com `enforcement.injectIntoAiDayClose: true`, injetar `qualityGatePolicy` (`buildQualityGateAiPolicySummary`) no JSON de contexto e nas diretrizes do prompt do agente; quando desativado, omitir qualquer instrução de Quality Gate para evitar ruído.
   - Instruir no `DEFAULT_DAY_CLOSE_PROMPT` a obediência estrita a `maxEntryMinutes`, `roundingIncrementMinutes`/`roundingPolicy`, tamanho mínimo de comentário, termos vagos proibidos, filtros de privacidade, status bloqueados de tarefa e formato de referência da tarefa para que os apontamentos passem no Quality Gate já na primeira geração.

---

## 2. O que NÃO FAZER (Anti-padrões proibidos)

1. **NUNCA truncar eventos crus com `slice(0, 150)` ou `slice(0, 40)` antes de preservar o dia inteiro:**
   - Cortar cronologicamente antes de comprimir micro-blocos amputa o expediente da tarde inteira quando há atividade de madrugada ou muitas trocas de janela. Use `compressBlocksPreservingDay` preservando manhã, tarde e noite.
2. **NUNCA permitir vazamento de termos sensíveis ou internos nos comentários gerados:**
   - É estritamente proibido gerar comentários contendo:
     - Nomes de bancos de dados, schemas, tabelas SQL ou queries (`TabelaClientes`, `SELECT`, nomes de colunas/views/arquivos como `AppConfig.xml`).
     - Hashes de commit, nomes de branches (`#12345-hotfix`), IDs internos de MR/PR ou nomes de repositórios/projetos internos (`Projeto.backend`).
     - Caminhos de arquivo locais, URLs internas ou canais/conversas irrelevantes de lazer (ex.: YouTube/Discord pessoal).
   - **Permitido:** no máximo o `#ID` da tarefa (ex.: `#12345`) e descrição funcional clara da entrega em português.
3. **NUNCA gerar dezenas de micro-blocos picados de segundos:**
   - Sessões interrompidas por breves segundos/minutos devem sair consolidadas ou omitidas se forem ruído sem evidência de tarefa.
4. **NUNCA despejar JSON bruto na UI se a validação falhar:**
   - Sempre desempacotar `markdown` quando existir envelope JSON e nunca exibir `{ "kind": "time_suggestions", ... }` cru para o usuário final.
5. **NUNCA deixar regras fixas de horário de expediente hardcoded:**
   - Proibido assumir "08h–18h" ou descartar madrugada/noite por regra fixa no código/prompt. Cada usuário e time tem seu turno; a referência deve vir sempre das batidas + hábito histórico do próprio usuário e confirmação via `questions` quando incoerente.
