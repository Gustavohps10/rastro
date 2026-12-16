'use client'

import { useQueryClient } from '@tanstack/react-query'
import { ExpandedState } from '@tanstack/react-table'
import { endOfDay, format, isSameDay, parseISO, startOfDay } from 'date-fns'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { TaskLookup } from '@/components/task-lookup'
import { useHostBridge } from '@/hooks'
import { useFieldMappings } from '@/hooks/use-field-mappings'
import { cn } from '@/lib/utils'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { requestEntryPersistence } from '@/local-runtime/persistence-client'
import { TimeEntriesColumnsProvider } from '@/pages/time-entries/components/time-entries-columns-context'
import { TimeEntriesDayCard } from '@/pages/time-entries/components/time-entries-day-card'
import { TimeEntriesHeader } from '@/pages/time-entries/components/time-entries-header'
import { TimeEntriesSkeleton } from '@/pages/time-entries/components/time-entries-skeleton'
import {
  type CreateColumnsOptions,
  createTimeEntriesColumns,
} from '@/pages/time-entries/components/time-entries-table-columns'
import { TimeOverlapConfirmationDialog } from '@/pages/time-entries/components/time-overlap-confirmation-dialog'
import { useTimeEntriesData } from '@/pages/time-entries/hooks/use-time-entries-data'
import { useTimeEntryMutations } from '@/pages/time-entries/hooks/use-time-entry-mutations'
import {
  extractPureTaskId,
  getItemDateIso,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'
import { usePendingTimeEntryDraftStore } from '@/stores/pendingTimeEntryDraftStore'

export interface TimeEntriesProps {
  className?: string
  compact?: boolean
}

export function TimeEntries({ className, compact }: TimeEntriesProps = {}) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const { mappings } = useFieldMappings()
  const {
    db,
    workspaceId,
    range,
    handleRangeChange,

    memberIdsByConnection,
    timeEntries,
    isLoading,
    isSyncing,
    isPulling,
    isPushing,
    syncResult,
    syncErrorMessage,
    activities,
    activitiesByConnection,
    tasksById,
    daysInRange,
    activeTimeEntry,
    setActive,
    pauseCurrentTimeEntry,
    playCurrentTimeEntry,
    stopCurrentTimeEntry,
  } = useTimeEntriesData()

  const {
    draftEntries,
    editingRows,
    setEditingRows,
    tempData,
    setTempData,
    getRowData,

    rowBeingEdited,
    setRowBeingEdited,
    taskLookupOpen,
    setTaskLookupOpen,
    handleSaveRow,
    handleDirectUpdateRow,
    handleCancelEdit,
    handleDeleteEntry,
    handleDuplicateEntry,
    handleAddNewEntry,
    handleAcceptSuggestion,
    handleAcceptAllSuggestions,
    handleDismissSuggestion,
    handleResolveConflict,
    handleConfirmRetryAmbiguousCreation,
    handleRetryFailedSync,
    handleOpenConflictResolution,
    pendingOverlapResolution,
    setPendingOverlapResolution,
  } = useTimeEntryMutations(db, memberIdsByConnection)

  const [isGrouped, setIsGrouped] = useState(true)
  const [collapsedRows, setCollapsedRows] = useState<Record<string, boolean>>(
    {},
  )
  const [scrollToEntryId, setScrollToEntryId] = useState<string | null>(null)
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null)

  const pendingDraft = usePendingTimeEntryDraftStore((s) => s.draft)
  const consumePendingDraft = usePendingTimeEntryDraftStore(
    (s) => s.consumeDraft,
  )

  useEffect(() => {
    if (!pendingDraft || isLoading) return

    const consumed = consumePendingDraft()
    if (!consumed) return

    const draftDate = parseISO(consumed.startDate)
    const isDayVisible = daysInRange.some((day) => isSameDay(day, draftDate))

    if (!isDayVisible) {
      handleRangeChange({
        from: startOfDay(draftDate),
        to: endOfDay(draftDate),
      })
    }

    const createdDraftId = handleAddNewEntry(
      draftDate,
      consumed.taskId ? { id: consumed.taskId } : undefined,
      consumed,
    )
    setScrollToEntryId(createdDraftId)
  }, [
    pendingDraft,
    isLoading,
    consumePendingDraft,
    daysInRange,
    handleRangeChange,
    handleAddNewEntry,
  ])

  useEffect(() => {
    if (!scrollToEntryId) return

    const rowElement = document.querySelector<HTMLElement>(
      `tr[data-entry-id="${scrollToEntryId}"]`,
    )
    if (!rowElement) return

    if (typeof rowElement.scrollIntoView === 'function') {
      rowElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }

    if (typeof rowElement.animate === 'function') {
      rowElement.animate(
        [
          { backgroundColor: 'rgba(14, 165, 233, 0.22)' },
          { backgroundColor: 'transparent' },
        ],
        { duration: 1400, easing: 'ease-out' },
      )
    }

    const firstEditableField = rowElement.querySelector<HTMLElement>(
      'input:not([disabled]), textarea:not([disabled])',
    )
    if (firstEditableField && typeof firstEditableField.focus === 'function') {
      firstEditableField.focus()
    }

    setScrollToEntryId(null)
  }, [scrollToEntryId, draftEntries, daysInRange])

  // Compute expanded rows synchronously: all groups expanded by default on frame zero,
  // unless explicitly collapsed by user interaction.
  const expandedRows = useMemo<ExpandedState>(() => {
    const allEntries = [...timeEntries, ...draftEntries]
    const state: Record<string, boolean> = {}

    daysInRange.forEach((day) => {
      const dayKey = format(day, 'yyyy-MM-dd')
      const entries = allEntries.filter((e) => {
        const iso = getItemDateIso(e)
        return Boolean(iso && isSameDay(parseISO(iso), day))
      })
      entries.forEach((e) => {
        const pureId = extractPureTaskId(e.task?.id)
        const groupKey = `${dayKey}-${pureId || 'no-task'}`
        state[groupKey] = !collapsedRows[groupKey]
      })
    })

    return state
  }, [timeEntries, draftEntries, daysInRange, collapsedRows])

  const handleExpandedChange: React.Dispatch<
    React.SetStateAction<ExpandedState>
  > = useCallback(
    (updater) => {
      setCollapsedRows((prev) => {
        const nextCollapsed = { ...prev }
        const currentExpanded =
          typeof updater === 'function' ? updater(expandedRows) : updater
        if (typeof currentExpanded === 'object' && currentExpanded !== null) {
          const allKnownKeys = new Set([
            ...Object.keys(expandedRows),
            ...Object.keys(currentExpanded),
          ])
          allKnownKeys.forEach((key) => {
            if (currentExpanded[key]) {
              delete nextCollapsed[key]
              return
            }
            nextCollapsed[key] = true
          })
        }
        return nextCollapsed
      })
    },
    [expandedRows],
  )

  const handleDismissAllSuggestions = useCallback(
    async (suggestions: SuggestionRow[]) => {
      if (!db || suggestions.length === 0) return
      try {
        for (const sug of suggestions) {
          const doc = await db.timeEntries.findOne(sug.id).exec()
          if (doc) {
            const dismissed = await requestEntryPersistence(bridge, db, {
              action: 'deleteRecord',
              entryId: doc.id,
            })
            if (dismissed.isFailure()) {
              toast.error(dismissed.failure.messageKey)
              return
            }
          }
        }
        if (suggestions.length > 0) {
          const dismissedIds = new Set(suggestions.map((s) => s.id))
          queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
            { queryKey: ['time-entries-range'] },
            (previous) => {
              if (!previous) return []
              return previous.filter((item) => !dismissedIds.has(item.id))
            },
          )
        }
        toast.info(`${suggestions.length} sugestões descartadas`)
      } catch (err) {
        console.error('Erro ao descartar todas sugestoes:', err)
        toast.error('Erro ao descartar sugestões')
      }
    },
    [db, bridge, queryClient],
  )

  const handlePauseTimer = useCallback(
    async (row: SuggestionRow) => {
      if (!db) return
      const doc = await db.timeEntries.findOne(row.id).exec()
      if (doc) {
        setActive(doc.toMutableJSON())
      } else if (activeTimeEntry?.id !== row.id) {
        setActive(row)
      }
      await pauseCurrentTimeEntry(db)
    },
    [db, activeTimeEntry, setActive, pauseCurrentTimeEntry],
  )

  const handleResumeTimer = useCallback(
    async (row: SuggestionRow) => {
      if (!db) return
      const doc = await db.timeEntries.findOne(row.id).exec()
      if (doc) {
        setActive(doc.toMutableJSON())
      } else if (activeTimeEntry?.id !== row.id) {
        setActive(row)
      }
      await playCurrentTimeEntry(db)
    },
    [db, activeTimeEntry, setActive, playCurrentTimeEntry],
  )

  const handleStopTimer = useCallback(
    async (row?: SuggestionRow) => {
      if (!db) return
      if (row) {
        const doc = await db.timeEntries.findOne(row.id).exec()
        if (doc) {
          setActive(doc.toMutableJSON())
        } else if (activeTimeEntry?.id !== row.id) {
          setActive(row)
        }
      }
      await stopCurrentTimeEntry(db)
    },
    [db, activeTimeEntry, setActive, stopCurrentTimeEntry],
  )

  const handleAddAndFocus = useCallback(
    (day: Date, parentTask?: { id: string }) => {
      const createdId = handleAddNewEntry(day, parentTask)
      if (!createdId) return

      setFocusedRowId(createdId)
      setScrollToEntryId(createdId)
    },
    [handleAddNewEntry],
  )

  const columnOptions = useMemo<CreateColumnsOptions>(() => {
    return {
      activities,
      activitiesByConnection,
      tasksById,
      mappings,
      editingRows,
      getRowData,
      setEditingRows,
      setTempData,
      tempData,
      setRowBeingEdited,
      setTaskLookupOpen,
      onSaveRow: handleSaveRow,
      onDirectUpdateRow: handleDirectUpdateRow,
      onCancelEdit: handleCancelEdit,
      onDeleteRow: handleDeleteEntry,
      onDuplicateRow: handleDuplicateEntry,
      onAcceptSuggestion: handleAcceptSuggestion,
      onDismissSuggestion: handleDismissSuggestion,
      onTimeChangeDirect: handleDirectUpdateRow,
      onPauseTimer: handlePauseTimer,
      onResumeTimer: handleResumeTimer,
      onStopTimer: handleStopTimer,
      isGrouped,
      onAddNewEntry: handleAddAndFocus,
      onResolveConflict: handleResolveConflict,
      onOpenConflict: handleOpenConflictResolution,
      onConfirmRetryAmbiguousCreation: handleConfirmRetryAmbiguousCreation,
      onRetrySync: handleRetryFailedSync,
      compact,
    }
  }, [
    activities,
    activitiesByConnection,
    tasksById,
    mappings,
    editingRows,
    tempData,
    compact,
    getRowData,
    setEditingRows,
    setTempData,
    setRowBeingEdited,
    setTaskLookupOpen,
    handleSaveRow,
    handleDirectUpdateRow,
    handleCancelEdit,
    handleDeleteEntry,
    handleDuplicateEntry,
    handleAcceptSuggestion,
    handleDismissSuggestion,
    handlePauseTimer,
    handleResumeTimer,
    handleStopTimer,
    isGrouped,
    handleAddAndFocus,
    handleResolveConflict,
    handleConfirmRetryAmbiguousCreation,
    handleRetryFailedSync,
    handleOpenConflictResolution,
  ])

  const columns = useMemo(
    () => createTimeEntriesColumns({ ...columnOptions, compact }),

    [compact],
  )

  const handleRowClick = useCallback((row: SuggestionRow) => {
    setFocusedRowId(row.id)
  }, [])

  const handleRowDoubleClick = useCallback(
    (row: SuggestionRow) => {
      setFocusedRowId(row.id)
      setEditingRows((prev) => ({
        ...prev,
        [row.id]: true,
      }))
    },
    [setEditingRows],
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (taskLookupOpen) return

      const target = event.target
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName.toLowerCase() === 'input' ||
          target.tagName.toLowerCase() === 'textarea' ||
          target.tagName.toLowerCase() === 'select' ||
          target.isContentEditable)

      if (
        (event.key === 's' || event.key === 'S') &&
        (event.ctrlKey || event.metaKey)
      ) {
        const editingIds = Object.keys(editingRows).filter(
          (id) => editingRows[id],
        )
        if (editingIds.length === 0) return

        event.preventDefault()
        for (const id of editingIds) {
          void handleSaveRow(id)
        }
        return
      }

      if (
        (event.key === 'z' || event.key === 'Z') &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey
      ) {
        const editingIds = Object.keys(editingRows).filter(
          (id) => editingRows[id],
        )
        if (editingIds.length === 0) return

        event.preventDefault()
        for (const id of editingIds) {
          void handleCancelEdit(id)
        }
        return
      }

      if (isEditable || event.ctrlKey || event.metaKey || event.altKey) return

      if (event.key === 'Escape' && focusedRowId) {
        setFocusedRowId(null)
        return
      }

      if (event.key === 'Delete' && focusedRowId) {
        event.preventDefault()
        void handleDeleteEntry(focusedRowId)
        setFocusedRowId(null)
        return
      }

      if (event.key === 'n' || event.key === 'N') {
        const today = new Date()
        const targetDay =
          daysInRange.find((d) => isSameDay(d, today)) || daysInRange[0]
        if (!targetDay) return

        event.preventDefault()
        handleAddAndFocus(targetDay)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    taskLookupOpen,
    editingRows,
    focusedRowId,
    daysInRange,
    handleSaveRow,
    handleCancelEdit,
    handleDeleteEntry,
    handleAddAndFocus,
  ])

  return (
    <div
      className={cn(
        'flex h-full flex-col gap-4',
        compact && 'gap-3 px-2',
        className,
      )}
    >
      <TimeEntriesHeader
        range={range}
        onRangeChange={handleRangeChange}
        isSyncing={isSyncing}
        isPulling={isPulling}
        isPushing={isPushing}
        syncResult={syncResult}
        syncErrorMessage={syncErrorMessage}
        isGrouped={isGrouped}
        onToggleGrouped={setIsGrouped}
        compact={compact}
      />

      {isLoading ? (
        <TimeEntriesSkeleton />
      ) : (
        <div className={cn('flex flex-col gap-6', compact && 'gap-3')}>
          {daysInRange.map((day) => (
            <TimeEntriesColumnsProvider
              value={columnOptions}
              key={day.toISOString()}
            >
              <TimeEntriesDayCard
                key={day.toISOString()}
                day={day}
                entries={timeEntries}
                draftEntries={draftEntries}
                tempData={tempData}
                columns={columns}
                expandedRows={expandedRows}
                onExpandedChange={handleExpandedChange}
                isGrouped={isGrouped}
                isPulling={isPulling}
                compact={compact}
                onAcceptAllSuggestions={handleAcceptAllSuggestions}
                onDismissAllSuggestions={handleDismissAllSuggestions}
                onAddNewEntry={handleAddAndFocus}
                onRowClick={handleRowClick}
                onRowDoubleClick={handleRowDoubleClick}
                focusedRowId={focusedRowId}
              />
            </TimeEntriesColumnsProvider>
          ))}
        </div>
      )}

      {rowBeingEdited && (
        <TaskLookup
          open={taskLookupOpen}
          onOpenChange={(open) => {
            setTaskLookupOpen(open)
            if (!open) setRowBeingEdited(null)
          }}
          onSelect={(task: SyncTaskRxDBDTO) => {
            setTempData((prev) => ({
              ...prev,
              [rowBeingEdited]: {
                ...prev[rowBeingEdited],
                task: { id: task.id },
                taskData: task,
                connectionInstanceId: task.connectionInstanceId,
                dataSourceId: task.dataSourceId,
              },
            }))
            setTaskLookupOpen(false)
            setRowBeingEdited(null)
          }}
        />
      )}

      {pendingOverlapResolution && (
        <TimeOverlapConfirmationDialog
          open={Boolean(pendingOverlapResolution)}
          onOpenChange={(open) => {
            if (!open) setPendingOverlapResolution(null)
          }}
          conflicts={pendingOverlapResolution.conflicts}
          conflictToken={pendingOverlapResolution.conflictToken}
          targetInterval={pendingOverlapResolution.targetInterval}
          onConfirm={(token) => {
            handleAcceptSuggestion(pendingOverlapResolution.row, token)
          }}
          onCancel={() => setPendingOverlapResolution(null)}
        />
      )}
    </div>
  )
}
