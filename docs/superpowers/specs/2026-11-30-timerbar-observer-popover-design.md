# Especificação de Design: Popover Unificado de Observadores na Timerbar

Data: 2026-11-30  
Status: Proposta para aprovação e planejamento  
Componentes afetados: `@rastrokit/sdk`, `@rastrokit/application`, `@rastrokit/desktop`, `@rastrokit/ui` (`ultimate-entry-bar.tsx`), `window-watcher-addon`, `discord-addon`

---

## 1. Intenção e Por Quê

Hoje, observadores em segundo plano (`capabilities: ['watcher']`) como **Discord Presence** e **Window Watcher** comunicam atividade principalmente via notificações simples ou dentro do modal de configurações de addons. Isso cria dois problemas:
1. O usuário não tem um lugar único e rápido para confirmar **o que está sendo observado neste momento** (ex.: call ativa no Discord ou janela em foco).
2. O usuário não deve precisar abrir o modal de **Configurações** ao longo do dia apenas para pausar captura, ignorar um aplicativo ou converter uma atividade recente em apontamento.

A solução é adicionar **um único ícone de olho (`Eye`) unificado na Timerbar**, que abre um **popover ancorado acima da barra** agregando todos os observadores ativos, divididos em seções por addon de forma **100% agnóstica**.

---

## 2. Objetivos e Não-Objetivos

### Objetivos
- **Um único ponto de entrada na Timerbar:** botão discreto com ícone de olho e contador/indicador de observadores ativos (`👁️ N`), sem poluir a barra com um ícone por addon.
- **Agrupamento automático por addon:** cada addon `watcher` registrado aparece em sua própria seção (`div`) com **ícone + nome vindos do manifesto do addon** e badge de status.
- **Itens 100% agnósticos com ícone próprio:** cada addon fornece seus itens (ao vivo e/ou recentes da sessão) com `iconUrl?: string` (URL HTTPS ou `data:image/png;base64,...`), título, subtítulo, duração e ações rápidas.
- **Ações rápidas sem sair da Timerbar:** executar ações declaradas pelo próprio addon (ex.: *Ignorar este App*, *Pausar*, *Trocar tarefa*, *+ Apontar*) reaproveitando o contrato de `operationalActionHandlers`.

### Não-Objetivos
- Não acoplar a UI da Timerbar a conceitos específicos de Discord, Redmine, Jira ou Windows.
- Não transformar a Timerbar em uma tela completa de configurações ou relatórios (regras complexas continuam no modal de Configurações; revisão em lote continua em Apontamentos).

---

## 3. Contrato Agnóstico no SDK / Application

Reaproveitar e estender minimamente os contratos já existentes em `contributions`:

### 3.1 Registro de Observador ao Vivo (`contributions.observers` ou extensão de `menus.timerbar`)
Cada addon `watcher` pode registrar um provedor leve de estado para o Popover do Olho:

- **Metadados da Seção (resolvidos pelo Core a partir do manifesto):**
  - `addonId`, `addonName`, `addonIconUrl`
- **Snapshot retornado pelo Addon (`ObserverPopoverSection`):**
  - `status`: `'active' | 'paused' | 'idle' | 'error'`
  - `statusLabel`: string curta (ex.: `"Em call"`, `"Observando"`, `"Pausado"`)
  - `items`: `readonly AddonOperationalItem[]` (reaproveita o contrato já existente com `itemId`, `title`, `subtitle`, `iconUrl`, `status`, `timestamp`, `durationSeconds`, `data`, `availableActions`)
  - `recentItems?`: `readonly AddonOperationalItem[]` (opcional, blocos recentes da sessão para ação rápida `+ Apontar`)

### 3.2 Execução de Ações
- As ações em `availableActions` usam exatamente o mesmo fluxo de `AddonExecuteOperationalActionRequest` (`operationalActionHandlers`) já existente no host e no `AddonLoader`.
- Se uma ação exigir campos extras (ex.: `task-reference` para *Trocar tarefa* / *+ Apontar*), o Core abre o mesmo modal dinâmico de campos já existente em `addon-operational-records-card.tsx` (ou seletor rápido).

---

## 4. Comportamento da UI na Timerbar (`ultimate-entry-bar.tsx`)

1. **Botão do Olho (`Eye`):**
   - Visível na Timerbar sempre que houver ao menos 1 addon `watcher` ativo (ou em estado de pausa).
   - Exibe badge discreto com a quantidade de observadores ativos/em destaque (ex.: cor verde/âmbar quando há call ou captura ativa).
2. **Popover Ancorado:**
   - Abre **acima** da Timerbar (respeitando o comportamento de janela overlay/clickthrough no Electron Win32).
   - Cabeçalho global: `👁️ Observadores` + contador + atalho `Configurar` (abre o modal de addons na aba Observar).
   - Corpo com scroll suave contendo uma seção por addon ativo:
     - **Cabeçalho da seção:** `<img src={addon.iconUrl} />` + `addon.name` + badge `statusLabel`.
     - **Itens ao vivo:** ícone do item (`item.iconUrl`, ex.: ícone do servidor Discord ou ícone Base64 do app em foco), título, subtítulo, cronômetro/duração e botões de ação.
     - **Sublista opcional (`Anteriores nesta sessão`):** itens compactos com duração e botão de ação rápida (ex.: `+ Apontar`).
3. **Atualização reativa:**
   - Polling leve apenas enquanto o popover estiver aberto (ou push via evento IPC `observer:updated` quando o estado mudar).

---

## 5. Exemplos de Uso pelos Addons Oficiais

- **Discord Presence (`discord-addon`):**
  - Cabeçalho: ícone + nome *Discord Presence*, status `Em call`.
  - Item: `iconUrl` do servidor/canal Discord, título `#daily-dev`, subtítulo `Servidor Rastro · Regra: #412 Daily`, duração `18:42`, ações `Trocar tarefa` e `Converter ao sair`.
- **Window Watcher (`window-watcher-addon`):**
  - Cabeçalho: ícone + nome *Window Watcher*, status `Observando`.
  - Item ao vivo: `iconUrl` Base64 do `.exe`, título `Code — SystemIdleMonitor.ts`, subtítulo `Regra: Rastro Core`, duração `12:15`, ações `Ignorar App`, `Fixar Tarefa`, `Pausar`.
  - Itens recentes: últimas 2–3 janelas relevantes da sessão com `+ Apontar`.

---

## 6. Critérios de Aceitação
- Nenhum código de UI no Core referencia `discord` ou `window-watcher` pelo ID.
- Qualquer novo addon com `capabilities: ['watcher']` que registre o provedor aparece automaticamente no Popover do Olho com seu ícone e nome do manifesto.
- O botão do olho e o popover funcionam sem roubar foco indevidamente na Timerbar Win32 (`window_overlay.node`).
- `typecheck`, `lint:fix` e testes unitários/UI passam integralmente.
