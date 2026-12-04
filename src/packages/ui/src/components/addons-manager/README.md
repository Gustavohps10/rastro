# Addons Manager — Diretrizes do Modal de Configurações

Este diretório (`src/packages/ui/src/components/addons-manager`) renderiza de forma agnóstica os schemas declarados pelos addons via `contributions.settings`.

## Regra de Ouro de UX: O que pertence a este modal

O modal de configurações de addon **não é uma tela de uso diário**. O usuário não deve precisar abrir este modal repetidamente ao longo do dia.

### ✅ O que DEVE ficar aqui
- **Configuração inicial e preferências:** toggles (`enabled`), intervalos, listas de privacidade (`ignoredApps`), caminhos/diretórios, parâmetros de sincronização.
- **Autenticação e conexões:** login OAuth, API keys, seleção de instância/perfil.
- **Regras de automação:** `collection` de regras (ex.: padrão de janela/canal → tarefa de destino) e fallback padrão.
- **Status e diagnóstico rápido:** `info-card` ou lista leve de status em tempo real (ex.: se o watcher está ativo, qual janela/canal está em foco agora, botão rápido de privacidade como *Ignorar este App* ou *Testar conexão*).

### ❌ O que NÃO deve ficar aqui
- **Fluxo operacional diário / repetitivo:** listagens de histórico do dia para ficar convertendo em apontamentos manualmente a cada hora.
- **Revisão de fechamento de turno:** sugestões de apontamento devem ir para o fluxo principal do app (**Apontamentos / Sugestões** via `core.timeEntries.createSuggestion`) ou atalhos rápidos na **Timerbar** (`contributions.menus.timerbar`).
