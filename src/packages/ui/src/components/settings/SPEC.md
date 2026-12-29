# Spec — Quality Gate Blueprint Settings & Editor (`components/settings`)

> [!IMPORTANT]
> **Leitura obrigatória antes de alterar `quality-gate-settings.tsx` ou a integração da aba Quality Gate em `pages/workspace-settings.tsx`.**

---

## 1. Propósito

Este módulo fornece a interface de configuração e edição do **Quality Gate Pré-Envio (`rastro-quality-gate-*.json`)** dentro das configurações do Workspace (`?tab=quality-gate`).

Ele permite ao usuário:
- Escolher o escopo da política (**Espaço de Trabalho** ou **regras próprias por DataSource**) na barra lateral com contraste legível nos temas claro e escuro.
- Ativar/desativar o Quality Gate, aplicar modelos prontos ou personalizados no topo (com indicador `Modificado` quando alterado em relação ao modelo base) e configurar bloqueio de envio, justificativa e uso pela IA.
- Editar visualmente todas as 15 regras distribuídas em categorias (`Descrição e privacidade`, `Tempo e blocos`, `Tarefas e prazos`, `Comportamento e IA`) e cadastrar isenções selecionando qualquer regra para flexibilizar.
- Importar, exportar, copiar e validar JSON bruto em tempo real via `parseBillingBlueprintJson`.
- Simular Entradas de tempo em tempo real com `evaluateEntryQualityGate` (incluindo horas já registradas no dia, orçamento da tarefa e duplicidade), gerar exemplos dinâmicos conforme as regras ativas e aplicar correções sugeridas em 1 clique direto no simulador.

---

## 2. O que FAZER (Invariantes)

1. **Respeitar o escopo em cascata (`Espaço de Trabalho → DataSource`):**
   - Exibir seleção explícita entre `'workspace'` (`Espaço de Trabalho`) e conexões de DataSource vinculadas ao workspace.
   - Usar um único controle claro (`Herdar do espaço de trabalho` — switch `quality-gate-inherit-switch`) para alternar entre herança (somente leitura) e personalização própria (ou remover personalização via `removeConnectionPolicy(connectionId)`).
2. **Manter persistência exclusivamente via `useQualityGate()` e rascunho explícito:**
   - Leitura e invalidação de políticas acontecem exclusivamente via `useQualityGate()` (TanStack Query), exibindo `<Skeleton />` estruturado enquanto `isLoading` for `true`.
   - Alterações de UI permanecem em rascunho local até o clique em **`Salvar alterações`** (`savePolicy`) ou descarte em **`Descartar`**.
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
