# Spec — Execução Silenciosa e Streaming de CLIs Locais (`services/local-commands`)

> [!IMPORTANT]
> **Leitura obrigatória antes de modificar `run-local-command.ts` ou `local-command-routes.ts`.**

---

## 1. O que FAZER

1. **Executar 100% em background no Windows (ZERO janelas de console):**
   - Sempre passar `shell: false`, `stdio: ['pipe', 'pipe', 'pipe']`, `detached: false` e `windowsHide: true`.
   - Resolver wrappers `.cmd`/`.bat` estilo npm (`codex.cmd`, `opencode.cmd`, etc.) diretamente para o `.exe` alvo ou `node <script>` antes do `spawn`, evitando abrir `cmd.exe`.
   - Injetar preload CJS via `NODE_OPTIONS` (usando barras `/`, nunca `\`) em diretório temporário isolado (limpo no `finally`) aplicando `windowsHide: true` por padrão em toda a família `node:child_process` (`spawn`, `spawnSync`, `execFile`, `execFileSync`, `exec`, `execSync`, `fork`) + `syncBuiltinESMExports()` para scripts ESM que spawnam binários filhos (como `codex.js` -> `codex.exe`).
   - Sempre validar ausência de console em **binário GUI empacotado** (`Rastro.exe` sem terminal pai), não apenas no `dev:debug`.
2. **Emitir streaming incremental com throttling e arquitetura `invoke` + `events`:**
   - Manter o modelo `invoke` (`run`/`cancel` com `ViewModel` + cleanup no `finally`) combinado ao canal `bridge.events` agnóstico para progresso/logs (evitar PTY/stdin bidirecional em CLIs one-shot).
   - Aplicar batching/throttling (~100 ms / por linha) nos chunks de `stdout`/`stderr` emitidos pelo IPC para não travar o renderer com flood de eventos NDJSON, mantendo teto de `MAX_OUTPUT_BYTES`, sanitização de frame autorizado (`main` / `widget`) e cancelamento imediato via `AbortController`.

---

## 2. O que NÃO FAZER

1. **NUNCA usar `shell: true` no `spawn`:**
   - Abre brechas de injection e força console shell no Windows.
2. **NUNCA deixar processo filho no Windows rodar sem `windowsHide: true`:**
   - Em processos Electron GUI (`/SUBSYSTEM:WINDOWS`), qualquer filho/neto de console sem `CREATE_NO_WINDOW` faz o Windows abrir uma janela preta de terminal (`conhost.exe` / Windows Terminal) na frente do usuário.
3. **NUNCA misturar arquivos auxiliares do runner (como preload `win-hide.cjs`) dentro do `cwd` entregue à CLI:**
   - O `cwd` temporário pertence exclusivamente aos arquivos declarados em `request.files` (ex.: `agent-response.schema.json`).
4. **NUNCA emitir `sender.send` sem throttling em cada micro-chunk ou abrir PTY interativo:**
   - Flood de centenas de eventos IPC por segundo trava o React; e PTY/stdin bidirecional com CLIs one-shot reintroduz janela de console/ConPTY e quebra schemas estruturados.
