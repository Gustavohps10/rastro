# 🗺️ Rastro — Roadmap Estratégico & Visão de Futuro

Este documento consolida a evolução de produto, arquitetura e marcos técnicos do ecossistema **Rastro**.

---

## 🎯 Proposta de Valor

O Rastro é o **cockpit de produtividade e time tracking local-first** para desenvolvedores e equipes técnicas:

- **Zero Context-Switching:** Centraliza tarefas de múltiplos gerenciadores (Redmine, Jira, GitHub Issues) e calendário em uma timeline rápida e unificada.
- **100% Offline-First:** Toda a persistência é local (RxDB), permitindo resposta instantânea com zero latência mesmo com APIs externas lentas ou indisponíveis.
- **Extensibilidade Aberta (SDK):** Qualquer desenvolvedor pode plugar novas fontes de dados, watchers de atividade, temas e comandos.

---

## 🧭 Marcos de Evolução

### ✅ Fase 1: Fundação & Motor Local-First (Entregue)

- [x] Arquitetura em Monorepo estruturada com Turborepo e Yarn 4.
- [x] Motor de sincronização offline-first e persistência local reativa com **RxDB**.
- [x] Reconciliação canônica, prevenção de conflitos e recuperação atômica de criação de apontamentos.
- [x] Paginação por snapshot com cursores controlados pelo provedor (`TimeEntriesPaginationSnapshotPage`).
- [x] Identidade local determinística via SHA-256 (`connectionInstanceId::remoteId`) para convergência sem duplicatas entre janelas.
- [x] App Desktop completo (`@rastrokit/desktop`) em Electron + React + Tailwind v4.
- [x] Timer de alta precisão executado no Main Process com suporte a Journal e Boot Recovery.
- [x] Widget flutuante com suporte a click-through e atalhos globais.
- [x] SDK canônico de plugins (`@rastrokit/sdk`) baseado em DTOs puros e tratamento funcional de erros (`Either<AppError, T>`).
- [x] Plugin de referência oficial: `redmine-plugin` (atualmente `v0.14.6`, `@rastrokit/sdk` `^0.22.0`).
- [x] Suíte determinística com 58 testes E2E do Electron e cobertura unitária completa.

---

### ✅ Fase 2: Distribuição, Auto-Update & Estabilidade de Addons (Entregue)

- [x] **Gestão Visual de Incompatibilidade de Addons:**
  - Validação de compatibilidade na UI via `requiredApiVersion` (`datasource-list.tsx`) e instalação/atualização a partir do catálogo oficial (`addons-manifest`) com 1 clique.
- [x] **Homologação Completa do Auto-Update:**
  - Fluxo Setup (`electron-updater` via GitHub Releases com tags `@rastrokit/desktop@x.y.z`) e fluxo Portable (`updater.exe` em C com espera real de processos, progresso por bytes e reinício) validados e considerados OK.
- [x] **Empacotamento e Distribuição (Windows x64):**
  - Builds oficiais Windows (`.exe` NSIS Setup e Portable `.zip`, `window_overlay.node`, Timerbar e `updater.exe`) validados.
  - *(Fora de escopo por enquanto)* Suporte a Linux (`.AppImage` / `.deb`) e macOS (`.dmg`) — sem previsão de liberação; foco exclusivo em Windows x64.

---

### 🧩 Fase 3: Expansão do Ecossistema de Plugins

- [x] **Provedores de Tarefas (DataSources) entregues no catálogo (`addons-manifest`):**
  - Conector oficial para **Jira Cloud** (`rastrokit-jira` `v0.3.9`).
  - Conector oficial para **GitLab** (`rastrokit-gitlab` `v0.1.6`).
- [ ] **Novos Provedores de Tarefas pendentes:**
  - Conector para **GitHub Issues & Pull Requests**.
  - Conector para **Linear**.
- [x] **Pilar de Calendários (Google):**
  - Integração com **Google Calendar / Meet** (`rastrokit-meet` + broker Google OAuth PKCE na `rastro-api`).
- [ ] **Pilar de Calendários (Outlook):**
  - Integração com **Outlook 365**.
- [x] **Pilar de Ponto Formal (Ahgora):**
  - Integração oficial com **Ahgora** (`rastrokit-ahgora` `v0.1.7`).
- [ ] **Pilar de Ponto Formal (Outros provedores):**
  - Integração com **Pontomais** e **Tangerino**.
- [x] **Watchers, Observers, IA & Temas entregues no catálogo:**
  - **Git Watcher** (`rastrokit-git-watcher`), **Window Watcher** (`rastrokit-window-watcher` `v0.3.7`), **Discord Presence** (`rastrokit-discord` `v0.8.8`), **Auto Suggest** (`rastrokit-auto-suggest` `v0.1.3`), **MCP** (`rastrokit-mcp`), **Rastro Link** (`rastrokit-link`), **Antigravity / Codex / Claude** e temas (`rastrokit-dracula`).

---

### 🏢 Fase 4: On-Premise & Enterprise Hub (Visão de Longo Prazo)

- [ ] **Rastro Server (Enterprise Container):**
  - Imagem Docker oficial para execução on-premise em servidores corporativos ou redes VPN.
  - Acesso 100% via navegador web para equipes que não podem instalar software local.
- [ ] **Integração com Diretórios Corporativos (SSO):**
  - Autenticação via SAML, Azure AD e Google Workspace.
- [ ] **Provisionamento Centralizado de Plugins:**
  - Permite aos administradores pré-configurar conexões corporativas para todos os membros da equipe.

---

## 📣 Divulgação & Testes com Usuários (Trilha Separada)

> Trilha independente das entregas técnicas para validar adoção real e preparar o lançamento comercial sem bloquear o desenvolvimento do produto.

- [ ] **Testes com outros usuários (Pilotos):** distribuir o app para usuários externos validarem instalação, onboarding, uso diário com conectores oficiais e retenção sem intervenção de dev.
- [ ] **Divulgação & Go-to-Market:** publicação de materiais de lançamento, páginas comparativas e captação de times piloto.
