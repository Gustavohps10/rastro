# Spec — Quality Gate & Blueprint JSON (`@rastrokit/domain/src/quality-gate`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar qualquer regra, schema ou preset do Quality Gate.**

---

## 1. Propósito

Este módulo implementa o motor determinístico e 100% local do **Quality Gate Pré-Envio ("Linter de Faturamento")** e do contrato **`rastro-blueprint.json`**.

Ele roda integralmente na máquina do usuário (em `< 5ms`, sem rede e sem LLM), oferecendo:
- Validação estrutural de Blueprints JSON retornando `Either<AppError, BillingBlueprint>`.
- Resolução em cascata de políticas (`Workspace → Conexão → Overrides por Projeto/Atividade/Duração`).
- Avaliação determinística de apontamentos com severidade configurável (`off` | `warn` | `error`).
- Geração segura de **Quick-Fixes** (arredondamento, sanitização de dados sensíveis, divisão de bloco, prefixo de referência e sugestão contextual).
- Fingerprint determinístico (`computeEntryQualityFingerprint`) para invalidar automaticamente justificativas de override sempre que o apontamento for alterado.

---

## 2. O que FAZER

1. **Manter o avaliador 100% puro, síncrono e determinístico:**
   - Mesma entrada + mesmo Blueprint + mesma data de referência devem produzir exatamente os mesmos `findings`, `quickFixes` e `contentFingerprint`.
2. **Manter o motor agnóstico a idioma e provedor (Regra #24 do `AGENTS.md`):**
   - Termos vagos, status encerrados, termos sensíveis personalizados e atividades isentas devem vir **exclusivamente dos dados do `BillingBlueprint`**.
   - Presets prontos em `presets.ts` são dados declarativos opt-in que o usuário pode editar ou substituir integralmente via JSON.
3. **Evitar falsos positivos por design:**
   - `forbidden-vague-terms` diferencia match exato (`"ajustes"`) de frases contextualizadas (`"Ajustes na validação de alíquota interestadual"`).
   - `rounding-increment` aceita tolerância configurável em segundos (`toleranceSeconds`) para absorver imprecisões de conversão decimal de trackers (Redmine/Jira).
   - `overrides` permitem isentar rituais curtos (ex.: Daily <= 30 min) sem enfraquecer o contrato do resto do dia.
4. **Garantir segurança sem ReDoS:**
   - `projectPatterns` usam glob simples sem regex; padrões regex configuráveis pelo usuário (`customRegex` em `require-task-reference` e literais `/.../flags` em `exactTerms`, `customBlockedTerms` e `separators`) DEVEM passar pela análise estática `isSafeUserRegexPattern` em `regex-pattern.ts` (máximo de 200 caracteres, sem quantificadores aninhados nem backreferences) antes de compilar `new RegExp`. Expressões inseguras ou sintaticamente inválidas falham no `validateBillingBlueprint` / `parseBillingBlueprintJson` via `Either`.
5. **Seguir estritamente a Constituição Técnica (`metric/AGENTS.md`):**
   - Zero `any`, zero `unknown`, zero `as`/`satisfies`, zero `else`/`else if`, erros via `Either<AppError, T>`.

---

## 3. O que NÃO FAZER

1. **NUNCA hardcodar dicionários de idiomas ou nomes de status de empresas** dentro de `evaluator.ts` ou `quick-fixes.ts`.
2. **NUNCA bloquear salvamento local, edição de rascunhos, exclusão (`isDeleted: true`) ou timer ativo (`running`/`paused`)** — o Quality Gate avalia somente apontamentos finalizados elegíveis para envio remoto.
3. **NUNCA depender de RxDB, Electron, IPC, React ou rede** dentro de `@rastrokit/domain/src/quality-gate/`.
4. **NUNCA permitir que um override continue válido após alteração material do apontamento** — qualquer mudança em tarefa, atividade, data, duração ou comentário altera o `contentFingerprint` e exige nova validação.
