import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  AgentActionsProvider,
  useAgentActionsOptional,
} from '@/components/time-bar/agent-actions-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

import { TimeEntriesDayCard } from './time-entries-day-card'

const { mockRunCommand, mockHostBridge } = vi.hoisted(() => {
  const runCommand = vi.fn()
  const hostBridge = {
    events: {
      on: () => () => {},
      emit: () => {},
    },
    addons: {
      getObserverSnapshots: vi
        .fn()
        .mockResolvedValue({ isSuccess: true, data: [] }),
      getObserverTimeline: vi.fn().mockResolvedValue({
        isSuccess: true,
        data: { tracks: [], idleIntervals: [] },
      }),
      listInstalled: vi.fn().mockResolvedValue([]),
    },
    core: {
      punchListDays: vi.fn().mockResolvedValue({
        isSuccess: true,
        statusCode: 200,
        data: [],
      }),
    },
    localRuntime: {
      request: vi.fn().mockResolvedValue({ ok: true, value: { entries: [] } }),
    },
    localCommands: {
      run: runCommand,
      cancel: vi.fn().mockResolvedValue(undefined),
    },
  }
  return {
    mockRunCommand: runCommand,
    mockHostBridge: hostBridge,
  }
})

vi.mock('@/hooks', () => ({
  useHostBridge: () => mockHostBridge,
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: { id: 'ws-1', name: 'Workspace Teste' },
  }),
}))

vi.mock('@/contexts/DataSourceConnectionsContext', () => ({
  useDataSourceConnections: () => ({
    connections: [],
    dataSourceConnections: [],
    workspaceConnections: [],
  }),
  useOptionalDataSourceConnections: () => ({
    connections: [],
    dataSourceConnections: [],
    workspaceConnections: [],
  }),
}))

vi.mock('@/hooks/queries', () => ({
  useFastModelsCatalogQuery: () => ({
    data: null,
    isLoading: false,
  }),
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: (selector: (state: { readonly db: null }) => unknown) =>
    selector({ db: null }),
  useConnectionsWithSync: () => [],
}))

describe('TimeEntriesDayCard AI popover + centered modal', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.clearAllMocks()
  })

  it('exibe botão IA no cabeçalho do dia e abre resposta em Modal com seções copiáveis', async () => {
    mockRunCommand.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        exitCode: 0,
        stdout: JSON.stringify({
          type: 'item.completed',
          item: {
            type: 'agent_message',
            text: [
              '## Ontem',
              '- Finalizou ajustes no updater',
              '',
              '## Hoje',
              '- Revisou PR de integrações',
            ].join('\n'),
          },
        }),
        stderr: '',
      },
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const day = new Date(2026, 11, 22, 12, 0, 0)
    const columns: ColumnDef<SuggestionRow>[] = []

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <TimeEntriesDayCard
              day={day}
              entries={[]}
              columns={columns}
              expandedRows={{}}
              onExpandedChange={vi.fn()}
              onAddNewEntry={vi.fn()}
            />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    const aiTrigger = screen.getByTestId('day-ai-actions-btn-2026-12-22')
    const menuTrigger = screen.getByTestId('day-ai-actions-menu-btn-2026-12-22')
    expect(aiTrigger).toBeInTheDocument()
    expect(menuTrigger).toBeInTheDocument()

    fireEvent.click(menuTrigger)

    expect(
      screen.getByRole('button', { name: 'Configurar agentes e comandos' }),
    ).toBeInTheDocument()
    fireEvent.click(await screen.findByText('Resumo da Daily'))

    const executeBtn = await screen.findByRole('button', {
      name: 'Executar com Codex',
    })
    expect(mockRunCommand).toHaveBeenCalledTimes(0)
    fireEvent.click(executeBtn)

    const dialog = await screen.findByText('Ontem')
    expect(dialog.closest('[role="dialog"]')).not.toBeNull()
    expect(dialog.closest('[role="dialog"]')).not.toHaveAttribute(
      'data-slot',
      'sheet-content',
    )
    expect(screen.getByText('2026-12-22')).toBeInTheDocument()
    expect(screen.getByText('Hoje')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Copiar seção Ontem' }),
    ).toBeInTheDocument()
    expect(mockRunCommand).toHaveBeenCalledTimes(1)
  })

  it('exibe perguntas guiadas no modal e permite responder e reanalisar com contexto', async () => {
    mockRunCommand
      .mockResolvedValueOnce({
        isSuccess: true,
        statusCode: 200,
        data: {
          exitCode: 0,
          stdout: JSON.stringify({
            type: 'item.completed',
            item: {
              type: 'agent_message',
              text: JSON.stringify({
                kind: 'time_suggestions',
                markdown: 'Batida de retorno do almoço não encontrada.',
                suggestions: [],
                questions: [
                  {
                    id: 'q1',
                    prompt: 'Qual janela da tarde devo considerar?',
                    options: [
                      {
                        id: 'opt-habit',
                        label: 'Seguir habitual até 17:30',
                        value: 'Seguir habitual até 17:30',
                      },
                    ],
                  },
                ],
              }),
            },
          }),
          stderr: '',
        },
      })
      .mockResolvedValueOnce({
        isSuccess: true,
        statusCode: 200,
        data: {
          exitCode: 0,
          stdout: JSON.stringify({
            type: 'item.completed',
            item: {
              type: 'agent_message',
              text: JSON.stringify({
                kind: 'markdown',
                markdown:
                  '## Análise atualizada\nConsiderado período até 17:30.',
                suggestions: [],
              }),
            },
          }),
          stderr: '',
        },
      })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const day = new Date(2026, 11, 22, 12, 0, 0)
    const columns: ColumnDef<SuggestionRow>[] = []

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <TimeEntriesDayCard
              day={day}
              entries={[]}
              columns={columns}
              expandedRows={{}}
              onExpandedChange={vi.fn()}
              onAddNewEntry={vi.fn()}
            />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByTestId('day-ai-actions-btn-2026-12-22'))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Executar com Codex' }),
    )

    const optionBtn = await screen.findByRole('button', {
      name: 'Seguir habitual até 17:30',
    })
    expect(
      screen.queryByText('Batida de retorno do almoço não encontrada.'),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Aplicar fechamento no dia/i }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(/A IA devolveu 0 sugestões/i),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Adicionar linha' }),
    ).not.toBeInTheDocument()

    const questionsRegion = screen.getByRole('region', {
      name: 'Perguntas de esclarecimento da IA',
    })
    expect(questionsRegion.querySelectorAll('button')).toHaveLength(1)

    const submitAnswersBtn = screen.getByRole('button', {
      name: 'Responder e reanalisar',
    })
    expect(submitAnswersBtn).toBeDisabled()

    fireEvent.click(optionBtn)
    expect(
      screen.getByLabelText(
        'Resposta para Qual janela da tarde devo considerar?',
      ),
    ).toHaveValue('')
    expect(submitAnswersBtn).toBeEnabled()

    fireEvent.click(submitAnswersBtn)

    expect(await screen.findByText('Análise atualizada')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Executar com Codex' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Executar novamente' }),
    ).not.toBeInTheDocument()
    expect(mockRunCommand).toHaveBeenCalledTimes(2)
    expect(mockRunCommand.mock.calls[1]?.[0]?.stdin).toContain(
      'Seguir habitual até 17:30',
    )
  })

  it('abre Fechar dia no modal sem auto-gravar e exibe tabela editável para confirmação', async () => {
    mockHostBridge.localRuntime.request.mockResolvedValue({
      ok: true,
      value: {
        entries: [
          {
            id: 'old-sug-1',
            taskId: '81249',
            timeSpentSeconds: 900,
            pauseSeconds: 0,
            status: 'suggestion',
            createdAt: '2026-12-22T09:00:00.000Z',
          },
        ],
        overlap: { hasOverlap: false },
      },
    })

    mockHostBridge.addons.getObserverTimeline.mockResolvedValue({
      isSuccess: true,
      data: {
        idleIntervals: [],
        tracks: [
          {
            addonId: 'watcher-addon',
            addonName: 'Watcher',
            totalSeconds: 3600,
            items: [
              {
                itemId: 'w1',
                title: 'Dev #81249',
                startedAt: '2026-12-22T09:00:00.000Z',
                endedAt: '2026-12-22T10:00:00.000Z',
                durationSeconds: 3600,
                availableActions: [],
                metadata: { durationMeasured: true },
              },
            ],
          },
        ],
      },
    })

    const mockRebuildResult: {
      readonly kind: 'time_suggestions'
      readonly markdown: string
      readonly suggestions: ReadonlyArray<{
        readonly blockId: string
        readonly taskKey: string
        readonly description: string
        readonly reason: string
      }>
    } = {
      kind: 'time_suggestions',
      markdown: 'Reconstrução pronta.',
      suggestions: [],
    }

    mockRunCommand.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        exitCode: 0,
        stdout: JSON.stringify({
          type: 'item.completed',
          item: {
            type: 'agent_message',
            text: JSON.stringify(mockRebuildResult),
          },
        }),
        stderr: '',
      },
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const day = new Date(2026, 11, 22, 12, 0, 0)
    const columns: ColumnDef<SuggestionRow>[] = []

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <TimeEntriesDayCard
              day={day}
              entries={[]}
              columns={columns}
              expandedRows={{}}
              onExpandedChange={vi.fn()}
              onAddNewEntry={vi.fn()}
            />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByTestId('day-ai-actions-btn-2026-12-22'))
    fireEvent.click(
      await screen.findByRole('button', { name: 'Executar com Codex' }),
    )

    expect(
      await screen.findByRole('button', {
        name: 'Adicionar linha',
      }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Aplicar fechamento no dia/i }),
    ).not.toBeInTheDocument()

    const suggestCallsBeforeApply =
      mockHostBridge.localRuntime.request.mock.calls.filter(
        (call) => call[0]?.action === 'suggest',
      )
    expect(suggestCallsBeforeApply).toHaveLength(0)
  })

  it('substitui sugestão pendente no mesmo horário sem colidir com tombstone de ID anterior', async () => {
    const oldEntryId =
      'day-close:2026-12-22T09:00:00.000Z:2026-12-22T10:00:00.000Z'

    mockHostBridge.localRuntime.request.mockImplementation(
      async (req: { readonly action: string }) => {
        if (req.action === 'list') {
          return {
            ok: true,
            value: {
              entries: [
                {
                  id: oldEntryId,
                  taskId: '81249',
                  startDate: '2026-12-22T09:00:00.000Z',
                  endDate: '2026-12-22T10:00:00.000Z',
                  timeSpentSeconds: 3600,
                  pauseSeconds: 0,
                  status: 'suggestion',
                  createdAt: '2026-12-22T10:00:00.000Z',
                },
              ],
            },
          }
        }

        if (req.action === 'detectOverlaps') {
          return {
            ok: true,
            value: { overlap: { hasOverlap: false } },
          }
        }

        return {
          ok: true,
          value: { replayed: false, deleted: true },
        }
      },
    )

    let capturedSaveDrafts:
      ReturnType<typeof useAgentActionsOptional> | undefined

    function Probe() {
      const ctx = useAgentActionsOptional()
      capturedSaveDrafts = ctx
      return null
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <Probe />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    const sampleTask: SyncTaskRxDBDTO = {
      id: 'conn-1::81249',
      sourceId: '81249',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Revisar sincronização',
      status: { id: '1', name: 'Em andamento' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      timeEntryIds: [],
    }

    await act(async () => {
      await capturedSaveDrafts?.runner.saveDraftSuggestions({
        date: '2026-12-22',
        drafts: [
          {
            block: {
              id: 'b1',
              title: 'Revisar sincronização',
              source: 'day-rebuild',
              start: '2026-12-22T09:00:00.000Z',
              end: '2026-12-22T10:00:00.000Z',
              seconds: 3600,
            },
            task: sampleTask,
            description: 'Ajuste #81249',
            reason: 'Editado',
          },
        ],
        selectedIds: new Set(['b1']),
        activityIds: {},
        replacePendingSuggestions: true,
      })
    })

    const batchCalls = mockHostBridge.localRuntime.request.mock.calls.filter(
      (call) => call[0]?.action === 'batch',
    )
    expect(batchCalls).toHaveLength(1)
    const commands = batchCalls[0]?.[0]?.commands ?? []
    const dismissCommands = commands.filter(
      (cmd: { action: string }) => cmd.action === 'dismissSuggestion',
    )
    const suggestCommands = commands.filter(
      (cmd: { action: string }) => cmd.action === 'suggest',
    )

    expect(dismissCommands).toHaveLength(1)
    expect(dismissCommands[0]?.entryId).toBe(oldEntryId)
    expect(dismissCommands[0]?.commandId).toMatch(
      new RegExp(`^dismiss:${oldEntryId}:.+`),
    )

    expect(suggestCommands).toHaveLength(1)
    expect(suggestCommands[0]?.entryId).toMatch(/^day-rebuild:/)
    expect(suggestCommands[0]?.entryId).not.toBe(oldEntryId)
    expect(suggestCommands[0]?.commandId).toBe(suggestCommands[0]?.entryId)
  })

  it('aplica fechamento direto com update em entrada estendida e create em nova linha em um único batch', async () => {
    mockHostBridge.localRuntime.request.mockImplementation(
      async (req: {
        readonly action: string
        readonly commands?: readonly {
          readonly action: string
          readonly commandId: string
          readonly entryId: string
        }[]
      }) => {
        if (req.action === 'list') {
          return {
            ok: true,
            value: {
              entries: [
                {
                  id: 'confirmed-entry-1',
                  taskId: '81249',
                  startDate: '2026-12-22T08:00:00.000Z',
                  endDate: '2026-12-22T09:00:00.000Z',
                  timeSpentSeconds: 3600,
                  pauseSeconds: 0,
                  status: 'finished',
                  createdAt: '2026-12-22T09:00:00.000Z',
                },
                {
                  id: 'autosuggest-zero-1',
                  taskId: '81249',
                  startDate: '2026-12-22T14:00:00.000Z',
                  endDate: '2026-12-22T14:00:00.000Z',
                  timeSpentSeconds: 0,
                  pauseSeconds: 0,
                  status: 'suggestion',
                  source: 'addon',
                  addonSource: { id: 'autosuggest', name: '@autosuggest' },
                  createdAt: '2026-12-22T14:00:00.000Z',
                },
              ],
            },
          }
        }

        if (req.action === 'batch' && req.commands) {
          return {
            ok: true,
            value: {
              replayed: false,
              entries: [],
              batchResults: req.commands.map((cmd) => ({
                commandId: cmd.commandId,
                entryId: cmd.entryId,
                ok: true,
                replayed: false,
                entry: null,
                deleted: cmd.action === 'dismissSuggestion',
              })),
            },
          }
        }

        return {
          ok: true,
          value: { replayed: false, entry: null },
        }
      },
    )

    let capturedActions: ReturnType<typeof useAgentActionsOptional> | undefined

    function Probe() {
      const ctx = useAgentActionsOptional()
      capturedActions = ctx
      return null
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <Probe />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    const sampleTask: SyncTaskRxDBDTO = {
      id: 'conn-1::81249',
      sourceId: '81249',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Revisar sincronização',
      status: { id: '1', name: 'Em andamento' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      timeEntryIds: [],
    }

    await act(async () => {
      await capturedActions?.runner.saveDraftSuggestions({
        date: '2026-12-22',
        drafts: [
          {
            block: {
              id: 'entry:confirmed-entry-1',
              title: 'Revisar sincronização',
              source: 'manual',
              start: '2026-12-22T08:00:00.000Z',
              end: '2026-12-22T11:00:00.000Z',
              seconds: 10800,
            },
            task: sampleTask,
            description: 'Extensão #81249',
            reason: 'Continuação contínua',
            operation: 'extend',
            targetEntryId: 'confirmed-entry-1',
          },
          {
            block: {
              id: 'b2',
              title: 'Revisar sincronização',
              source: 'day-rebuild',
              start: '2026-12-22T13:00:00.000Z',
              end: '2026-12-22T15:00:00.000Z',
              seconds: 7200,
            },
            task: sampleTask,
            description: 'Tarde #81249',
            reason: 'Bloco da tarde',
            operation: 'create',
          },
        ],
        selectedIds: new Set(['entry:confirmed-entry-1', 'b2']),
        activityIds: {},
        replacePendingSuggestions: false,
        applyDirectly: true,
      })
    })

    const batchCalls = mockHostBridge.localRuntime.request.mock.calls.filter(
      (call) => call[0]?.action === 'batch',
    )
    expect(batchCalls).toHaveLength(1)
    const commands = batchCalls[0]?.[0]?.commands ?? []
    const updateCommands = commands.filter(
      (cmd: { action: string }) => cmd.action === 'update',
    )
    const createCommands = commands.filter(
      (cmd: { action: string }) => cmd.action === 'create',
    )

    expect(updateCommands).toHaveLength(1)
    expect(updateCommands[0]?.entryId).toBe('confirmed-entry-1')
    expect(updateCommands[0]?.payload?.timeSpentSeconds).toBe(10800)
    expect(createCommands).toHaveLength(1)
    expect(createCommands[0]?.payload?.timeSpentSeconds).toBe(7200)
  })

  it('expõe Reconstruir dia como ação nativa e permite salvar sugestões reconstruídas mesmo sobre entradas confirmadas', async () => {
    mockHostBridge.localRuntime.request.mockImplementation(
      async (req: {
        readonly action: string
        readonly commands?: readonly {
          readonly action: string
          readonly commandId: string
          readonly entryId: string
        }[]
      }) => {
        if (req.action === 'list') {
          return {
            ok: true,
            value: {
              entries: [
                {
                  id: 'confirmed-entry-1',
                  taskId: '81249',
                  startDate: '2026-12-22T09:00:00.000Z',
                  endDate: '2026-12-22T11:00:00.000Z',
                  timeSpentSeconds: 7200,
                  pauseSeconds: 0,
                  status: 'synced',
                  createdAt: '2026-12-22T11:00:00.000Z',
                },
              ],
            },
          }
        }

        if (req.action === 'batch' && req.commands) {
          return {
            ok: true,
            value: {
              replayed: false,
              entries: [],
              batchResults: req.commands.map((cmd) => ({
                commandId: cmd.commandId,
                entryId: cmd.entryId,
                ok: true,
                replayed: false,
                entry: null,
                deleted: cmd.action === 'dismissSuggestion',
              })),
            },
          }
        }

        return {
          ok: true,
          value: { replayed: false, entry: null },
        }
      },
    )

    let capturedActions: ReturnType<typeof useAgentActionsOptional> | undefined

    function Probe() {
      capturedActions = useAgentActionsOptional()
      return null
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <Probe />
            <TimeEntriesDayCard
              day={new Date(2026, 11, 22, 12, 0, 0)}
              entries={[]}
              columns={[]}
              expandedRows={{}}
              onExpandedChange={vi.fn()}
              onAddNewEntry={vi.fn()}
            />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByTestId('day-ai-actions-menu-btn-2026-12-22'))
    expect(await screen.findByText('Reconstruir dia')).toBeInTheDocument()

    const sampleTask: SyncTaskRxDBDTO = {
      id: 'conn-1::81249',
      sourceId: '81249',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Revisar sincronização',
      status: { id: '1', name: 'Em andamento' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      timeEntryIds: [],
    }

    const outcome = await act(async () =>
      capturedActions?.runner.saveDraftSuggestions({
        date: '2026-12-22',
        drafts: [
          {
            block: {
              id: 'b1',
              title: 'Revisar sincronização',
              source: 'day-rebuild',
              start: '2026-12-22T09:00:00.000Z',
              end: '2026-12-22T11:00:00.000Z',
              seconds: 7200,
            },
            task: sampleTask,
            description: 'Reconstrução #81249',
            reason: 'Bloco reconstruído do zero',
            operation: 'create',
          },
        ],
        selectedIds: new Set(['b1']),
        activityIds: {},
        replacePendingSuggestions: true,
        applyDirectly: false,
        allowSuggestionOverlaps: true,
      }),
    )

    expect(outcome?.savedCount).toBe(1)
    const batchCalls = mockHostBridge.localRuntime.request.mock.calls.filter(
      (call) => call[0]?.action === 'batch',
    )
    expect(batchCalls).toHaveLength(1)
    const suggestCommands = (batchCalls[0]?.[0]?.commands ?? []).filter(
      (cmd: { action: string }) => cmd.action === 'suggest',
    )
    expect(suggestCommands).toHaveLength(1)
  })

  it('não descarta entradas do mesmo lote quando Redmine reescreve startDate para 12:00 durante push e reporta skippedCount para conflitos reais', async () => {
    const batchCalls: Array<{
      readonly commands: readonly {
        readonly action: string
        readonly commandId: string
        readonly entryId: string
      }[]
    }> = []

    mockHostBridge.localRuntime.request.mockImplementation(
      async (req: {
        readonly action: string
        readonly commands?: readonly {
          readonly action: string
          readonly commandId: string
          readonly entryId: string
        }[]
      }) => {
        if (req.action === 'list') {
          return {
            ok: true,
            value: {
              entries: [
                {
                  id: 'pre-existing-entry-999',
                  status: 'finished',
                  startDate: '2026-12-29T20:00:00.000Z',
                  endDate: '2026-12-29T21:00:00.000Z',
                  timeSpentSeconds: 3600,
                },
              ],
            },
          }
        }

        if (req.action === 'batch' && req.commands) {
          batchCalls.push({ commands: req.commands })
          return {
            ok: true,
            value: {
              replayed: false,
              entries: [],
              batchResults: req.commands.map((cmd) => ({
                commandId: cmd.commandId,
                entryId: cmd.entryId,
                ok: true,
                replayed: false,
                entry: null,
                deleted: cmd.action === 'dismissSuggestion',
              })),
            },
          }
        }

        return {
          ok: true,
          value: { replayed: false, entry: null },
        }
      },
    )

    let capturedActions: ReturnType<typeof useAgentActionsOptional> | undefined

    function Probe() {
      capturedActions = useAgentActionsOptional()
      return null
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <AgentActionsProvider workspaceId="ws-1">
            <Probe />
            <TimeEntriesDayCard
              day={new Date(2026, 11, 29, 12, 0, 0)}
              entries={[]}
              columns={[]}
              expandedRows={{}}
              onExpandedChange={vi.fn()}
              onAddNewEntry={vi.fn()}
            />
          </AgentActionsProvider>
        </TooltipProvider>
      </QueryClientProvider>,
    )

    const sampleTask: SyncTaskRxDBDTO = {
      id: 'conn-1::76594',
      sourceId: '76594',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Pré-aprovação',
      status: { id: '1', name: 'Em andamento' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      timeEntryIds: [],
    }

    const outcome = await act(async () =>
      capturedActions?.runner.saveDraftSuggestions({
        date: '2026-12-29',
        drafts: [
          {
            block: {
              id: 'b1',
              title: 'Manhã',
              source: 'day-rebuild',
              start: '2026-12-29T11:00:00.000Z',
              end: '2026-12-29T15:00:00.000Z',
              seconds: 14400,
            },
            task: sampleTask,
            description: 'Bloco manhã (#76594)',
            reason: 'Manhã',
            operation: 'create',
          },
          {
            block: {
              id: 'b2',
              title: 'Tarde',
              source: 'day-rebuild',
              start: '2026-12-29T16:30:00.000Z',
              end: '2026-12-29T18:30:00.000Z',
              seconds: 7200,
            },
            task: sampleTask,
            description: 'Bloco tarde (#76594)',
            reason: 'Tarde',
            operation: 'create',
          },
          {
            block: {
              id: 'b3',
              title: 'Conflito real',
              source: 'day-rebuild',
              start: '2026-12-29T20:00:00.000Z',
              end: '2026-12-29T20:30:00.000Z',
              seconds: 1800,
            },
            task: sampleTask,
            description: 'Bloco conflito (#76594)',
            reason: 'Conflito',
            operation: 'create',
          },
        ],
        selectedIds: new Set(['b1', 'b2', 'b3']),
        activityIds: {},
        replacePendingSuggestions: true,
        applyDirectly: true,
      }),
    )

    expect(batchCalls).toHaveLength(1)
    expect(batchCalls[0]?.commands).toHaveLength(2)
    expect(outcome?.savedCount).toBe(2)
    expect(outcome?.skippedCount).toBe(1)
  })
})
