# @rastrokit/sdk

O SDK reúne ferramentas para criar extensões do Rastro sem alterar o aplicativo. Ele permite conectar ferramentas de trabalho, consultar tarefas, registrar apontamentos e sugestões, adicionar ações e criar temas. Essas extensões são chamadas de addons.

SDK público para addons do Rastro. Instale o pacote publicado no npm; não importe pacotes privados do monorepo. A linha 0.11 usa capabilities canônicas e separa autenticação de conexões dos providers de dados.

## Modelo público

- `AddonContext.core`: runtime, workspaces, connections, tasks, members, metadata, timer e timeEntries.
- `AddonContext.contributions`: commands, menus, settings, connections, dataSources e themes.
- `AddonContext.host`: events, notifications, vault, storage e oauth.
- `IDataSourceInstance`: tasksProvider, timeEntriesProvider, membersProvider e metadataProvider.

### Contratos de Opções Declarativas (`select` e `multiselect`)

As opções de seletores (`AddonSettingsOption` e `AddonSettingsMultiSelectOption`) suportam atributos opcionais de apresentação:
- `group?: { id: string; label: string }`: declara o subgrupo/categoria visual ao qual a opção pertence. A identidade do grupo é estritamente `group.id` no escopo da resposta; cabeçalhos são renderizados quando a identidade transiciona no array visível.
- `imageUrl?: string`: URL absoluta da mídia (`https:` ou `data:image/*`). Esquemas não autorizados ou falhas de carregamento degradam automaticamente para placeholder determinístico por iniciais do rótulo, sem quebrar a seleção nem efetuar requisições extras.
- Valores selecionados preservam apresentação enriquecida a partir do cache de contexto sem alterar o valor escalar persistido.

O manifesto declara `capabilities` e `requiredApiVersion`. Addons que conectam contas declaram `auth`; perfis e autenticadores são registrados em runtime por `contributions.connections`, com retorno `Either`. `IDataSource` não fornece perfis de conexão. `IHttpClient` exige validador de resposta. APIs funcionais retornam `Either`; os helpers OAuth de baixo nível mantêm seus contratos de Promise específicos.

## Guias

- [Primeiro addon](https://www.rastrokit.dev/docs/quickstart)
- [Capabilities](https://www.rastrokit.dev/docs/capabilities)
- [Autenticação](https://www.rastrokit.dev/docs/capabilities/auth)
- [OAuth PKCE](https://www.rastrokit.dev/docs/apis/oauth-pkce)
- [Cofre, settings e eventos](https://www.rastrokit.dev/docs/apis/vault-and-events)
- [Observadores configuráveis e settings declarativos](../../docs/sdk-configurable-observers.md)
- [Sincronização](https://www.rastrokit.dev/docs/sync-engine)

Registre contribuições em `activate` e retorne sem aguardar o runtime. Feche recursos próprios em `deactivate`. Addons executam código confiável no main do Electron, sem sandbox para código não confiável. Versões são publicadas pelo fluxo de Changesets/CI; não faça bump manual.
