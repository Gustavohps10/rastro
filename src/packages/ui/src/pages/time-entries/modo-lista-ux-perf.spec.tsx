import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import React, { Profiler, useMemo, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import {
  DataSourceConnectionsContext,
  type DataSourceConnectionsContextType,
} from '@/contexts/DataSourceConnectionsContext'
import {
  WorkspaceContext,
  type WorkspaceContextType,
} from '@/contexts/WorkspaceContext'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { TimeEntriesColumnsProvider } from '@/pages/time-entries/components/time-entries-columns-context'
import { TimeEntriesDayCard } from '@/pages/time-entries/components/time-entries-day-card'
import {
  type CreateColumnsOptions,
  createTimeEntriesColumns,
} from '@/pages/time-entries/components/time-entries-table-columns'
import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'
import { TimeEntryProvider } from '@/stores/timeEntryStore'

vi.mock('@/hooks/use-host-bridge', () => ({
  useHostBridge: () => ({
    timer: {},
    events: { on: () => () => {}, emit: () => {} },
  }),
}))

const mockConnections: DataSourceConnectionsContextType = {
  isLoading: false,
  workspaceId: 'ws-1',
  connections: [],
  dataSourceConnections: [],
  workspaceConnections: [],
  installedPlugins: [],
  link: async () => undefined,
  unlink: async () => undefined,
  connect: async () => undefined,
  disconnect: async () => undefined,
  getConnection: () => undefined,
  isConnected: () => false,
}

const mockWorkspace: WorkspaceContextType = {
  workspace: {
    id: 'ws-1',
    name: 'Default',
    status: 'configured',
    connections: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  },
  workspaces: [],
  isLoading: false,
  isLoadingWorkspaces: false,
  create: async () => undefined,
  updateIdentity: async () => undefined,
  remove: async () => undefined,
  isCreating: false,
  isUpdatingIdentity: false,
  isRemoving: false,
}

function makeEntry(
  id: string,
  taskId: string,
  comments: string,
): SyncTimeEntryRxDBDTO {
  return {
    id,
    dataSourceId: 'redmine',
    connectionInstanceId: 'conn-1',
    syncStatus: 'synced',
    syncError: null,
    remoteId: id,
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: taskId },
    activity: { id: 'dev', name: 'Desenvolvimento' },
    user: { id: 'u1' },
    startDate: '2026-12-15T09:00:00.000Z',
    endDate: '2026-12-15T10:00:00.000Z',
    timeSpent: 1,
    comments,
    timeStatus: 'finished',
    type: 'manual',
    createdAt: '2026-12-15T09:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
    _deleted: false,
  }
}

describe('Modo Lista UX & React Profiler Performance', () => {
  it('groups rows, toggles expand/collapse, hides + on sub-rows, and measures insert/edit render cost', () => {
    const day = new Date('2026-12-15T12:00:00.000Z')
    const initialEntries: SyncTimeEntryRxDBDTO[] = [
      makeEntry('e1', 'MOB-315', 'Bloco 1'),
      makeEntry('e2', 'MOB-315', 'Bloco 2'),
      makeEntry('e3', 'API-240', 'Bloco único'),
    ]

    const profilerDurations: Array<{ phase: string; actualDuration: number }> =
      []
    const onAddSpy = vi.fn()
    const onSaveSpy = vi.fn()

    function Harness() {
      const [drafts, setDrafts] = useState<SuggestionRow[]>([])
      const [editingRows, setEditingRows] = useState<Record<string, boolean>>(
        {},
      )
      const [tempData, setTempData] = useState<
        Record<string, Partial<SyncTimeEntryRxDBDTO>>
      >({})
      const [expanded, setExpanded] = useState<Record<string, boolean>>({
        '2026-12-15-MOB-315': true,
      })
      const [focusedRowId, setFocusedRowId] = useState<string | null>(null)

      const handleAdd = (targetDay: Date, parentTask?: { id: string }) => {
        onAddSpy(targetDay, parentTask)
        const id = `draft-${drafts.length + 1}`
        const newDraft: SuggestionRow = {
          ...makeEntry(id, parentTask?.id ?? '', ''),
          isDraft: true,
          syncStatus: 'local_only',
          remoteId: null,
        }
        setDrafts((prev) => [...prev, newDraft])
        setEditingRows((prev) => ({ ...prev, [id]: true }))
        setFocusedRowId(id)
      }

      const columnOptions = useMemo<CreateColumnsOptions>(
        () => ({
          activities: [
            {
              id: 'dev',
              name: 'Desenvolvimento',
              icon: '',
              colors: {
                badge: '#3b82f6',
                background: '#3b82f6',
                text: '#ffffff',
              },
            },
          ],
          tasksById: {},
          editingRows,
          getRowData: (id: string) => tempData[id],
          setEditingRows,
          setTempData,
          tempData,
          setRowBeingEdited: vi.fn(),
          setTaskLookupOpen: vi.fn(),
          onSaveRow: onSaveSpy,
          onCancelEdit: vi.fn(),
          onDeleteRow: vi.fn(),
          onDuplicateRow: vi.fn(),
          onAcceptSuggestion: vi.fn(),
          onDismissSuggestion: vi.fn(),
          isGrouped: true,
          onAddNewEntry: handleAdd,
        }),
        [editingRows, tempData],
      )

      const columns = useMemo(
        () => createTimeEntriesColumns(columnOptions),

        [],
      )

      return (
        <Profiler
          id="modo-lista-day-card"
          onRender={(_, phase, actualDuration) => {
            profilerDurations.push({ phase, actualDuration })
          }}
        >
          <TimeEntriesColumnsProvider value={columnOptions}>
            <TimeEntriesDayCard
              day={day}
              entries={initialEntries}
              draftEntries={drafts}
              tempData={tempData}
              columns={columns}
              expandedRows={expanded}
              onExpandedChange={(updater) => {
                setExpanded((prev) =>
                  typeof updater === 'function'
                    ? (updater(prev) as Record<string, boolean>)
                    : (updater as Record<string, boolean>),
                )
              }}
              isGrouped={true}
              onAddNewEntry={handleAdd}
              onRowClick={(row) => setFocusedRowId(row.id)}
              onRowDoubleClick={(row) => {
                setFocusedRowId(row.id)
                setEditingRows((prev) => ({ ...prev, [row.id]: true }))
              }}
              focusedRowId={focusedRowId}
            />
          </TimeEntriesColumnsProvider>
        </Profiler>
      )
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceContext.Provider value={mockWorkspace}>
          <DataSourceConnectionsContext.Provider value={mockConnections}>
            <TimeEntryProvider>
              <TooltipProvider>
                <Harness />
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    // 1. Grupo MOB-315 expandido inicialmente: 1 linha mestre + 2 sub-linhas + 1 linha avulsa = 4 linhas
    expect(screen.getAllByTestId('time-entry-row')).toHaveLength(4)

    // Botão "+" aparece apenas nas linhas de nível superior (grupo MOB-315 e avulsa API-240 = 2 botões), nunca nas sub-linhas
    expect(screen.getAllByTestId('time-entry-row-add-same-task')).toHaveLength(
      2,
    )

    // 2. Recolher e expandir o grupo clicando na seta
    const toggleBtn = screen.getByTestId('time-entry-group-toggle')
    act(() => {
      fireEvent.click(toggleBtn)
    })
    expect(screen.getAllByTestId('time-entry-row')).toHaveLength(2)

    act(() => {
      fireEvent.click(screen.getByTestId('time-entry-group-toggle'))
    })
    expect(screen.getAllByTestId('time-entry-row')).toHaveLength(4)

    // 3. Clique simples foca a linha avulsa, duplo clique entra em edição
    const rows = screen.getAllByTestId('time-entry-row')
    const standaloneRow = rows[3]
    act(() => {
      fireEvent.click(standaloneRow)
    })
    expect(standaloneRow.getAttribute('data-focused')).toBe('true')

    act(() => {
      fireEvent.doubleClick(standaloneRow)
    })
    const commentInput = screen.getByTestId('time-entry-comment-input')
    expect(commentInput).toBeTruthy()

    // 4. Medir performance de digitação (Profiler)
    const beforeTypingCount = profilerDurations.length
    act(() => {
      fireEvent.change(commentInput, {
        target: { value: 'Texto digitado rápido' },
      })
    })
    const typingMetrics = profilerDurations.slice(beforeTypingCount)
    const maxTypingMs = Math.max(
      0,
      ...typingMetrics.map((m) => m.actualDuration),
    )
    console.info(
      '[PERF][ModoLista] typing actualDuration(ms):',
      maxTypingMs.toFixed(2),
    )
    expect(maxTypingMs).toBeLessThan(150)

    // 5. Inserir nova linha na mesma tarefa pelo "+" à esquerda
    const beforeInsertCount = profilerDurations.length
    const sameTaskAddBtns = screen.getAllByTestId(
      'time-entry-row-add-same-task',
    )
    act(() => {
      fireEvent.click(sameTaskAddBtns[0])
    })
    expect(onAddSpy).toHaveBeenCalledWith(expect.any(Date), { id: 'MOB-315' })
    const insertMetrics = profilerDurations.slice(beforeInsertCount)
    const maxInsertMs = Math.max(
      0,
      ...insertMetrics.map((m) => m.actualDuration),
    )
    console.info(
      '[PERF][ModoLista] insert-row actualDuration(ms):',
      maxInsertMs.toFixed(2),
    )
    expect(maxInsertMs).toBeLessThan(150)
  })
})
