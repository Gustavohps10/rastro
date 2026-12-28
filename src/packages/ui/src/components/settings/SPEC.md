# Spec — Quality Gate Blueprint Settings & Editor (`components/settings`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar `quality-gate-settings.tsx` ou a integração da aba Quality Gate em `pages/workspace-settings.tsx`.**

---

## 1. Propósito

Este módulo fornece a interface de configuração e edição do **Quality Gate Pré-Envio (`rastro-blueprint.json`)** dentro das configurações do Workspace (`?tab=quality-gate`).

Ele permite ao usuário:
- Escolher o escopo da política (**Padrão do Workspace** ou **override por conexão de DataSource**).
- Ativar/desativar o Quality Gate, aplicar presets prontos em 1 clique e configurar regras de enforcement (bloqueio de envio, justificativa de override e injeção no fechamento de dia com IA).
- Editar visualmente todas as 10 regras principais (v1), as 5 regras avançadas (v1.1 em seção colapsável) e isenções por atividade/projeto/duração (`overrides`).
- Importar, exportar, copiar e validar JSON bruto em tempo real via `parseBillingBlueprintJson`.
- Simular apontamentos em tempo real com `evaluateEntryQualityGate`, exibindo achados e badges de Quick-Fix antes de salvar.

---

## 2. O que FAZER (Invariantes)

1. **Respeitar o escopo em cascata (`Workspace → Conexão`):**
   - Exibir seleção explícita entre `'workspace'` (`Padrão do Workspace`) e conexões de DataSource vinculadas ao workspace.
   - Quando uma conexão herda a política do workspace, exibir o badge **`Herdando do Workspace`** e a ação **`Criar override para esta conexão`** (clonando o Blueprint efetivo em rascunho editável).
   - Quando uma conexão possui override salvo, exibir a ação **`Remover override (voltar a herdar)`** invocando `removeConnectionPolicy(connectionId)`.
2. **Manter persistência exclusivamente via `useQualityGate()` e rascunho explícito:**
   - Leitura e invalidação de políticas acontecem exclusivamente via `useQualityGate()` (TanStack Query), exibindo `<Skeleton />` estruturado enquanto `isLoading` for `true`.
   - Alterações de UI permanecem em rascunho local até o clique em **`Salvar Blueprint`** (`savePolicy`) ou descarte em **`Descartar alterações`**.
   - Ao salvar com sucesso, informar o usuário via toast (`sonner`), reportando `releasedCount` sempre que entradas anteriormente retidas pelo Push Gate forem re-enfileiradas automaticamente.
3. **Zero `useEffect` para dados ou estado derivado (`vercel-react-best-practices`):**
   - Validação de JSON (`parseBillingBlueprintJson`), validação estrutural do Blueprint e avaliação do simulador ao vivo (`evaluateEntryQualityGate`) DEVEM ser derivados diretamente durante o render com `useMemo`.
   - A sincronização de inputs controlados após troca de escopo, preset, descarte ou aplicação de JSON deve ocorrer por eventos e chaves explícitas (`key`), sem `useEffect`.
4. **Fidelidade total ao contrato de domínio (`@rastrokit/application`):**
   - Expor exatamente as 10 regras principais e 5 regras avançadas tipadas pelo `BillingBlueprint`, sem dicionários hardcoded de idioma ou heurísticas acopladas a provedores.
   - Exibir erros de validação retornados em `AppError.details` e `messageKey` de forma transparente, sem funções ad-hoc de tradução ou adivinhação de strings.
5. **Seguir estritamente o Design System `shadcn/tweakcn` (`packages/ui/src/styles/SPEC.md`):**
   - Utilizar exclusivamente tokens semânticos Tailwind (`bg-background`, `bg-card`, `bg-muted`, `border-border`, `text-foreground`, `text-muted-foreground`, `text-destructive`, `text-amber-600 dark:text-amber-400`) e primitivos de `@/components/ui/`.
   - Utilizar `flex`/`gap-*` para espaçamento vertical e horizontal (evitando `space-y-*`/`space-x-*`) e bordas até `rounded-lg`.
6. **Seguir integralmente a Constituição Técnica (`metric/AGENTS.md`):**
   - Zero `any`, zero `unknown`, zero `as`/`satisfies`, zero `else`/`else if`, zero prefixos `_`, zero `??`/`||` cegos e zero indexação `[0]` cega em código de produção.

---

## 3. O que NÃO FAZER (Anti-goals)

1. **NUNCA adicionar CSS customizado ou cores hardcoded (`#hex`, `rgb(...)`, `bg-slate-*`, `bg-zinc-*`):**
   - A tela precisa funcionar de forma idêntica em todos os temas `tweakcn` (light e dark).
2. **NUNCA salvar automaticamente a cada tecla digitada:**
   - Salvar parciais durante a edição dispararia reavaliações e re-pushes prematuros no RxDB/Push Gate.
3. **NUNCA usar `useEffect` + `useState` para carregar políticas, sincronizar o JSON ou recalcular o simulador:**
   - Todo estado derivado pertence ao render (`useMemo`); toda ação de usuário pertence ao respectivo event handler.
4. **NUNCA impedir a edição das regras quando o Blueprint estiver com `enabled: false`:**
   - O usuário deve poder preparar e testar o Blueprint no editor antes de ativar o switch global.
5. **NUNCA ocultar erros reais de validação ou retornar defaults silenciosos para JSON malformado:**
   - Sempre listar os caminhos e mensagens exatos retornados pelo validador do domínio.
