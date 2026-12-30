'use client'

import { type QualityGateDayEvaluation } from '@rastrokit/application'
import { useQueryClient } from '@tanstack/react-query'
import { ColumnDef, ExpandedState } from '@tanstack/react-table'
import { endOfDay, isSameDay, parseISO, startOfDay } from 'date-fns'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DateRange } from 'react-day-picker'
import { useInRouterContext, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { TaskLookup } from '@/components/task-lookup'
import { useHostBridge } from '@/hooks'
import { useFieldMappings } from '@/hooks/use-field-mappings'
import { cn } from '@/lib/utils'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import {
  type EntryPersistenceInput,
  requestEntryPersistenceBatch,
} from '@/local-runtime/persistence-client'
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
import {
  buildAutoFixUpdatesForEntry,
  useTimeEntriesQualityGate,
} from '@/pages/time-entries/hooks/use-time-entries-quality-gate'
import { useTimeEntryMutations } from '@/pages/time-entries/hooks/use-time-entry-mutations'
import {
  extractPureTaskId,
  getEntryLocalDayKey,
  getLocalDayKey,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'
import { usePendingTimeEntryDraftStore } from '@/stores/pendingTimeEntryDraftStore'

export { buildAutoFixUpdatesForEntry }

const EMPTY_ENTRIES: SyncTimeEntryRxDBDTO[] = []
const EMPTY_DRAFTS: SuggestionRow[] = []
const EMPTY_EDITING_ROWS: Record<string, boolean> = {}
const EMPTY_TEMP_DATA: Record<string, Partial<SyncTimeEntryRxDBDTO>> = {}
const EMPTY_EXPANDED_ROWS: Record<string, boolean> = {}
const INITIAL_VISIBLE_DAYS = 2
const REVEAL_DAYS_BATCH = 2

interface RoutedTimeEntriesHeaderProps {
  readonly workspaceId: string | undefined
  readonly range: { from: Date; to: Date }
  readonly onRangeChange: (range: DateRange | undefined) => void
  readonly isSyncing: boolean
  readonly isPulling: boolean
  readonly isPushing: boolean
  readonly syncResult: 'success' | 'error' | null
  readonly syncErrorMessage: string | null
  readonly isGrouped: boolean
  readonly onToggleGrouped: (grouped: boolean) => void
  readonly hasActiveQualityGate: boolean
  readonly compact?: boolean
}

function RoutedTimeEntriesHeader({
  workspaceId,
  ...headerProps
}: RoutedTimeEntriesHeaderProps) {
  const navigate = useNavigate()

  const handleOpenQualityGateSettings = useCallback(() => {
    if (!workspaceId) return
    navigate(`/workspaces/${workspaceId}/settings?tab=quality-gate`)
  }, [navigate, workspaceId])

  return (
    <TimeEntriesHeader
      {...headerProps}
      onOpenQualityGateSettings={
        workspaceId ? handleOpenQualityGateSettings : undefined
      }
    />
  )
}

function isShallowEqualRecord<T>(
  prev: Record<string, T> | undefined,
  next: Record<string, T>,
): boolean {
  if (!prev) return false
  if (prev === next) return true

  const prevKeys = Object.keys(prev)
  const nextKeys = Object.keys(next)
  if (prevKeys.length !== nextKeys.length) return false

  for (const key of nextKeys) {
    if (!Object.prototype.hasOwnProperty.call(prev, key)) return false
    if (prev[key] !== next[key]) return false
  }

  return true
}

function stabilizeDaySlices<T>(
  previousCache: Record<string, Record<string, T>>,
  rawByDay: Record<string, Record<string, T>>,
  emptySentinel: Record<string, T>,
): Record<string, Record<string, T>> {
  const nextCache: Record<string, Record<string, T>> = {}

  for (const [dayKey, slice] of Object.entries(rawByDay)) {
    if (Object.keys(slice).length === 0) {
      nextCache[dayKey] = emptySentinel
      continue
    }

    const prevSlice = previousCache[dayKey]
    if (isShallowEqualRecord(prevSlice, slice)) {
      nextCache[dayKey] = prevSlice
      continue
    }

    nextCache[dayKey] = slice
  }

  return nextCache
}

type BaseColumnOptions = Omit<
  CreateColumnsOptions,
  'editingRows' | 'tempData' | 'autoOpenTaskRowId' | 'qualityGateByEntryId'
>

interface TimeEntriesDaySectionProps {
  day: Date
  entries: SyncTimeEntryRxDBDTO[]
  draftEntries: SuggestionRow[]
  editingRows: Record<string, boolean>
  tempData: Record<string, Partial<SyncTimeEntryRxDBDTO>>
  expandedRows: Record<string, boolean>
  autoOpenTaskRowId: string | null
  baseColumnOptions: BaseColumnOptions
  columns: ColumnDef<SuggestionRow>[]
  onExpandedChange: React.Dispatch<React.SetStateAction<ExpandedState>>
  isGrouped: boolean
  isPulling: boolean
  compact?: boolean
  onAcceptAllSuggestions: (rows: SuggestionRow[]) => void
  onDismissAllSuggestions: (rows: SuggestionRow[]) => void
  onAddNewEntry: (day: Date) => void
  onRowClick: (row: SuggestionRow) => void
  onRowDoubleClick: (row: SuggestionRow) => void
  focusedRowId: string | null
  qualityGateDayEvaluation?: QualityGateDayEvaluation
  onAutoFixDayQualityGate?: (dayKey: string) => Promise<void> | void
}

const TimeEntriesDaySection = React.memo(function TimeEntriesDaySection({
  day,
  entries,
  draftEntries,
  editingRows,
  tempData,
  expandedRows,
  autoOpenTaskRowId,
  baseColumnOptions,
  columns,
  onExpandedChange,
  isGrouped,
  isPulling,
  compact,
  onAcceptAllSuggestions,
  onDismissAllSuggestions,
  onAddNewEntry,
  onRowClick,
  onRowDoubleClick,
  focusedRowId,
  qualityGateDayEvaluation,
  onAutoFixDayQualityGate,
}: TimeEntriesDaySectionProps) {
  const qualityGateByEntryId = qualityGateDayEvaluation
    ? qualityGateDayEvaluation.entriesById
    : undefined

  const dayColumnOptions = useMemo<CreateColumnsOptions>(
    () => ({
      ...baseColumnOptions,
      editingRows,
      tempData,
      autoOpenTaskRowId,
      qualityGateByEntryId,
    }),
    [
      baseColumnOptions,
      editingRows,
      tempData,
      autoOpenTaskRowId,
      qualityGateByEntryId,
    ],
  )

  return (
    <TimeEntriesColumnsProvider value={dayColumnOptions}>
      <TimeEntriesDayCard
        day={day}
        entries={entries}
        draftEntries={draftEntries}
        tempData={tempData}
        editingRowIds={editingRows}
        columns={columns}
        expandedRows={expandedRows}
        onExpandedChange={onExpandedChange}
        isGrouped={isGrouped}
        isPulling={isPulling}
        compact={compact}
        onAcceptAllSuggestions={onAcceptAllSuggestions}
        onDismissAllSuggestions={onDismissAllSuggestions}
        onAddNewEntry={onAddNewEntry}
        onRowClick={onRowClick}
        onRowDoubleClick={onRowDoubleClick}
        focusedRowId={focusedRowId}
        qualityGateDayEvaluation={qualityGateDayEvaluation}
        onAutoFixDayQualityGate={onAutoFixDayQualityGate}
      />
    </TimeEntriesColumnsProvider>
  )
})

export interface TimeEntriesProps {
  className?: string
  compact?: boolean
}

export function TimeEntries({ className, compact }: TimeEntriesProps = {}) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const inRouterContext = useInRouterContext()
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
    handleSaveRowsBatch,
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
  const [focusedRowId, setFocusedRowId] = useState<string | null>(null)
  const [autoOpenTaskRowId, setAutoOpenTaskRowId] = useState<string | null>(
    null,
  )
  const [revealedDayCount, setRevealedDayCount] = useState(INITIAL_VISIBLE_DAYS)
  const pendingScrollEntryIdRef = useRef<string | null>(null)
  const pendingScrollAutoOpenRef = useRef(false)

  useEffect(() => {
    if (isLoading || revealedDayCount >= daysInRange.length) return

    if (typeof requestAnimationFrame !== 'function') {
      setRevealedDayCount(daysInRange.length)
      return
    }

    const frameId = requestAnimationFrame(() => {
      setRevealedDayCount((prev) =>
        Math.min(daysInRange.length, prev + REVEAL_DAYS_BATCH),
      )
    })

    return () => cancelAnimationFrame(frameId)
  }, [isLoading, revealedDayCount, daysInRange.length])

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
    setRevealedDayCount(daysInRange.length)
    pendingScrollEntryIdRef.current = createdDraftId
  }, [
    pendingDraft,
    isLoading,
    consumePendingDraft,
    daysInRange,
    handleRangeChange,
    handleAddNewEntry,
  ])

  useEffect(() => {
    const targetEntryId = pendingScrollEntryIdRef.current
    if (!targetEntryId) return

    const rowElement = document.querySelector<HTMLElement>(
      `tr[data-entry-id="${targetEntryId}"]`,
    )
    if (!rowElement) return

    pendingScrollEntryIdRef.current = null
    const skipCommentFocus = pendingScrollAutoOpenRef.current
    pendingScrollAutoOpenRef.current = false

    if (typeof rowElement.scrollIntoView === 'function') {
      rowElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }

    if (typeof rowElement.animate === 'function') {
      rowElement.animate(
        [
          { backgroundColor: 'rgba(14, 165, 233, 0.22)' },
          { backgroundColor: 'transparent' },
        ],
        { duration: 900, easing: 'ease-out' },
      )
    }

    if (!skipCommentFocus) {
      const firstEditableField = rowElement.querySelector<HTMLElement>(
        'input:not([disabled]), textarea:not([disabled])',
      )
      if (
        firstEditableField &&
        typeof firstEditableField.focus === 'function'
      ) {
        firstEditableField.focus()
      }
    }
  }, [draftEntries, daysInRange])

  const entriesByDay = useMemo(() => {
    const buckets: Record<string, SyncTimeEntryRxDBDTO[]> = {}

    for (const entry of timeEntries) {
      const dayKey = getEntryLocalDayKey(entry)
      if (!dayKey) continue

      const list = buckets[dayKey]
      if (list) {
        list.push(entry)
        continue
      }

      buckets[dayKey] = [entry]
    }

    return buckets
  }, [timeEntries])

  const draftsByDay = useMemo(() => {
    const buckets: Record<string, SuggestionRow[]> = {}

    for (const draft of draftEntries) {
      const dayKey = getEntryLocalDayKey(draft)
      if (!dayKey) continue

      const list = buckets[dayKey]
      if (list) {
        list.push(draft)
        continue
      }

      buckets[dayKey] = [draft]
    }

    return buckets
  }, [draftEntries])

  const entryIdToDayKey = useMemo(() => {
    const map = new Map<string, string>()

    for (const [dayKey, list] of Object.entries(entriesByDay)) {
      for (const entry of list) {
        if (entry.id) map.set(entry.id, dayKey)
      }
    }

    for (const [dayKey, list] of Object.entries(draftsByDay)) {
      for (const draft of list) {
        if (draft.id) map.set(draft.id, dayKey)
      }
    }

    return map
  }, [entriesByDay, draftsByDay])

  const editingSlicesCacheRef = useRef<Record<string, Record<string, boolean>>>(
    {},
  )
  const editingRowsByDay = useMemo(() => {
    const raw: Record<string, Record<string, boolean>> = {}

    for (const [entryId, isEditing] of Object.entries(editingRows)) {
      if (!isEditing) continue

      const dayKey = entryIdToDayKey.get(entryId)
      if (!dayKey) continue

      if (!raw[dayKey]) raw[dayKey] = {}
      raw[dayKey][entryId] = true
    }

    const stabilized = stabilizeDaySlices(
      editingSlicesCacheRef.current,
      raw,
      EMPTY_EDITING_ROWS,
    )
    editingSlicesCacheRef.current = stabilized
    return stabilized
  }, [editingRows, entryIdToDayKey])

  const tempDataSlicesCacheRef = useRef<
    Record<string, Record<string, Partial<SyncTimeEntryRxDBDTO>>>
  >({})
  const tempDataByDay = useMemo(() => {
    const raw: Record<
      string,
      Record<string, Partial<SyncTimeEntryRxDBDTO>>
    > = {}

    for (const [entryId, patch] of Object.entries(tempData)) {
      if (!patch) continue

      const dayKey = entryIdToDayKey.get(entryId)
      if (!dayKey) continue

      if (!raw[dayKey]) raw[dayKey] = {}
      raw[dayKey][entryId] = patch
    }

    const stabilized = stabilizeDaySlices(
      tempDataSlicesCacheRef.current,
      raw,
      EMPTY_TEMP_DATA,
    )
    tempDataSlicesCacheRef.current = stabilized
    return stabilized
  }, [tempData, entryIdToDayKey])

  const expandedSlicesCacheRef = useRef<
    Record<string, Record<string, boolean>>
  >({})

  // Compute expanded rows synchronously per day: all groups expanded by default on frame zero,
  // unless explicitly collapsed by user interaction.
  const expandedRowsByDay = useMemo(() => {
    const raw: Record<string, Record<string, boolean>> = {}

    for (const day of daysInRange) {
      const dayKey = getLocalDayKey(day)
      const persisted = entriesByDay[dayKey]
      const drafts = draftsByDay[dayKey]
      const state: Record<string, boolean> = {}

      if (persisted) {
        for (const entry of persisted) {
          const pureId = extractPureTaskId(entry.task?.id)
          const groupKey = `${dayKey}-${pureId || 'no-task'}`
          state[groupKey] = !collapsedRows[groupKey]
        }
      }

      if (drafts) {
        for (const draft of drafts) {
          const pureId = extractPureTaskId(draft.task?.id)
          const groupKey = `${dayKey}-${pureId || 'no-task'}`
          state[groupKey] = !collapsedRows[groupKey]
        }
      }

      raw[dayKey] = state
    }

    const stabilized = stabilizeDaySlices(
      expandedSlicesCacheRef.current,
      raw,
      EMPTY_EXPANDED_ROWS,
    )
    expandedSlicesCacheRef.current = stabilized
    return stabilized
  }, [daysInRange, entriesByDay, draftsByDay, collapsedRows])

  const expandedRowsByDayRef = useRef(expandedRowsByDay)
  expandedRowsByDayRef.current = expandedRowsByDay

  const handleExpandedChange: React.Dispatch<
    React.SetStateAction<ExpandedState>
  > = useCallback((updater) => {
    const mergedExpanded: Record<string, boolean> = {}
    for (const dayState of Object.values(expandedRowsByDayRef.current)) {
      Object.assign(mergedExpanded, dayState)
    }

    setCollapsedRows((prev) => {
      const nextCollapsed = { ...prev }
      const currentExpanded =
        typeof updater === 'function' ? updater(mergedExpanded) : updater

      if (typeof currentExpanded === 'object' && currentExpanded !== null) {
        for (const [key, isExpanded] of Object.entries(currentExpanded)) {
          if (isExpanded) {
            delete nextCollapsed[key]
            continue
          }

          nextCollapsed[key] = true
        }

        for (const key of Object.keys(mergedExpanded)) {
          if (currentExpanded[key] !== true) {
            nextCollapsed[key] = true
          }
        }
      }

      return nextCollapsed
    })
  }, [])

  const handleDismissAllSuggestions = useCallback(
    async (suggestions: SuggestionRow[]) => {
      if (!db || suggestions.length === 0) return
      try {
        const deleteInputs: EntryPersistenceInput[] = suggestions.map(
          (sug) => ({
            action: 'deleteRecord',
            entryId: sug.id,
          }),
        )
        const dismissed = await requestEntryPersistenceBatch(
          bridge,
          db,
          deleteInputs,
        )

        if (dismissed.isFailure()) {
          toast.error(dismissed.failure.messageKey)
          return
        }

        const dismissedIds = new Set(suggestions.map((s) => s.id))
        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return []
            return previous.filter((item) => !dismissedIds.has(item.id))
          },
        )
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

  const handleConsumeAutoOpenTaskRow = useCallback((rowId: string) => {
    setAutoOpenTaskRowId((prev) => (prev === rowId ? null : prev))
  }, [])

  const handleAddAndFocus = useCallback(
    (day: Date, parentTask?: { id: string }) => {
      const createdId = handleAddNewEntry(day, parentTask)
      if (!createdId) return

      setRevealedDayCount((prev) => Math.max(prev, daysInRange.length))
      const shouldAutoOpenTask = !parentTask?.id
      pendingScrollEntryIdRef.current = createdId
      pendingScrollAutoOpenRef.current = shouldAutoOpenTask
      setFocusedRowId(createdId)

      if (shouldAutoOpenTask) {
        setAutoOpenTaskRowId(createdId)
      }
    },
    [handleAddNewEntry, daysInRange.length],
  )

  const {
    hasAnyActiveBlueprint,
    shouldShowQualityGateColumn,
    dayQualityGateByDayKey,
    handleSaveRowWithQualityGate,
    handleSaveRowsBatchWithQualityGate,
    handleDirectUpdateRowWithQualityGate,
    handleDeleteEntryWithQualityGate,
    handleAcceptSuggestionWithQualityGate,
    handleAcceptAllSuggestionsWithQualityGate,
    handleApplyQualityGateQuickFix,
    handleApproveQualityGateOverride,
    handleAutoFixDayQualityGate,
  } = useTimeEntriesQualityGate({
    db,
    days: daysInRange,
    entriesByDay,
    draftsByDay,
    tempDataByDay,
    tasksById,
    activitiesByConnection,
    activities,
    memberIdsByConnection,
    handleSaveRow,
    handleSaveRowsBatch,
    handleDirectUpdateRow,
    handleDeleteEntry,
    handleAcceptSuggestion,
    handleAcceptAllSuggestions,
    setEditingRows,
    setTempData,
    setRowBeingEdited,
    setTaskLookupOpen,
    setFocusedRowId,
  })

  const baseColumnOptions = useMemo<BaseColumnOptions>(() => {
    return {
      activities,
      activitiesByConnection,
      tasksById,
      mappings,
      getRowData,
      setEditingRows,
      setTempData,
      setRowBeingEdited,
      setTaskLookupOpen,
      onSaveRow: handleSaveRowWithQualityGate,
      onDirectUpdateRow: handleDirectUpdateRowWithQualityGate,
      onCancelEdit: handleCancelEdit,
      onDeleteRow: handleDeleteEntryWithQualityGate,
      onDuplicateRow: handleDuplicateEntry,
      onAcceptSuggestion: handleAcceptSuggestionWithQualityGate,
      onDismissSuggestion: handleDismissSuggestion,
      onTimeChangeDirect: handleDirectUpdateRowWithQualityGate,
      onPauseTimer: handlePauseTimer,
      onResumeTimer: handleResumeTimer,
      onStopTimer: handleStopTimer,
      isGrouped,
      onAddNewEntry: handleAddAndFocus,
      onResolveConflict: handleResolveConflict,
      onOpenConflict: handleOpenConflictResolution,
      onConfirmRetryAmbiguousCreation: handleConfirmRetryAmbiguousCreation,
      onRetrySync: handleRetryFailedSync,
      showQualityGateColumn: shouldShowQualityGateColumn,
      onApplyQualityGateQuickFix: handleApplyQualityGateQuickFix,
      onApproveQualityGateOverride: handleApproveQualityGateOverride,
      onConsumeAutoOpenTaskRow: handleConsumeAutoOpenTaskRow,
      onFocusRow: setFocusedRowId,
      compact,
    }
  }, [
    activities,
    activitiesByConnection,
    tasksById,
    mappings,
    compact,
    getRowData,
    setEditingRows,
    setTempData,
    setRowBeingEdited,
    setTaskLookupOpen,
    handleSaveRowWithQualityGate,
    handleDirectUpdateRowWithQualityGate,
    handleCancelEdit,
    handleDeleteEntryWithQualityGate,
    handleDuplicateEntry,
    handleAcceptSuggestionWithQualityGate,
    handleDismissSuggestion,
    handlePauseTimer,
    handleResumeTimer,
    handleStopTimer,
    isGrouped,
    handleAddAndFocus,
    handleResolveConflict,
    handleConfirmRetryAmbiguousCreation,
    handleRetryFailedSync,
    shouldShowQualityGateColumn,
    handleApplyQualityGateQuickFix,
    handleApproveQualityGateOverride,
    handleOpenConflictResolution,
    handleConsumeAutoOpenTaskRow,
  ])

  const columns = useMemo(
    () =>
      createTimeEntriesColumns({
        ...baseColumnOptions,
        editingRows: EMPTY_EDITING_ROWS,
        tempData: EMPTY_TEMP_DATA,
        compact,
      }),

    [compact, shouldShowQualityGateColumn],
  )

  const handleRowClick = useCallback((row: SuggestionRow) => {
    setFocusedRowId(row.id)
  }, [])

  const handleRowDoubleClick = useCallback(
    (row: SuggestionRow) => {
      setFocusedRowId(row.id)
      setEditingRows((prev) => {
        if (prev[row.id]) return prev
        return {
          ...prev,
          [row.id]: true,
        }
      })
    },
    [setEditingRows],
  )

  const keyDownStateRef = useRef({
    taskLookupOpen,
    editingRows,
    focusedRowId,
    daysInRange,
    handleSaveRowsBatch: handleSaveRowsBatchWithQualityGate,
    handleCancelEdit,
    handleDeleteEntry: handleDeleteEntryWithQualityGate,
    handleAddAndFocus,
  })
  keyDownStateRef.current = {
    taskLookupOpen,
    editingRows,
    focusedRowId,
    daysInRange,
    handleSaveRowsBatch: handleSaveRowsBatchWithQualityGate,
    handleCancelEdit,
    handleDeleteEntry: handleDeleteEntryWithQualityGate,
    handleAddAndFocus,
  }

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const state = keyDownStateRef.current
      if (state.taskLookupOpen) return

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
        const editingIds = Object.keys(state.editingRows).filter(
          (id) => state.editingRows[id],
        )
        if (editingIds.length === 0) return

        event.preventDefault()

        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }

        void state.handleSaveRowsBatch(editingIds)

        return
      }

      if (
        (event.key === 'z' || event.key === 'Z') &&
        (event.ctrlKey || event.metaKey) &&
        !event.shiftKey
      ) {
        const editingIds = Object.keys(state.editingRows).filter(
          (id) => state.editingRows[id],
        )
        if (editingIds.length === 0) return

        event.preventDefault()

        for (const id of editingIds) {
          void state.handleCancelEdit(id)
        }

        return
      }

      if (isEditable || event.ctrlKey || event.metaKey || event.altKey) return

      if (event.key === 'Escape' && state.focusedRowId) {
        setFocusedRowId(null)
        return
      }

      if (event.key === 'Delete' && state.focusedRowId) {
        event.preventDefault()
        void state.handleDeleteEntry(state.focusedRowId)
        setFocusedRowId(null)
        return
      }

      if (event.key === 'n' || event.key === 'N') {
        const today = new Date()
        const targetDay =
          state.daysInRange.find((d) => isSameDay(d, today)) ||
          state.daysInRange[0]
        if (!targetDay) return

        event.preventDefault()
        state.handleAddAndFocus(targetDay)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const focusedDayKey = focusedRowId
    ? entryIdToDayKey.get(focusedRowId)
    : undefined
  const autoOpenDayKey = autoOpenTaskRowId
    ? entryIdToDayKey.get(autoOpenTaskRowId)
    : undefined

  return (
    <div
      className={cn(
        'flex h-full flex-col gap-4',
        compact && 'gap-3 px-2',
        className,
      )}
    >
      {inRouterContext ? (
        <RoutedTimeEntriesHeader
          workspaceId={workspaceId}
          range={range}
          onRangeChange={handleRangeChange}
          isSyncing={isSyncing}
          isPulling={isPulling}
          isPushing={isPushing}
          syncResult={syncResult}
          syncErrorMessage={syncErrorMessage}
          isGrouped={isGrouped}
          onToggleGrouped={setIsGrouped}
          hasActiveQualityGate={hasAnyActiveBlueprint}
          compact={compact}
        />
      ) : (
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
          hasActiveQualityGate={hasAnyActiveBlueprint}
          compact={compact}
        />
      )}

      {isLoading ? (
        <TimeEntriesSkeleton />
      ) : (
        <div className={cn('flex flex-col gap-6', compact && 'gap-3')}>
          {daysInRange.slice(0, revealedDayCount).map((day) => {
            const dayKey = getLocalDayKey(day)
            const dayEntries = entriesByDay[dayKey]
              ? entriesByDay[dayKey]
              : EMPTY_ENTRIES
            const dayDrafts = draftsByDay[dayKey]
              ? draftsByDay[dayKey]
              : EMPTY_DRAFTS
            const dayEditingRows = editingRowsByDay[dayKey]
              ? editingRowsByDay[dayKey]
              : EMPTY_EDITING_ROWS
            const dayTempData = tempDataByDay[dayKey]
              ? tempDataByDay[dayKey]
              : EMPTY_TEMP_DATA
            const dayExpandedRows = expandedRowsByDay[dayKey]
              ? expandedRowsByDay[dayKey]
              : EMPTY_EXPANDED_ROWS
            const dayFocusedRowId =
              focusedDayKey === dayKey ? focusedRowId : null
            const dayAutoOpenTaskRowId =
              autoOpenDayKey === dayKey ? autoOpenTaskRowId : null
            const dayQualityGate = dayQualityGateByDayKey[dayKey]

            return (
              <TimeEntriesDaySection
                key={dayKey}
                day={day}
                entries={dayEntries}
                draftEntries={dayDrafts}
                editingRows={dayEditingRows}
                tempData={dayTempData}
                expandedRows={dayExpandedRows}
                autoOpenTaskRowId={dayAutoOpenTaskRowId}
                baseColumnOptions={baseColumnOptions}
                columns={columns}
                onExpandedChange={handleExpandedChange}
                isGrouped={isGrouped}
                isPulling={isPulling}
                compact={compact}
                onAcceptAllSuggestions={
                  handleAcceptAllSuggestionsWithQualityGate
                }
                onDismissAllSuggestions={handleDismissAllSuggestions}
                onAddNewEntry={handleAddAndFocus}
                onRowClick={handleRowClick}
                onRowDoubleClick={handleRowDoubleClick}
                focusedRowId={dayFocusedRowId}
                qualityGateDayEvaluation={dayQualityGate}
                onAutoFixDayQualityGate={handleAutoFixDayQualityGate}
              />
            )
          })}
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
            const pureTaskId = extractPureTaskId(
              task.sourceId ? task.sourceId : task.id,
            )

            setTempData((prev) => ({
              ...prev,
              [rowBeingEdited]: {
                ...prev[rowBeingEdited],
                task: { id: pureTaskId },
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
            void handleAcceptSuggestionWithQualityGate(
              pendingOverlapResolution.row,
              token,
            )
          }}
          onCancel={() => setPendingOverlapResolution(null)}
        />
      )}
    </div>
  )
}
