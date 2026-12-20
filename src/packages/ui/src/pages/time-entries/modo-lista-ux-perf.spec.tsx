import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen } from '@testing-library/react'
import React, { Profiler, useCallback, useMemo, useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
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
import { TimeEntriesLayout } from '@/layouts/time-entries-layout'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { TimeEntriesColumnsProvider } from '@/pages/time-entries/components/time-entries-columns-context'
import { TimeEntriesDayCard } from '@/pages/time-entries/components/time-entries-day-card'
import {
  type CreateColumnsOptions,
  createTimeEntriesColumns,
} from '@/pages/time-entries/components/time-entries-table-columns'
import {
  groupByIssue,
  sortFlatEntries,
  type SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'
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

  it('keeps double-click and draft-insert fast and isolated across 7 days with 70 entries', () => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const dayNumber = String(17 - i).padStart(2, '0')
      return new Date(`2026-12-${dayNumber}T12:00:00.000Z`)
    })

    const allEntries: SyncTimeEntryRxDBDTO[] = []
    for (let d = 0; d < days.length; d++) {
      const dayNumber = String(17 - d).padStart(2, '0')
      for (let r = 0; r < 10; r++) {
        const hour = String(10 + r).padStart(2, '0')
        allEntries.push({
          ...makeEntry(
            `d${d}-e${r}`,
            `TASK-${d}-${r % 4}`,
            `Trabalho dia ${dayNumber} item ${r}`,
          ),
          startDate: `2026-12-${dayNumber}T${hour}:00:00.000Z`,
          endDate: `2026-12-${dayNumber}T${hour}:30:00.000Z`,
          createdAt: `2026-12-${dayNumber}T${hour}:00:00.000Z`,
        })
      }
    }

    const dayRenderCounts: Record<string, number> = {}
    const profilerDurations: Array<{ id: string; actualDuration: number }> = []

    const entriesByDay: Record<string, SyncTimeEntryRxDBDTO[]> = {}
    for (const d of days) {
      const key = d.toISOString().slice(0, 10)
      entriesByDay[key] = allEntries.filter((e) => e.startDate.startsWith(key))
    }

    const EMPTY_DRAFTS: SuggestionRow[] = []
    const EMPTY_EDITING: Record<string, boolean> = {}
    const EMPTY_TEMP: Record<string, Partial<SyncTimeEntryRxDBDTO>> = {}
    const EXPANDED_ALL: Record<string, boolean> = {}
    for (let d = 0; d < days.length; d++) {
      const key = days[d].toISOString().slice(0, 10)
      for (let t = 0; t < 4; t++) {
        EXPANDED_ALL[`${key}-TASK-${d}-${t}`] = true
      }
    }

    function MultiDayHarness() {
      const [draftsByDay, setDraftsByDay] = useState<
        Record<string, SuggestionRow[]>
      >({})
      const [editingByDay, setEditingByDay] = useState<
        Record<string, Record<string, boolean>>
      >({})
      const [focusedByDay, setFocusedByDay] = useState<
        Record<string, string | null>
      >({})

      const baseOptions = useMemo<CreateColumnsOptions>(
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
          editingRows: EMPTY_EDITING,
          getRowData: () => undefined,
          setEditingRows: vi.fn(),
          setTempData: vi.fn(),
          tempData: EMPTY_TEMP,
          setRowBeingEdited: vi.fn(),
          setTaskLookupOpen: vi.fn(),
          onSaveRow: vi.fn(),
          onCancelEdit: vi.fn(),
          onDeleteRow: vi.fn(),
          onDuplicateRow: vi.fn(),
          onAcceptSuggestion: vi.fn(),
          onDismissSuggestion: vi.fn(),
          isGrouped: true,
        }),
        [],
      )

      const columns = useMemo(() => createTimeEntriesColumns(baseOptions), [])

      const handleDayAdd = useCallback((targetDay: Date) => {
        const key = targetDay.toISOString().slice(0, 10)
        const draftId = `draft-${key}`
        const draft: SuggestionRow = {
          ...makeEntry(draftId, '', ''),
          startDate: `${key}T10:00:00.000Z`,
          endDate: `${key}T10:00:00.000Z`,
          createdAt: `${key}T10:00:00.000Z`,
          isDraft: true,
          syncStatus: 'local_only',
          remoteId: null,
        }
        setDraftsByDay((prev) => ({
          ...prev,
          [key]: [...(prev[key] || []), draft],
        }))
        setEditingByDay((prev) => ({
          ...prev,
          [key]: { ...(prev[key] || {}), [draftId]: true },
        }))
        setFocusedByDay({ [key]: draftId })
      }, [])

      const handleDayDoubleClick = useCallback((row: SuggestionRow) => {
        const key = row.startDate.slice(0, 10)
        setFocusedByDay({ [key]: row.id })
        setEditingByDay((prev) => ({
          ...prev,
          [key]: { ...(prev[key] || {}), [row.id]: true },
        }))
      }, [])

      const handleProfile = useCallback(
        (id: string, actualDuration: number) => {
          dayRenderCounts[id] = (dayRenderCounts[id] || 0) + 1
          profilerDurations.push({ id, actualDuration })
        },
        [],
      )

      return (
        <div>
          {days.map((day) => {
            const dayKey = day.toISOString().slice(0, 10)
            const dayDrafts = draftsByDay[dayKey]
              ? draftsByDay[dayKey]
              : EMPTY_DRAFTS
            const dayEditing = editingByDay[dayKey]
              ? editingByDay[dayKey]
              : EMPTY_EDITING
            const dayFocused = focusedByDay[dayKey]
              ? focusedByDay[dayKey]
              : null

            return (
              <DaySlice
                key={dayKey}
                day={day}
                dayKey={dayKey}
                entries={entriesByDay[dayKey]}
                draftEntries={dayDrafts}
                editingRows={dayEditing}
                focusedRowId={dayFocused}
                baseOptions={baseOptions}
                columns={columns}
                onAdd={handleDayAdd}
                onDoubleClick={handleDayDoubleClick}
                onProfile={handleProfile}
              />
            )
          })}
        </div>
      )
    }

    const DaySlice = React.memo(function DaySlice({
      day,
      dayKey,
      entries,
      draftEntries,
      editingRows,
      focusedRowId,
      baseOptions,
      columns,
      onAdd,
      onDoubleClick,
      onProfile,
    }: {
      day: Date
      dayKey: string
      entries: SyncTimeEntryRxDBDTO[]
      draftEntries: SuggestionRow[]
      editingRows: Record<string, boolean>
      focusedRowId: string | null
      baseOptions: CreateColumnsOptions
      columns: ReturnType<typeof createTimeEntriesColumns>
      onAdd: (d: Date) => void
      onDoubleClick: (r: SuggestionRow) => void
      onProfile: (id: string, actualDuration: number) => void
    }) {
      const options = useMemo(
        () => ({
          ...baseOptions,
          editingRows,
          onAddNewEntry: onAdd,
        }),
        [baseOptions, editingRows, onAdd],
      )

      return (
        <Profiler
          id={`day-${dayKey}`}
          onRender={(id, _, actualDuration) => {
            onProfile(id, actualDuration)
          }}
        >
          <TimeEntriesColumnsProvider value={options}>
            <TimeEntriesDayCard
              day={day}
              entries={entries}
              draftEntries={draftEntries}
              editingRowIds={editingRows}
              columns={columns}
              expandedRows={EXPANDED_ALL}
              onExpandedChange={vi.fn()}
              isGrouped={true}
              onAddNewEntry={onAdd}
              onRowDoubleClick={onDoubleClick}
              focusedRowId={focusedRowId}
            />
          </TimeEntriesColumnsProvider>
        </Profiler>
      )
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceContext.Provider value={mockWorkspace}>
          <DataSourceConnectionsContext.Provider value={mockConnections}>
            <TimeEntryProvider>
              <TooltipProvider>
                <MultiDayHarness />
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    const beforeAddCounts = { ...dayRenderCounts }
    const beforeAddIdx = profilerDurations.length
    const todayAddBtn = screen.getByTestId('day-add-entry-btn-2026-12-17')

    act(() => {
      fireEvent.click(todayAddBtn)
    })

    // Only today's day card should have re-rendered on draft insert; untouched days stay at 0 extra renders
    expect(dayRenderCounts['day-2026-12-17']).toBeGreaterThan(
      beforeAddCounts['day-2026-12-17'],
    )
    expect(dayRenderCounts['day-2026-12-16']).toBe(
      beforeAddCounts['day-2026-12-16'],
    )
    expect(dayRenderCounts['day-2026-12-11']).toBe(
      beforeAddCounts['day-2026-12-11'],
    )

    const addTotalMs = profilerDurations
      .slice(beforeAddIdx)
      .reduce((acc, m) => acc + m.actualDuration, 0)
    console.info(
      '[PERF][ModoLista][7-days-70-rows] add-draft totalDuration(ms):',
      addTotalMs.toFixed(2),
    )
    expect(addTotalMs).toBeLessThan(120)

    // Now test double-click on a row in day 2026-12-16
    const beforeDblCounts = { ...dayRenderCounts }
    const beforeDblIdx = profilerDurations.length
    const targetRow = document.querySelector<HTMLElement>(
      'tr[data-entry-id="d1-e2"]',
    )
    expect(targetRow).toBeTruthy()

    act(() => {
      if (targetRow) fireEvent.doubleClick(targetRow)
    })

    expect(targetRow?.getAttribute('data-editing')).toBe('true')
    expect(dayRenderCounts['day-2026-12-16']).toBeGreaterThan(
      beforeDblCounts['day-2026-12-16'],
    )
    expect(dayRenderCounts['day-2026-12-15']).toBe(
      beforeDblCounts['day-2026-12-15'],
    )

    const dblTotalMs = profilerDurations
      .slice(beforeDblIdx)
      .reduce((acc, m) => acc + m.actualDuration, 0)
    console.info(
      '[PERF][ModoLista][7-days-70-rows] double-click totalDuration(ms):',
      dblTotalMs.toFixed(2),
    )
    expect(dblTotalMs).toBeLessThan(120)
  })

  it('opens task popover in 1 click on unassigned Selecionar button and auto-opens on draft add without task', () => {
    const day = new Date('2026-12-17T12:00:00.000Z')
    const unassignedEntry: SyncTimeEntryRxDBDTO = makeEntry(
      'unassigned-1',
      '',
      'Sem tarefa ainda',
    )
    unassignedEntry.startDate = '2026-12-17T12:00:00.000Z'
    unassignedEntry.endDate = '2026-12-17T12:30:00.000Z'
    unassignedEntry.createdAt = '2026-12-17T12:00:00.000Z'

    function SingleClickHarness() {
      const [drafts, setDrafts] = useState<SuggestionRow[]>([])
      const [editingRows, setEditingRows] = useState<Record<string, boolean>>(
        {},
      )
      const [autoOpenTaskRowId, setAutoOpenTaskRowId] = useState<string | null>(
        null,
      )

      const handleAdd = useCallback((targetDay: Date) => {
        const draftId = `draft-auto-${targetDay.getTime()}`
        const draft: SuggestionRow = {
          ...makeEntry(draftId, '', ''),
          startDate: '2026-12-17T14:00:00.000Z',
          endDate: '2026-12-17T14:00:00.000Z',
          createdAt: '2026-12-17T14:00:00.000Z',
          isDraft: true,
          syncStatus: 'local_only',
          remoteId: null,
        }
        setDrafts((prev) => [...prev, draft])
        setEditingRows((prev) => ({ ...prev, [draftId]: true }))
        setAutoOpenTaskRowId(draftId)
      }, [])

      const handleConsumeAutoOpen = useCallback((rowId: string) => {
        setAutoOpenTaskRowId((prev) => (prev === rowId ? null : prev))
      }, [])

      const columnOptions = useMemo<CreateColumnsOptions>(
        () => ({
          activities: [],
          tasksById: {},
          editingRows,
          autoOpenTaskRowId,
          onConsumeAutoOpenTaskRow: handleConsumeAutoOpen,
          getRowData: () => undefined,
          setEditingRows,
          setTempData: vi.fn(),
          tempData: {},
          setRowBeingEdited: vi.fn(),
          setTaskLookupOpen: vi.fn(),
          onSaveRow: vi.fn(),
          onCancelEdit: vi.fn(),
          onDeleteRow: vi.fn(),
          onDuplicateRow: vi.fn(),
          onAcceptSuggestion: vi.fn(),
          onDismissSuggestion: vi.fn(),
          isGrouped: true,
          onAddNewEntry: handleAdd,
        }),
        [editingRows, autoOpenTaskRowId, handleConsumeAutoOpen, handleAdd],
      )

      const columns = useMemo(() => createTimeEntriesColumns(columnOptions), [])

      return (
        <TimeEntriesColumnsProvider value={columnOptions}>
          <TimeEntriesDayCard
            day={day}
            entries={[unassignedEntry]}
            draftEntries={drafts}
            editingRowIds={editingRows}
            columns={columns}
            expandedRows={{ '2026-12-17-no-task': true }}
            onExpandedChange={vi.fn()}
            isGrouped={true}
            onAddNewEntry={handleAdd}
          />
        </TimeEntriesColumnsProvider>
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
                <SingleClickHarness />
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    // 1. Linha sem tarefa mostra "Selecionar" (não "Escolher...") e abre o popover em 1 único clique
    const selectBtn = screen.getByTestId('time-entry-task-select-btn')
    expect(selectBtn).toHaveTextContent('Selecionar')

    act(() => {
      fireEvent.click(selectBtn)
    })

    expect(
      screen.getByTestId('time-entry-task-lookup-input'),
    ).toBeInTheDocument()

    // Fecha o popover via Escape antes de testar + Adicionar
    act(() => {
      fireEvent.keyDown(screen.getByTestId('time-entry-task-lookup-input'), {
        key: 'Escape',
      })
    })

    // 2. Clicar em "+ Adicionar" cria draft sem tarefa e já abre o popover automaticamente
    const addBtn = screen.getByTestId('day-add-entry-btn-2026-12-17')
    act(() => {
      fireEvent.click(addBtn)
    })

    expect(
      screen.getByTestId('time-entry-task-lookup-input'),
    ).toBeInTheDocument()
  })

  it('keeps draft rows pinned at the top of the table or master group even after selecting a task with earlier startDate', () => {
    const existingLater: SuggestionRow = {
      ...makeEntry('existing-daily', '79961', 'Daily (10 min)'),
      startDate: '2026-12-17T15:00:00.000Z',
      endDate: '2026-12-17T15:10:00.000Z',
    }
    const existingSecondInGroup: SuggestionRow = {
      ...makeEntry('existing-daily-2', '79961', 'Follow-up'),
      startDate: '2026-12-17T16:00:00.000Z',
      endDate: '2026-12-17T16:15:00.000Z',
    }
    const standaloneDraftWithTask: SuggestionRow = {
      ...makeEntry('draft-new-task', '81610', ''),
      startDate: '2026-12-17T12:51:00.000Z',
      endDate: '2026-12-17T12:51:00.000Z',
      isDraft: true,
    }
    const groupDraft: SuggestionRow = {
      ...makeEntry('draft-in-group', '79961', ''),
      startDate: '2026-12-17T11:00:00.000Z',
      endDate: '2026-12-17T11:00:00.000Z',
      isDraft: true,
    }

    // 1. Modo agrupado: draft avulso com tarefa #81610 permanece no topo da tabela (não pula para baixo de #79961)
    const grouped = groupByIssue([existingLater, standaloneDraftWithTask])
    expect(grouped[0].id).toBe('draft-new-task')
    expect(grouped[1].id).toBe('existing-daily')

    // 2. Modo agrupado com sublinhas: draft da mesma tarefa #79961 fica no topo da linha mestre do grupo
    const groupedWithChild = groupByIssue([
      existingLater,
      existingSecondInGroup,
      groupDraft,
    ])
    expect(groupedWithChild).toHaveLength(1)
    expect(groupedWithChild[0].subRows?.[0].id).toBe('draft-in-group')

    // 3. Modo plano: drafts permanecem no topo acima das entradas persistidas mais recentes
    const flat = sortFlatEntries([existingLater, standaloneDraftWithTask])
    expect(flat[0].id).toBe('draft-new-task')
  })

  it('opens activity select options in 1 click when clicking Selecione a atividade on a row with task', () => {
    const day = new Date('2026-12-17T12:00:00.000Z')
    const entryWithoutActivity: SyncTimeEntryRxDBDTO = {
      ...makeEntry('no-act-1', 'MOB-315', 'Sem atividade ainda'),
      activity: { id: '', name: '' },
      startDate: '2026-12-17T12:00:00.000Z',
      endDate: '2026-12-17T12:30:00.000Z',
      createdAt: '2026-12-17T12:00:00.000Z',
    }

    function ActivityOneClickHarness() {
      const [editingRows, setEditingRows] = useState<Record<string, boolean>>(
        {},
      )
      const [tempData, setTempData] = useState<
        Record<string, Partial<SyncTimeEntryRxDBDTO>>
      >({})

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
            {
              id: 'review',
              name: 'Code Review',
              icon: '',
              colors: {
                badge: '#10b981',
                background: '#10b981',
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
          onSaveRow: vi.fn(),
          onCancelEdit: vi.fn(),
          onDeleteRow: vi.fn(),
          onDuplicateRow: vi.fn(),
          onAcceptSuggestion: vi.fn(),
          onDismissSuggestion: vi.fn(),
          isGrouped: true,
        }),
        [editingRows, tempData],
      )

      const columns = useMemo(() => createTimeEntriesColumns(columnOptions), [])

      return (
        <TimeEntriesColumnsProvider value={columnOptions}>
          <TimeEntriesDayCard
            day={day}
            entries={[entryWithoutActivity]}
            editingRowIds={editingRows}
            tempData={tempData}
            columns={columns}
            expandedRows={{}}
            onExpandedChange={vi.fn()}
            isGrouped={true}
          />
        </TimeEntriesColumnsProvider>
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
                <ActivityOneClickHarness />
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    const activityBtn = screen.getByTestId('time-entry-activity-select-btn')
    act(() => {
      fireEvent.click(activityBtn)
    })

    // Em 1 clique: linha entra em edição e o Select já abre mostrando as opções
    expect(
      screen.getByRole('option', { name: 'Desenvolvimento' }),
    ).toBeVisible()
    expect(screen.getByRole('option', { name: 'Code Review' })).toBeVisible()
  })

  it('opens edit mode + popover in 1 click when clicking already-selected task badge or activity badge in view mode', () => {
    const day = new Date('2026-12-17T12:00:00.000Z')
    const assignedEntry: SyncTimeEntryRxDBDTO = {
      ...makeEntry('assigned-1', 'MOB-315', 'Implementação concluída'),
      activity: { id: 'dev', name: 'Desenvolvimento' },
      startDate: '2026-12-17T12:00:00.000Z',
      endDate: '2026-12-17T13:00:00.000Z',
      createdAt: '2026-12-17T12:00:00.000Z',
    }

    function AssignedBadgesHarness() {
      const [editingRows, setEditingRows] = useState<Record<string, boolean>>(
        {},
      )
      const [tempData, setTempData] = useState<
        Record<string, Partial<SyncTimeEntryRxDBDTO>>
      >({})
      const [focusedRowId, setFocusedRowId] = useState<string | null>(null)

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
            {
              id: 'review',
              name: 'Code Review',
              icon: '',
              colors: {
                badge: '#10b981',
                background: '#10b981',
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
          onSaveRow: vi.fn(),
          onCancelEdit: (id: string) => {
            setEditingRows((prev) => {
              const next = { ...prev }
              delete next[id]
              return next
            })
          },
          onDeleteRow: vi.fn(),
          onDuplicateRow: vi.fn(),
          onAcceptSuggestion: vi.fn(),
          onDismissSuggestion: vi.fn(),
          onFocusRow: setFocusedRowId,
          isGrouped: true,
        }),
        [editingRows, tempData],
      )

      const columns = useMemo(() => createTimeEntriesColumns(columnOptions), [])

      return (
        <TimeEntriesColumnsProvider value={columnOptions}>
          <TimeEntriesDayCard
            day={day}
            entries={[assignedEntry]}
            editingRowIds={editingRows}
            tempData={tempData}
            columns={columns}
            expandedRows={{}}
            onExpandedChange={vi.fn()}
            isGrouped={true}
            focusedRowId={focusedRowId}
          />
        </TimeEntriesColumnsProvider>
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
                <AssignedBadgesHarness />
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    // 1. Em modo visualização, tanto o badge de Tarefa quanto o de Atividade possuem cursor-pointer
    const taskBadgeBtn = screen.getByTestId('time-entry-task-badge-btn')
    const activityBadgeBtn = screen.getByTestId('time-entry-activity-badge-btn')
    expect(taskBadgeBtn.className).toContain('cursor-pointer')
    expect(activityBadgeBtn.className).toContain('cursor-pointer')

    // 2. 1 clique no badge da Tarefa selecionada entra em edição, foca a linha e já abre o TaskPopover
    act(() => {
      fireEvent.click(taskBadgeBtn)
    })

    const row = screen.getByTestId('time-entry-row')
    expect(row).toHaveAttribute('data-editing', 'true')
    expect(row).toHaveAttribute('data-focused', 'true')
    expect(
      screen.getByTestId('time-entry-task-lookup-input'),
    ).toBeInTheDocument()

    // Sai do modo edição clicando em Cancelar
    act(() => {
      fireEvent.click(screen.getByTestId('time-entry-cancel-btn'))
    })
    expect(row).toHaveAttribute('data-editing', 'false')

    // 3. 1 clique no badge da Atividade selecionada entra em edição e já abre o dropdown de opções
    const activityBadgeAfterCancel = screen.getByTestId(
      'time-entry-activity-badge-btn',
    )
    act(() => {
      fireEvent.click(activityBadgeAfterCancel)
    })

    expect(row).toHaveAttribute('data-editing', 'true')
    expect(screen.getByRole('option', { name: 'Code Review' })).toBeVisible()
  })

  it('does not mount synchronous Radix TooltipTrigger instances for every cell across 60 rows', () => {
    const entries = Array.from({ length: 60 }, (_, index) =>
      makeEntry(`row-${index}`, `${70000 + index}`, `Trabalho ${index}`),
    )
    const columnOptions: CreateColumnsOptions = {
      activities: [
        {
          id: 'dev',
          name: 'Desenvolvimento',
          icon: 'Code2',
          colors: {
            badge: '#123456',
            background: 'transparent',
            text: '#123456',
          },
        },
      ],
      editingRows: {},
      getRowData: () => undefined,
      setEditingRows: vi.fn(),
      setTempData: vi.fn(),
      setRowBeingEdited: vi.fn(),
      setTaskLookupOpen: vi.fn(),
      onSaveRow: vi.fn(),
      onCancelEdit: vi.fn(),
      onDeleteRow: vi.fn(),
      onDuplicateRow: vi.fn(),
      onAcceptSuggestion: vi.fn(),
      onDismissSuggestion: vi.fn(),
      isGrouped: true,
    }
    const columns = createTimeEntriesColumns(columnOptions)
    const day = new Date('2026-12-15T12:00:00.000Z')
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <WorkspaceContext.Provider value={mockWorkspace}>
          <DataSourceConnectionsContext.Provider value={mockConnections}>
            <TimeEntryProvider>
              <TooltipProvider>
                <TimeEntriesColumnsProvider value={columnOptions}>
                  <TimeEntriesDayCard
                    day={day}
                    entries={entries}
                    editingRowIds={{}}
                    tempData={{}}
                    columns={columns}
                    expandedRows={{}}
                    onExpandedChange={vi.fn()}
                    isGrouped={true}
                    focusedRowId={null}
                  />
                </TimeEntriesColumnsProvider>
              </TooltipProvider>
            </TimeEntryProvider>
          </DataSourceConnectionsContext.Provider>
        </WorkspaceContext.Provider>
      </QueryClientProvider>,
    )

    const mountedTriggers = container.querySelectorAll(
      '[data-slot="tooltip-trigger"]',
    )
    expect(mountedTriggers.length).toBe(0)

    const originalResizeObserver = global.ResizeObserver
    global.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    try {
      const [firstTaskButton] = screen.getAllByTestId(
        'time-entry-task-badge-btn',
      )
      if (!firstTaskButton) throw new Error('Expected task button')
      act(() => {
        fireEvent.pointerEnter(firstTaskButton)
      })
      expect(
        container.querySelectorAll('[data-slot="tooltip-trigger"]').length,
      ).toBe(1)
      expect(
        screen.getAllByText('Clique para alterar tarefa').length,
      ).toBeGreaterThanOrEqual(1)
    } finally {
      global.ResizeObserver = originalResizeObserver
    }
  })

  it('switches TimeEntriesLayout tabs without triggering layout projection getBoundingClientRect calls', () => {
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')

    render(
      <MemoryRouter initialEntries={['/workspaces/ws-1/time-entries']}>
        <Routes>
          <Route
            path="/workspaces/:workspaceId/time-entries"
            element={<TimeEntriesLayout />}
          >
            <Route index element={<div data-testid="view-lista" />} />
            <Route
              path="calendar"
              element={<div data-testid="view-calendar" />}
            />
            <Route
              path="timesheet"
              element={<div data-testid="view-timesheet" />}
            />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    rectSpy.mockClear()

    act(() => {
      fireEvent.click(screen.getByRole('link', { name: /Calendário/i }))
    })
    expect(screen.getByTestId('view-calendar')).toBeInTheDocument()

    act(() => {
      fireEvent.click(screen.getByRole('link', { name: /Semanal/i }))
    })
    expect(screen.getByTestId('view-timesheet')).toBeInTheDocument()

    expect(rectSpy).not.toHaveBeenCalled()
    rectSpy.mockRestore()
  })
})
