import {
  isValidTimeEntryCorrelationCode,
  QUALITY_GATE_BLOCKED_ERROR_KEY,
  type QualityGateEntryEvaluation,
  type QualityGateOverrideReceipt,
  type QualityGateQuickFix,
} from '@rastrokit/application'
import type { ConfiguredFieldMapping } from '@rastrokit/sdk'
import { ColumnDef, Row as TanStackRow } from '@tanstack/react-table'
import { format, isValid, parseISO } from 'date-fns'
import {
  ChevronDown,
  ChevronRight,
  CircleDashed,
  MessageSquareDiff,
  Pause,
  Plus,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import React from 'react'
import { useDebounce } from 'use-debounce'

import { DataSourceLogo } from '@/components/datasource-logo'
import { TaskPopover } from '@/components/task-popover'
import { TimerDisplay } from '@/components/time-bar/timer-display'
import { useActiveTimer } from '@/components/time-bar/useActiveTimer'
import { TimeEntryInputs } from '@/components/time-entry-inputs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { LazyTooltip } from '@/components/ui/tooltip'
import { resolveEntityMapping } from '@/hooks/use-field-mappings'
import { cn } from '@/lib/utils'
import { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import {
  AddonSourceInfo,
  SyncTimeEntryRxDBDTO,
} from '@/local-db/schemas/time-entries-sync-schema'
import { TimeEntryRowActions } from '@/pages/time-entries/components/time-entry-row-actions'
import {
  decimalToHMS,
  extractPureTaskId,
  getActivityIcon,
  hasNoTask,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'

import { QualityGateFindingPopover } from './quality-gate-finding-popover'
import { SyncStatusCell } from './sync-status-cell'
import {
  useTimeEntriesColumnsActions,
  useTimeEntriesColumnsSelector,
} from './time-entries-columns-context'

export interface CreateColumnsOptions {
  activities: SyncMetadataItem[]
  activitiesByConnection?: Record<string, SyncMetadataItem[]>
  tasksById?: Record<string, SyncTaskRxDBDTO>
  mappings?: Record<string, ConfiguredFieldMapping>
  editingRows: Record<string, boolean>

  getRowData: (id: string) => Partial<SyncTimeEntryRxDBDTO> | undefined
  setEditingRows: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  setTempData: React.Dispatch<
    React.SetStateAction<Record<string, Partial<SyncTimeEntryRxDBDTO>>>
  >
  setRowBeingEdited: (id: string | null) => void
  setTaskLookupOpen: (open: boolean) => void
  tempData?: Record<string, Partial<SyncTimeEntryRxDBDTO>>
  onSaveRow: (id: string) => void
  onDirectUpdateRow?: (
    id: string,
    updates: Partial<SyncTimeEntryRxDBDTO>,
  ) => void
  onCancelEdit: (id: string) => void
  onDeleteRow: (id: string) => void
  onDuplicateRow: (row: SuggestionRow) => void
  onAcceptSuggestion: (row: SuggestionRow) => void
  onDismissSuggestion: (id: string) => void
  onTimeChangeDirect?: (
    id: string,
    updates: Partial<SyncTimeEntryRxDBDTO>,
  ) => void
  onPauseTimer?: (row: SuggestionRow) => void
  onResumeTimer?: (row: SuggestionRow) => void
  onStopTimer?: (row: SuggestionRow) => void
  isGrouped?: boolean
  onAddNewEntry?: (day: Date, parentTask?: { id: string }) => void
  onResolveConflict?: (
    rowId: string,
    resolution: 'local' | 'remote',
  ) => Promise<void> | void
  onOpenConflict?: (row: SuggestionRow) => void
  onConfirmRetryAmbiguousCreation?: (rowId: string) => Promise<void> | void
  onRetrySync?: (rowId: string) => Promise<void> | void
  showQualityGateColumn?: boolean
  qualityGateByEntryId?: Readonly<Record<string, QualityGateEntryEvaluation>>
  onApplyQualityGateQuickFix?: (
    row: SuggestionRow,
    fix: QualityGateQuickFix,
  ) => Promise<void> | void
  onApproveQualityGateOverride?: (
    receipt: QualityGateOverrideReceipt,
  ) => Promise<void> | void
  autoOpenTaskRowId?: string | null
  onConsumeAutoOpenTaskRow?: (rowId: string) => void
  onFocusRow?: (rowId: string) => void
  compact?: boolean
}

function MasterGroupTotalTimeCell({ subRows }: { subRows?: SuggestionRow[] }) {
  const liveActiveSeconds = useActiveTimer()

  const totalHMS = React.useMemo(() => {
    let totalSeconds = 0
    for (const child of subRows || []) {
      if (child.isSuggestion) continue
      if (child.timeStatus === 'running') {
        totalSeconds += liveActiveSeconds
      } else {
        const baseSeconds = Math.round((child.timeSpent || 0) * 3600)
        totalSeconds += baseSeconds
      }
    }
    return decimalToHMS(totalSeconds / 3600)
  }, [subRows, liveActiveSeconds])

  return (
    <div className="flex items-center justify-end px-2">
      <span className="text-foreground/80 font-mono text-xs font-semibold tabular-nums">
        {totalHMS}
      </span>
    </div>
  )
}

function AudioWavePlayingIndicator() {
  return (
    <div
      className="flex items-center gap-[2.5px] px-1"
      title="Em gravação / Ao vivo"
    >
      <span className="bg-primary h-3 w-1 animate-pulse rounded-full" />
      <span className="bg-primary h-4.5 w-1 animate-bounce rounded-full [animation-delay:0.15s]" />
      <span className="bg-primary h-2 w-1 animate-bounce rounded-full [animation-delay:0.3s]" />
      <span className="bg-primary h-3.5 w-1 animate-pulse rounded-full [animation-delay:0.45s]" />
    </div>
  )
}

/**
 * Wrapper that renders TimerDisplay inside the table cell for a running entry.
 * Uses IPC timer:tick from the main process for precision, same as the widget/bar.
 */
interface RunningTimerCellWrapperProps {
  initialSeconds?: number
  compact?: boolean
}

function RunningTimerCellWrapper({
  initialSeconds = 0,
  compact = false,
}: RunningTimerCellWrapperProps) {
  return (
    <div
      className={cn(
        'text-primary bg-primary/10 border-primary/30 animate-in fade-in flex items-center gap-1.5 rounded-md border font-mono text-xs font-bold shadow-xs',
        compact ? 'px-2 py-0.5' : 'px-2.5 py-1',
      )}
    >
      <span className="relative flex h-2 w-2">
        <span className="bg-primary absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" />
        <span className="bg-primary relative inline-flex h-2 w-2 rounded-full" />
      </span>
      <TimerDisplay
        status="running"
        initialValue={initialSeconds}
        className="text-xs font-bold"
      />
    </div>
  )
}

function toHHMM(iso?: string): string {
  if (!iso) return ''
  const parsed = parseISO(iso)
  if (!isValid(parsed)) return ''
  return format(parsed, 'HH:mm')
}

interface MemoizedCommentInputProps {
  initialValue: string
  onChange: (val: string) => void
}

const MemoizedCommentInput = React.memo(
  ({ initialValue, onChange }: MemoizedCommentInputProps) => {
    const [localValue, setLocalValue] = React.useState(initialValue)
    const isFocusedRef = React.useRef(false)
    const latestValueRef = React.useRef(initialValue)
    latestValueRef.current = localValue
    const onChangeRef = React.useRef(onChange)
    onChangeRef.current = onChange

    React.useEffect(() => {
      if (isFocusedRef.current) return
      setLocalValue(initialValue)
    }, [initialValue])

    const [debouncedValue] = useDebounce(localValue, 300)

    React.useEffect(() => {
      if (!isFocusedRef.current) return
      if (debouncedValue === initialValue) return
      onChangeRef.current(debouncedValue)
    }, [debouncedValue, initialValue])

    const commitChange = React.useCallback(() => {
      if (latestValueRef.current === initialValue) return
      onChangeRef.current(latestValueRef.current)
    }, [initialValue])

    return (
      <Input
        data-testid="time-entry-comment-input"
        value={localValue}
        placeholder="Adicionar comentário..."
        className="border-primary/40 h-7 w-full min-w-0 text-xs focus-visible:ring-1"
        onFocus={() => {
          isFocusedRef.current = true
        }}
        onChange={(e) => {
          setLocalValue(e.target.value)
        }}
        onBlur={() => {
          isFocusedRef.current = false
          commitChange()
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          commitChange()
          e.currentTarget.blur()
        }}
      />
    )
  },
)
MemoizedCommentInput.displayName = 'MemoizedCommentInput'

const getRowKey = (row: SuggestionRow): string => row.id

function resolveRowTempData(
  rowKey: string,
  originalId: string,
  tempData?: Record<string, Partial<SyncTimeEntryRxDBDTO>>,
  getRowData?: (id: string) => Partial<SyncTimeEntryRxDBDTO> | undefined,
): Partial<SyncTimeEntryRxDBDTO> {
  if (getRowData) {
    const fromRefKey = getRowData(rowKey)
    if (fromRefKey && Object.keys(fromRefKey).length > 0) return fromRefKey
    const fromRefId = getRowData(originalId)
    if (fromRefId && Object.keys(fromRefId).length > 0) return fromRefId
  }
  if (tempData) {
    const fromStateKey = tempData[rowKey]
    if (fromStateKey && Object.keys(fromStateKey).length > 0)
      return fromStateKey
    const fromStateId = tempData[originalId]
    if (fromStateId && Object.keys(fromStateId).length > 0) return fromStateId
  }
  return {}
}

function SuggestionSquareBadge({ source }: { source?: AddonSourceInfo }) {
  const displayName = source?.name || source?.pluginId || 'Addon'
  const sourceHandle = `@${displayName.toLowerCase().replace(/\s+/g, '')}`
  const iconUrl = source?.imageUrl

  return (
    <LazyTooltip
      side="right"
      contentClassName="text-xs"
      content={
        <>
          <p className="font-semibold">{displayName}</p>
          <p className="text-muted-foreground font-mono text-[11px]">
            Sugestão gerada por {sourceHandle}
          </p>
        </>
      }
    >
      <div
        className="border-border/70 bg-background/80 text-foreground hover:bg-muted/70 flex h-5 w-5 shrink-0 cursor-help items-center justify-center rounded-md border shadow-2xs transition-all"
        data-testid="suggestion-source-badge"
      >
        {iconUrl ? (
          <img
            src={iconUrl}
            alt={displayName}
            className="h-3.5 w-3.5 rounded-xs object-cover"
          />
        ) : (
          <Sparkles className="text-primary h-3 w-3" />
        )}
      </div>
    </LazyTooltip>
  )
}

function ExpandCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const isGrouped = useTimeEntriesColumnsSelector(
    (options) => options.isGrouped !== false,
  )
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const onAddNewEntry = useTimeEntriesColumnsSelector(
    (options) => options.onAddNewEntry,
  )

  const handleQuickAddSameTask = (event: React.MouseEvent) => {
    event.stopPropagation()

    if (!onAddNewEntry) return

    const day = row.original.startDate
      ? parseISO(row.original.startDate)
      : new Date()
    const parentTask =
      row.original.task?.id && !hasNoTask(row.original)
        ? { id: row.original.task.id }
        : undefined

    onAddNewEntry(day, parentTask)
  }

  const quickAddButton = onAddNewEntry ? (
    <button
      type="button"
      data-testid="time-entry-row-add-same-task"
      onClick={handleQuickAddSameTask}
      aria-label="Adicionar outra entrada de tempo nesta tarefa"
      title="Adicionar outra entrada de tempo nesta tarefa"
      className={cn(
        'border-border/60 bg-background text-muted-foreground hover:border-primary hover:text-primary flex items-center justify-center rounded-sm border opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100',
        compact ? 'size-4' : 'size-5',
      )}
    >
      <Plus className={compact ? 'size-2.5' : 'size-3'} />
    </button>
  ) : null

  if (row.original.isSuggestion || row.original.timeStatus === 'suggestion') {
    return (
      <div
        className={cn(
          'flex items-center justify-start',
          compact ? 'pl-[18px]' : 'pl-[21px]',
        )}
      >
        <SuggestionSquareBadge source={row.original.addonSource} />
      </div>
    )
  }

  const isRunning = row.original.timeStatus === 'running'
  const isPaused = row.original.timeStatus === 'paused'

  if (row.depth > 0) {
    if (isRunning) {
      return (
        <div className="flex h-5 w-5 items-center justify-center pl-1 text-emerald-500">
          <span className="relative flex h-2 w-2">
            <span className="bg-primary absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" />
            <span className="bg-primary relative inline-flex h-2 w-2 rounded-full" />
          </span>
        </div>
      )
    }

    if (isPaused) {
      return (
        <div className="flex h-5 w-5 items-center justify-center pl-1 text-amber-500">
          <Pause className="h-3 w-3 fill-current" />
        </div>
      )
    }

    return null
  }

  const isGroupMaster =
    (row.original.subRows?.length ?? 0) > 1 && !row.getParentRow()

  if (!isGroupMaster) {
    if (!isGrouped) {
      return (
        <div className="flex items-center justify-start pl-1">
          {quickAddButton}
        </div>
      )
    }

    return (
      <div
        className={cn(
          'flex items-center justify-start gap-1',
          compact ? 'pl-[10px]' : 'pl-[12px]',
        )}
      >
        <Badge
          variant="outline"
          className="bg-muted/20 border-border/40 text-muted-foreground/70 flex h-4 min-w-[18px] items-center justify-center px-1 font-mono text-[10px]"
        >
          1
        </Badge>
        {quickAddButton}
      </div>
    )
  }

  const count = row.original.subRows?.length ?? 0

  return (
    <div className="flex items-center justify-start gap-1">
      <button
        type="button"
        data-testid="time-entry-group-toggle"
        onClick={row.getToggleExpandedHandler()}
        className={cn(
          'hover:bg-muted/70 flex h-6 cursor-pointer items-center rounded-sm font-semibold transition-all select-none active:scale-95',
          compact ? 'gap-1.5 px-0.5 text-xs' : 'gap-1 px-1 text-xs',
        )}
        title={row.getIsExpanded() ? 'Recolher grupo' : 'Expandir grupo'}
      >
        {row.getIsExpanded() ? (
          <ChevronDown
            className={cn(
              'text-foreground/80 shrink-0',
              compact ? 'h-3 w-3' : 'h-3.5 w-3.5',
            )}
          />
        ) : (
          <ChevronRight
            className={cn(
              'text-foreground/80 shrink-0',
              compact ? 'h-3 w-3' : 'h-3.5 w-3.5',
            )}
          />
        )}
        <Badge
          variant="outline"
          className="bg-muted/40 border-border/60 text-foreground flex h-4 min-w-[18px] items-center justify-center px-1 font-mono text-[10px] font-bold"
        >
          {count || 1}
        </Badge>
      </button>
      {quickAddButton}
    </div>
  )
}

function TaskCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()

  const isSuggestionRow =
    Boolean(original.isSuggestion) || original.timeStatus === 'suggestion'

  const isRowEditingFlag = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const isAutoOpenTarget = useTimeEntriesColumnsSelector((options) =>
    Boolean(
      options.autoOpenTaskRowId &&
      (options.autoOpenTaskRowId === rowKey ||
        options.autoOpenTaskRowId === original.id),
    ),
  )
  const rowTempEntry = useTimeEntriesColumnsSelector(
    (options) => options.tempData?.[rowKey] ?? options.tempData?.[original.id],
  )
  const activities = useTimeEntriesColumnsSelector(
    (options) => options.activities,
  )
  const activitiesByConnection = useTimeEntriesColumnsSelector(
    (options) => options.activitiesByConnection,
  )
  const tasksById = useTimeEntriesColumnsSelector(
    (options) => options.tasksById,
  )
  const mappings = useTimeEntriesColumnsSelector((options) => options.mappings)
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const {
    getRowData,
    setEditingRows,
    setTempData,
    onConsumeAutoOpenTaskRow,
    onFocusRow,
  } = useTimeEntriesColumnsActions()

  const isEditing = !isGroupMaster && (isSuggestionRow || isRowEditingFlag)
  const [isTaskPopoverOpen, setIsTaskPopoverOpen] = React.useState(false)
  const prevEditingRef = React.useRef(isEditing)

  React.useEffect(() => {
    if (prevEditingRef.current && !isEditing) {
      setIsTaskPopoverOpen(false)
    }

    prevEditingRef.current = isEditing
  }, [isEditing])

  React.useEffect(() => {
    if (!isAutoOpenTarget || !isEditing) return

    setIsTaskPopoverOpen(true)
    onConsumeAutoOpenTaskRow?.(original.id)
  }, [isAutoOpenTarget, isEditing, onConsumeAutoOpenTaskRow, original.id])

  const focusRowCommentInput = React.useCallback(() => {
    if (typeof window === 'undefined') return

    window.requestAnimationFrame(() => {
      const commentInput = document.querySelector<HTMLInputElement>(
        `tr[data-entry-id="${original.id}"] input[data-testid="time-entry-comment-input"]`,
      )
      commentInput?.focus()
    })
  }, [original.id])

  const effectivePopoverOpen = isTaskPopoverOpen || isAutoOpenTarget

  const data = rowTempEntry
    ? rowTempEntry
    : resolveRowTempData(rowKey, original.id, undefined, getRowData)

  const mergedRow = { ...original, ...data }

  const rawTaskId = mergedRow.task?.id ?? ''
  const cleanId = extractPureTaskId(rawTaskId)
  const currentTaskId = cleanId ? `#${cleanId}` : ''

  const updateField = (updates: Partial<SyncTimeEntryRxDBDTO>) => {
    setTempData((p) => ({
      ...p,
      [rowKey]: {
        ...p[rowKey],
        ...updates,
      },
      [original.id]: {
        ...p[original.id],
        ...updates,
      },
    }))
  }

  const rowConnId =
    mergedRow.connectionInstanceId || original.connectionInstanceId
  const taskLookupKey =
    rowConnId && cleanId ? `${rowConnId}::${cleanId}` : undefined

  const taskTitle =
    mergedRow.taskData?.title ||
    (taskLookupKey && tasksById ? tasksById[taskLookupKey]?.title : '') ||
    ''

  const associatedTask =
    (taskLookupKey && tasksById ? tasksById[taskLookupKey] : undefined) ||
    mergedRow.taskData
  const trackerObj = associatedTask?.tracker
  const resolvedMappings = mappings ? mappings : {}
  const resolvedTracker = resolveEntityMapping(
    trackerObj,
    'tracker',
    resolvedMappings,
  )
  const TrackerIconComponent = getActivityIcon(resolvedTracker.icon)

  const resolvedConnectionInstanceId =
    mergedRow.connectionInstanceId ||
    associatedTask?.connectionInstanceId ||
    original.connectionInstanceId

  const resolvedDataSourceId =
    mergedRow.dataSourceId ||
    associatedTask?.dataSourceId ||
    original.dataSourceId

  if (isEditing) {
    const isRemote = Boolean(
      (mergedRow.remoteId &&
        mergedRow.remoteId.trim() !== '' &&
        !mergedRow.remoteId.startsWith('local-')) ||
      mergedRow.syncStatus === 'synced',
    )
    const currentDescription = mergedRow.comments ?? ''
    const currentActivity = mergedRow.activity?.id ?? ''
    const currentConnectionId =
      mergedRow.connectionInstanceId || resolvedConnectionInstanceId || ''

    const hasSelectedTask = Boolean(cleanId && cleanId !== '')

    const connectionActivities =
      resolvedConnectionInstanceId && activitiesByConnection
        ? activitiesByConnection[resolvedConnectionInstanceId]
        : undefined

    let rowActivities: SyncMetadataItem[] = []
    if (connectionActivities) rowActivities = connectionActivities
    if (!resolvedConnectionInstanceId && activitiesByConnection) {
      const local = activitiesByConnection['']
      if (local) rowActivities = local
    }

    const formattedActivities = rowActivities.map((act) => ({
      id: act.id,
      name: act.name,
    }))

    const displayLabel = hasSelectedTask
      ? taskTitle
        ? `#${cleanId} - ${taskTitle}`
        : `#${cleanId}`
      : 'Selecionar'

    return (
      <div className="flex w-full justify-start pl-1">
        <TaskPopover
          open={effectivePopoverOpen}
          onOpenChange={setIsTaskPopoverOpen}
          side="bottom"
          align="start"
          hideDetails
          isRemote={isRemote}
          taskId={currentTaskId}
          onSelectReference={(taskId, connectionInstanceId, context) => {
            let dataSourceId = context.dataSourceId
            if (!dataSourceId) dataSourceId = resolvedDataSourceId

            let remoteConnectionId: string | undefined
            if (connectionInstanceId) remoteConnectionId = connectionInstanceId
            if (!remoteConnectionId)
              remoteConnectionId = resolvedConnectionInstanceId

            updateField({
              task: { id: taskId },
              taskData: undefined,
              connectionInstanceId: remoteConnectionId,
              dataSourceId,
            })
            focusRowCommentInput()
          }}
          onTaskIdChange={(id) => {
            const clean = extractPureTaskId(id)
            if (isRemote && !clean) return

            if (!clean) {
              updateField({
                task: { id: '' },
                taskData: undefined,
                connectionInstanceId: undefined,
                dataSourceId: undefined,
                activity: { id: '', name: '' },
              })
              return
            }

            // Busca a tarefa em todo o mapa indexado de tasksByIdentity (procura por chave ou iterando tarefas operacionais)
            let matchedTask =
              rowConnId && clean && tasksById
                ? tasksById[`${rowConnId}::${clean}`]
                : undefined

            if (!matchedTask && tasksById) {
              for (const [key, t] of Object.entries(tasksById)) {
                if (
                  key.endsWith(`::${clean}`) ||
                  t.id === clean ||
                  t.sourceId === clean
                ) {
                  matchedTask = t
                  break
                }
              }
            }
            const nextConnectionId = matchedTask?.connectionInstanceId
            const previousConnectionId =
              mergedRow.connectionInstanceId ||
              associatedTask?.connectionInstanceId ||
              original.connectionInstanceId

            const sourceChanged = Boolean(
              previousConnectionId &&
              nextConnectionId &&
              previousConnectionId !== nextConnectionId,
            )

            const nextActivities =
              nextConnectionId &&
              activitiesByConnection &&
              activitiesByConnection[nextConnectionId]?.length
                ? activitiesByConnection[nextConnectionId]
                : activities

            const isCurrentActivityValid =
              !sourceChanged ||
              (Boolean(mergedRow.activity?.id) &&
                nextActivities.some((act) => act.id === mergedRow.activity?.id))

            const activityUpdate = isCurrentActivityValid
              ? {}
              : { activity: { id: '', name: '' } }

            updateField({
              task: { id: clean },
              ...(matchedTask
                ? {
                    taskData: matchedTask,
                    connectionInstanceId: matchedTask.connectionInstanceId,
                    dataSourceId: matchedTask.dataSourceId,
                  }
                : {}),
              ...activityUpdate,
            })
          }}
          description={currentDescription}
          onDescriptionChange={(val) => updateField({ comments: val })}
          selectedActivity={currentActivity}
          onActivityChange={(val) => {
            if (!val) {
              if (isRemote) return
              updateField({ activity: { id: '', name: '' } })
              return
            }

            const foundActivity = rowActivities.find((a) => a.id === val)
            let activityName: string | undefined = undefined

            if (foundActivity) activityName = foundActivity.name

            updateField({ activity: { id: val, name: activityName } })
          }}
          selectedConnectionId={currentConnectionId}
          onConnectionChange={(val) => {
            const previousConnectionId =
              currentConnectionId ||
              mergedRow.connectionInstanceId ||
              original.connectionInstanceId
            const nextConnectionId = val

            const sourceChanged = Boolean(
              previousConnectionId &&
              nextConnectionId &&
              previousConnectionId !== nextConnectionId,
            )

            const nextActivities =
              nextConnectionId &&
              activitiesByConnection &&
              activitiesByConnection[nextConnectionId]?.length
                ? activitiesByConnection[nextConnectionId]
                : activities

            const isCurrentActivityValid =
              !sourceChanged ||
              (Boolean(mergedRow.activity?.id) &&
                nextActivities.some((act) => act.id === mergedRow.activity?.id))

            const activityUpdate = isCurrentActivityValid
              ? {}
              : { activity: { id: '', name: '' } }

            updateField({
              connectionInstanceId: val,
              ...activityUpdate,
            })
          }}
          activities={formattedActivities}
          onSelectTask={(task) => {
            const resolvedTaskId = extractPureTaskId(task.sourceId || task.id)
            const nextConnectionId = task.connectionInstanceId
            const previousConnectionId =
              mergedRow.connectionInstanceId ||
              associatedTask?.connectionInstanceId ||
              original.connectionInstanceId

            const sourceChanged = Boolean(
              previousConnectionId &&
              nextConnectionId &&
              previousConnectionId !== nextConnectionId,
            )

            const nextActivities =
              nextConnectionId &&
              activitiesByConnection &&
              activitiesByConnection[nextConnectionId]?.length
                ? activitiesByConnection[nextConnectionId]
                : activities

            const isCurrentActivityValid =
              !sourceChanged ||
              (Boolean(mergedRow.activity?.id) &&
                nextActivities.some((act) => act.id === mergedRow.activity?.id))

            const activityUpdate = isCurrentActivityValid
              ? {}
              : { activity: { id: '', name: '' } }

            updateField({
              task: { id: resolvedTaskId },
              taskData: task,
              connectionInstanceId: task.connectionInstanceId,
              dataSourceId: task.dataSourceId,
              ...activityUpdate,
            })
            focusRowCommentInput()
          }}
          trigger={
            <Button
              data-testid="time-entry-task-popover-trigger"
              type="button"
              variant="outline"
              size="sm"
              title={
                hasSelectedTask
                  ? taskTitle
                    ? `#${cleanId} - ${taskTitle} (Clique para alterar)`
                    : `#${cleanId} (Clique para alterar)`
                  : 'Clique para selecionar uma tarefa'
              }
              className={cn(
                'bg-background flex items-center justify-between gap-1 px-2 font-medium shadow-2xs transition-all',
                compact ? 'h-6 text-[10px]' : 'h-7 text-xs',
                hasSelectedTask
                  ? 'border-primary/40 hover:border-primary w-full max-w-[340px] font-sans'
                  : 'border-primary/50 bg-primary/5 hover:bg-primary/10 text-primary w-auto max-w-[105px] shrink-0 border-dashed font-sans',
              )}
            >
              <div className="flex min-w-0 items-center gap-1 truncate">
                {hasSelectedTask ? (
                  <>
                    <DataSourceLogo
                      connectionInstanceId={currentConnectionId}
                      className="h-3.5 w-3.5 shrink-0 rounded-xs"
                      fallback={
                        <MessageSquareDiff className="text-primary h-3.5 w-3.5 shrink-0" />
                      }
                    />
                    {TrackerIconComponent && (
                      <TrackerIconComponent
                        size={12}
                        className="shrink-0"
                        style={{ color: resolvedTracker.badgeColor }}
                      />
                    )}
                  </>
                ) : (
                  <Plus
                    className={cn(
                      'text-primary shrink-0',
                      compact ? 'h-2.5 w-2.5' : 'h-3 w-3',
                    )}
                  />
                )}
                <span className="truncate">{displayLabel}</span>
              </div>
            </Button>
          }
        />
      </div>
    )
  }

  if (isGroupMaster) {
    if (!cleanId) {
      return (
        <div className="flex w-full justify-start pl-1">
          <span className="text-muted-foreground/80 border-border/70 inline-flex items-center gap-1 rounded-sm border border-dashed px-2 py-0.5 font-sans text-[11px] font-medium">
            Sem tarefa
          </span>
        </div>
      )
    }

    return (
      <div className="flex w-full justify-start pl-1">
        <LazyTooltip
          side="right"
          contentClassName="max-w-[320px]"
          content={
            <>
              <p className="font-mono text-xs font-bold">{`#${cleanId}`}</p>
              {taskTitle && (
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {taskTitle}
                </p>
              )}
            </>
          }
        >
          <div className="border-border/60 bg-secondary/70 hover:bg-secondary inline-flex max-w-[340px] cursor-help items-center gap-1.5 truncate rounded-md border px-2 py-0.5 text-[11px] font-medium shadow-2xs transition-colors">
            <DataSourceLogo
              connectionInstanceId={resolvedConnectionInstanceId}
              dataSourceId={resolvedDataSourceId}
              className="h-3.5 w-3.5 shrink-0 rounded-xs"
            />
            {TrackerIconComponent && (
              <TrackerIconComponent
                size={12}
                className="shrink-0"
                style={{ color: resolvedTracker.badgeColor }}
              />
            )}
            <span className="shrink-0 font-mono font-bold">{`#${cleanId}`}</span>
            {taskTitle && (
              <>
                <span className="text-muted-foreground/50 shrink-0 font-mono">
                  -
                </span>
                <span className="text-muted-foreground truncate font-sans text-[11px] font-normal">
                  {taskTitle}
                </span>
              </>
            )}
          </div>
        </LazyTooltip>
      </div>
    )
  }

  // Se a linha (sublinha ou isolada) não tem tarefa definida, exibe botão unificado "Selecionar" que já abre o popover em 1 clique
  if (!cleanId) {
    return (
      <div className="flex w-full justify-start pl-1">
        <button
          type="button"
          data-testid="time-entry-task-select-btn"
          title="Clique para selecionar uma tarefa"
          onClick={(event) => {
            event.stopPropagation()
            onFocusRow?.(original.id)
            setIsTaskPopoverOpen(true)
            setEditingRows((prev) => ({ ...prev, [rowKey]: true }))
          }}
          className="hover:border-primary text-muted-foreground hover:text-primary bg-muted/20 hover:bg-primary/10 border-muted-foreground/40 inline-flex h-6 cursor-pointer items-center gap-1 rounded-sm border border-dashed px-2 font-sans text-[11px] font-medium transition-all"
        >
          <Plus className="h-3 w-3" />
          <span>Selecionar</span>
        </button>
      </div>
    )
  }

  // Em modo agrupado, sublinhas que já possuem tarefa definida pelo grupo não exibem o ticket repetido
  if (row.depth > 0) {
    return null
  }

  return (
    <div className="flex w-full justify-start pl-1">
      <LazyTooltip
        side="right"
        contentClassName="max-w-[320px]"
        content={
          <>
            <p className="font-mono text-xs font-bold">{`#${cleanId}`}</p>
            {taskTitle && (
              <p className="text-muted-foreground mt-0.5 text-xs">
                {taskTitle}
              </p>
            )}
            <p className="text-primary/80 mt-1 text-[10px] font-medium">
              Clique para alterar tarefa
            </p>
          </>
        }
      >
        <button
          type="button"
          data-testid="time-entry-task-badge-btn"
          onClick={(event) => {
            event.stopPropagation()
            onFocusRow?.(original.id)
            setIsTaskPopoverOpen(true)
            setEditingRows((prev) => ({ ...prev, [rowKey]: true }))
          }}
          className="group/task border-border/60 bg-secondary/70 text-foreground hover:border-primary/50 hover:bg-primary/10 hover:ring-primary/20 focus-visible:ring-ring/50 inline-flex max-w-[340px] cursor-pointer items-center gap-1.5 truncate rounded-md border px-2 py-0.5 text-left text-[11px] font-medium shadow-2xs transition-all duration-150 outline-none hover:ring-2 focus-visible:ring-2 active:scale-[0.98]"
        >
          <DataSourceLogo
            connectionInstanceId={resolvedConnectionInstanceId}
            dataSourceId={resolvedDataSourceId}
            className="h-3.5 w-3.5 shrink-0 rounded-xs"
          />
          {TrackerIconComponent && (
            <TrackerIconComponent
              size={12}
              className="shrink-0"
              style={{ color: resolvedTracker.badgeColor }}
            />
          )}
          <span className="group-hover/task:text-primary shrink-0 font-mono font-bold transition-colors">{`#${cleanId}`}</span>
          {taskTitle && (
            <>
              <span className="text-muted-foreground/50 shrink-0 font-mono">
                -
              </span>
              <span className="text-muted-foreground group-hover/task:text-foreground/85 truncate font-sans text-[11px] font-normal transition-colors">
                {taskTitle}
              </span>
            </>
          )}
        </button>
      </LazyTooltip>
    </div>
  )
}

function SyncStatusTableCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const isRowEditing = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const qualityGateEvaluation = useTimeEntriesColumnsSelector((options) =>
    options.qualityGateByEntryId
      ? options.qualityGateByEntryId[original.id]
      : undefined,
  )
  const {
    onResolveConflict,
    onOpenConflict,
    onConfirmRetryAmbiguousCreation,
    onRetrySync,
  } = useTimeEntriesColumnsActions()

  return (
    <SyncStatusCell
      original={original}
      isGroupMaster={isGroupMaster}
      onResolveConflict={onResolveConflict}
      onOpenConflict={onOpenConflict}
      onConfirmRetryAmbiguousCreation={onConfirmRetryAmbiguousCreation}
      onRetrySync={onRetrySync}
      qualityGateEvaluation={qualityGateEvaluation}
      isEditing={isRowEditing}
      compact={compact}
    />
  )
}

function QualityGateTableCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const qualityGateEvaluation = useTimeEntriesColumnsSelector((options) =>
    options.qualityGateByEntryId
      ? options.qualityGateByEntryId[original.id]
      : undefined,
  )
  const {
    onRetrySync,
    onApplyQualityGateQuickFix,
    onApproveQualityGateOverride,
  } = useTimeEntriesColumnsActions()

  const handleApplyQuickFix = React.useCallback(
    async (entryId: string, fix: QualityGateQuickFix) => {
      if (!onApplyQualityGateQuickFix) return
      if (entryId !== original.id) return
      await onApplyQualityGateQuickFix(original, fix)
    },
    [onApplyQualityGateQuickFix, original],
  )

  if (isGroupMaster) {
    return (
      <div className="text-muted-foreground/40 flex justify-center font-mono text-xs select-none">
        —
      </div>
    )
  }

  const isQualityGateSyncError =
    original.syncStatus === 'error' &&
    original.syncFailure?.messageKey === QUALITY_GATE_BLOCKED_ERROR_KEY
  const isSuggestionRow =
    Boolean(original.isSuggestion) || original.timeStatus === 'suggestion'
  const isActiveTimerRow =
    original.timeStatus === 'running' || original.timeStatus === 'paused'
  const isSkippedEvaluation =
    isSuggestionRow ||
    isActiveTimerRow ||
    qualityGateEvaluation?.status === 'skipped'

  if (isSkippedEvaluation && !isQualityGateSyncError) {
    const skippedTooltip = isSuggestionRow
      ? 'Avaliado pelas regras de qualidade ao aceitar a sugestão'
      : isActiveTimerRow
        ? 'Avaliado pelas regras de qualidade ao finalizar o timer'
        : 'Não avaliado pelas regras de qualidade'

    return (
      <div
        data-testid="quality-gate-cell-skipped"
        className="flex items-center justify-center"
      >
        <LazyTooltip
          side="top"
          contentClassName="text-xs"
          content={<p className="text-[11px] font-medium">{skippedTooltip}</p>}
        >
          <span className="text-muted-foreground/45 flex cursor-help items-center justify-center font-mono text-xs select-none">
            —
          </span>
        </LazyTooltip>
      </div>
    )
  }

  const hasFindings =
    qualityGateEvaluation !== undefined &&
    qualityGateEvaluation.findings.length > 0
  const isBlocked =
    isQualityGateSyncError ||
    (qualityGateEvaluation !== undefined && qualityGateEvaluation.isPushBlocked)

  if (isBlocked || hasFindings) {
    return (
      <div
        data-testid={
          isBlocked ? 'quality-gate-cell-blocked' : 'quality-gate-cell-findings'
        }
        className="flex items-center justify-center"
      >
        <QualityGateFindingPopover
          evaluation={qualityGateEvaluation}
          entryId={original.id}
          fallbackBlockedMessage={
            isQualityGateSyncError && original.syncError
              ? original.syncError
              : undefined
          }
          compact={compact}
          onApplyQuickFix={
            onApplyQualityGateQuickFix ? handleApplyQuickFix : undefined
          }
          onApproveOverride={onApproveQualityGateOverride}
          onRetrySync={isQualityGateSyncError ? onRetrySync : undefined}
        />
      </div>
    )
  }

  if (
    qualityGateEvaluation !== undefined &&
    qualityGateEvaluation.status === 'pass'
  ) {
    return (
      <div
        data-testid="quality-gate-cell-pass"
        className="flex items-center justify-center"
      >
        <LazyTooltip
          side="top"
          contentClassName="text-xs"
          content={
            <p className="text-[11px] font-medium">
              Dentro das regras de qualidade
            </p>
          }
        >
          <span className="flex cursor-help items-center justify-center text-emerald-600/75 dark:text-emerald-400/75">
            <ShieldCheck className={compact ? 'size-3' : 'size-3.5'} />
          </span>
        </LazyTooltip>
      </div>
    )
  }

  return (
    <div className="text-muted-foreground/30 flex justify-center font-mono text-xs select-none">
      —
    </div>
  )
}

function ActivityCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()

  const isRowEditingFlag = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const rowTempEntry = useTimeEntriesColumnsSelector(
    (options) => options.tempData?.[rowKey] ?? options.tempData?.[original.id],
  )
  const activities = useTimeEntriesColumnsSelector(
    (options) => options.activities,
  )
  const activitiesByConnection = useTimeEntriesColumnsSelector(
    (options) => options.activitiesByConnection,
  )
  const tasksById = useTimeEntriesColumnsSelector(
    (options) => options.tasksById,
  )
  const mappings = useTimeEntriesColumnsSelector((options) => options.mappings)
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const { getRowData, setEditingRows, setTempData, onFocusRow } =
    useTimeEntriesColumnsActions()

  const [isSelectOpen, setIsSelectOpen] = React.useState(false)

  const resolvedMappings = mappings ? mappings : {}
  const isEditing =
    !isGroupMaster && (Boolean(original.isSuggestion) || isRowEditingFlag)

  const prevEditingRef = React.useRef(isEditing)

  React.useEffect(() => {
    if (prevEditingRef.current && !isEditing) {
      setIsSelectOpen(false)
    }

    prevEditingRef.current = isEditing
  }, [isEditing])

  const updateField = (updates: Partial<SyncTimeEntryRxDBDTO>) => {
    setTempData((p) => ({
      ...p,
      [rowKey]: {
        ...p[rowKey],
        ...updates,
      },
      [original.id]: {
        ...p[original.id],
        ...updates,
      },
    }))
  }

  if (isEditing) {
    const rowData = rowTempEntry
      ? rowTempEntry
      : resolveRowTempData(rowKey, original.id, undefined, getRowData)
    const mergedRow = { ...original, ...rowData }
    const isRemote = Boolean(
      (mergedRow.remoteId &&
        mergedRow.remoteId.trim() !== '' &&
        !mergedRow.remoteId.startsWith('local-')) ||
      mergedRow.syncStatus === 'synced',
    )
    const rawTaskId = mergedRow.task?.id
    const currentTaskId = extractPureTaskId(rawTaskId)
    const cellConnId =
      mergedRow.connectionInstanceId || original.connectionInstanceId
    const associatedTask =
      cellConnId && currentTaskId && tasksById
        ? tasksById[`${cellConnId}::${currentTaskId}`]
        : undefined

    const resolvedConnectionInstanceId =
      mergedRow.connectionInstanceId ||
      associatedTask?.connectionInstanceId ||
      original.connectionInstanceId

    // REGRA 1 & 2: Somente depois da tarefa escolhida pode escolher atividade
    const hasSelectedTask = Boolean(
      currentTaskId && currentTaskId.trim() !== '',
    )

    const connectionActivities =
      resolvedConnectionInstanceId && activitiesByConnection
        ? activitiesByConnection[resolvedConnectionInstanceId]
        : undefined

    const rowActivities = hasSelectedTask
      ? connectionActivities && connectionActivities.length > 0
        ? connectionActivities
        : activities
      : []

    // REGRA 3: Se já tiver escolhido uma atividade e trocou de fonte/tarefa,
    // ou se a atividade atual não pertence à nova conexão, resetar/invalidar
    const isCurrentActivityValid = Boolean(
      hasSelectedTask &&
      mergedRow.activity?.id &&
      rowActivities.some((a) => a.id === mergedRow.activity?.id),
    )

    const currentVal = isCurrentActivityValid
      ? (mergedRow.activity?.id ?? '')
      : ''

    const isSelectDisabled = !hasSelectedTask || rowActivities.length === 0
    const placeholderText = !hasSelectedTask
      ? compact
        ? 'Sem tarefa'
        : 'Selecione uma tarefa'
      : rowActivities.length === 0
        ? compact
          ? 'Nenhuma'
          : 'Sem atividade'
        : 'Selecione'

    if (!isSelectOpen) {
      const selectedActivityItem = currentVal
        ? rowActivities.find((a) => a.id === currentVal)
        : undefined
      const selectedResolved = selectedActivityItem
        ? resolveEntityMapping(
            selectedActivityItem,
            'activity',
            resolvedMappings,
          )
        : undefined
      const SelectedIcon = selectedResolved?.icon
        ? getActivityIcon(selectedResolved.icon)
        : undefined

      return (
        <button
          type="button"
          role="combobox"
          aria-controls={`activity-select-${rowKey}`}
          aria-expanded={false}
          disabled={isSelectDisabled}
          onClick={(event) => {
            event.stopPropagation()
            if (isSelectDisabled) return
            setIsSelectOpen(true)
          }}
          onKeyDown={(event) => {
            if (isSelectDisabled) return
            if (
              event.key === 'ArrowDown' ||
              event.key === 'Enter' ||
              event.key === ' '
            ) {
              event.preventDefault()
              setIsSelectOpen(true)
            }
          }}
          className={cn(
            'border-primary/40 text-foreground flex h-7 w-full max-w-full min-w-0 items-center justify-between gap-1.5 rounded-md border bg-transparent px-2 text-xs shadow-2xs transition-colors focus-visible:ring-1 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50',
            compact && 'px-1.5 text-[11px]',
          )}
        >
          <span className="flex min-w-0 items-center gap-1.5 truncate">
            {selectedActivityItem ? (
              <>
                {SelectedIcon && (
                  <SelectedIcon
                    size={12}
                    className="shrink-0"
                    style={{ color: selectedResolved?.badgeColor }}
                  />
                )}
                <span className="truncate">{selectedActivityItem.name}</span>
              </>
            ) : !isRemote && hasSelectedTask ? (
              <>
                <CircleDashed className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
                <span className="text-muted-foreground truncate italic">
                  {compact ? 'Nenhuma' : 'Sem atividade'}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground truncate">
                {placeholderText}
              </span>
            )}
          </span>
          <ChevronDown className="text-muted-foreground h-3.5 w-3.5 shrink-0 opacity-60" />
        </button>
      )
    }

    return (
      <Select
        open={isSelectOpen}
        onOpenChange={setIsSelectOpen}
        value={
          hasSelectedTask ? currentVal || (isRemote ? '' : '__NONE__') : ''
        }
        onValueChange={(val) => {
          if (val === '__NONE__') {
            if (isRemote) return
            updateField({ activity: { id: '', name: '' } })
            return
          }

          const foundActivity = rowActivities.find((a) => a.id === val)
          let activityName: string | undefined = undefined

          if (foundActivity) activityName = foundActivity.name

          updateField({ activity: { id: val, name: activityName } })
        }}
        disabled={isSelectDisabled}
      >
        <SelectTrigger
          className={cn(
            'border-primary/40 h-7 w-full max-w-full min-w-0 text-xs focus:ring-1',
            compact && 'px-1.5 text-[11px]',
          )}
        >
          <SelectValue placeholder={placeholderText} />
        </SelectTrigger>
        <SelectContent>
          {!isRemote && (
            <SelectItem
              value="__NONE__"
              className="text-muted-foreground text-xs italic"
            >
              <div className="flex items-center gap-1.5 truncate">
                <CircleDashed className="text-muted-foreground h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  {compact ? 'Nenhuma' : 'Sem atividade'}
                </span>
              </div>
            </SelectItem>
          )}
          {rowActivities.map((a) => {
            const resolved = resolveEntityMapping(
              a,
              'activity',
              resolvedMappings,
            )
            const SelectIcon = resolved.icon
              ? getActivityIcon(resolved.icon)
              : undefined

            return (
              <SelectItem key={a.id} value={a.id}>
                <div className="flex items-center gap-1.5">
                  {SelectIcon && (
                    <SelectIcon
                      size={12}
                      style={{ color: resolved.badgeColor }}
                    />
                  )}
                  <span>{a.name}</span>
                </div>
              </SelectItem>
            )
          })}
        </SelectContent>
      </Select>
    )
  }

  if (isGroupMaster && hasNoTask(original)) {
    return (
      <div className="text-muted-foreground/40 flex justify-start pl-2 font-mono text-xs select-none">
        —
      </div>
    )
  }

  if (isGroupMaster) {
    const uniqueActivityIds = Array.from(
      new Set(
        (original.subRows || []).length > 0
          ? (original.subRows || []).map((s) => s.activity?.id)
          : [original.activity?.id],
      ),
    ).filter(Boolean)

    const groupActivities = uniqueActivityIds
      .map((id) => {
        if (activitiesByConnection) {
          for (const acts of Object.values(activitiesByConnection)) {
            const found = acts.find((a) => a.id === id)
            if (found) return found
          }
        }

        return activities.find((a) => a.id === id)
      })
      .filter((a): a is SyncMetadataItem => Boolean(a))

    return (
      <div className="relative flex h-8 w-full min-w-0 items-center">
        <div className="relative h-6 w-full">
          {groupActivities.slice(0, 3).map((act, i) => {
            const resolved = resolveEntityMapping(
              act,
              'activity',
              resolvedMappings,
            )
            const IconComponent = resolved.icon
              ? getActivityIcon(resolved.icon)
              : undefined
            const badgeColor = resolved.badgeColor
            const backgroundColor = resolved.backgroundColor
            const textColor = resolved.textColor
            const isNeutral = !badgeColor

            return (
              <div
                key={act.id}
                className={cn(
                  'absolute flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium shadow-sm transition-all',
                  isNeutral && 'border-border/60 bg-secondary text-foreground',
                  i === 0 && 'top-0 left-0 z-3',
                  i === 1 && 'z-2 translate-x-2 translate-y-1',
                  i === 2 && 'z-1 translate-x-4 translate-y-2',
                )}
                style={
                  !isNeutral
                    ? {
                        backgroundColor,
                        color: textColor,
                        borderColor: badgeColor,
                      }
                    : undefined
                }
              >
                {IconComponent && <IconComponent size={12} />}
                <span className="max-w-[80px] truncate md:max-w-[120px]">
                  {act.name}
                </span>
              </div>
            )
          })}
        </div>
        {groupActivities.length > 3 && (
          <Badge variant="outline" className="ml-auto text-[10px]">
            +{groupActivities.length - 3}
          </Badge>
        )}
      </div>
    )
  }

  const currentTaskId = extractPureTaskId(original.task?.id)
  const cellConnId = original.connectionInstanceId
  const associatedTask =
    cellConnId && currentTaskId && tasksById
      ? tasksById[`${cellConnId}::${currentTaskId}`]
      : undefined
  const resolvedConnectionInstanceId =
    original.connectionInstanceId || associatedTask?.connectionInstanceId

  const rowActivities =
    currentTaskId && resolvedConnectionInstanceId && activitiesByConnection
      ? activitiesByConnection[resolvedConnectionInstanceId] || []
      : currentTaskId
        ? activities
        : []

  const foundActivity = rowActivities.find(
    (a) => a.id === original.activity?.id,
  )

  const activityId = original.activity?.id
  const activityName = foundActivity?.name || original.activity?.name || ''

  if (!activityId && !activityName) {
    const hasSelectedTask = Boolean(
      currentTaskId && currentTaskId.trim() !== '',
    )

    return (
      <div className="flex w-full justify-start pl-1">
        <button
          type="button"
          data-testid="time-entry-activity-select-btn"
          disabled={!hasSelectedTask || rowActivities.length === 0}
          title={
            !hasSelectedTask
              ? 'Selecione uma tarefa primeiro'
              : 'Clique para definir uma atividade'
          }
          onClick={(event) => {
            event.stopPropagation()
            if (!hasSelectedTask || rowActivities.length === 0) return
            onFocusRow?.(original.id)
            setIsSelectOpen(true)
            setEditingRows((prev) => ({ ...prev, [rowKey]: true }))
          }}
          className={cn(
            'hover:border-primary text-muted-foreground hover:text-primary bg-muted/20 hover:bg-primary/10 border-muted-foreground/40 inline-flex h-6 max-w-full cursor-pointer items-center gap-1 truncate rounded-sm border border-dashed font-sans transition-all',
            (!hasSelectedTask || rowActivities.length === 0) &&
              'hover:border-muted-foreground/40 hover:text-muted-foreground cursor-not-allowed opacity-50 hover:bg-transparent',
            compact ? 'px-1.5 text-[10px]' : 'px-2 text-[11px] font-medium',
          )}
        >
          <Plus className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {!hasSelectedTask
              ? compact
                ? 'Sem tarefa'
                : 'Selecione uma tarefa'
              : compact
                ? 'Selecionar'
                : 'Selecione a atividade'}
          </span>
        </button>
      </div>
    )
  }

  const resolved = resolveEntityMapping(
    { id: activityId, name: activityName },
    'activity',
    resolvedMappings,
  )
  const SingleIconComponent = resolved.icon
    ? getActivityIcon(resolved.icon)
    : undefined
  const badgeColor = resolved.badgeColor
  const backgroundColor = resolved.backgroundColor
  const textColor = resolved.textColor
  const isNeutral = !badgeColor

  const hasSelectedTaskForActivity = Boolean(
    currentTaskId && currentTaskId.trim() !== '',
  )
  const canOpenActivityOptions =
    hasSelectedTaskForActivity && rowActivities.length > 0

  const handleOpenActivityFromBadge = (event: React.MouseEvent) => {
    event.stopPropagation()
    onFocusRow?.(original.id)

    if (canOpenActivityOptions) {
      setIsSelectOpen(true)
    }

    setEditingRows((prev) => ({ ...prev, [rowKey]: true }))
  }

  if (!isNeutral) {
    return (
      <button
        type="button"
        data-testid="time-entry-activity-badge-btn"
        title="Clique para alterar atividade"
        onClick={handleOpenActivityFromBadge}
        className="hover:ring-primary/25 focus-visible:ring-ring/50 inline-flex max-w-full cursor-pointer items-center gap-1.5 truncate rounded-md border px-2 py-0.5 text-left text-[11px] font-medium shadow-2xs transition-all duration-150 outline-none hover:ring-2 hover:brightness-105 focus-visible:ring-2 active:scale-[0.98] dark:hover:brightness-115"
        style={{
          backgroundColor,
          color: textColor,
          borderColor: badgeColor,
        }}
      >
        {SingleIconComponent && (
          <SingleIconComponent size={12} className="shrink-0" />
        )}
        <span className="truncate">{activityName}</span>
      </button>
    )
  }

  return (
    <button
      type="button"
      data-testid="time-entry-activity-badge-btn"
      title="Clique para alterar atividade"
      onClick={handleOpenActivityFromBadge}
      className="border-border/60 bg-secondary text-foreground hover:border-primary/50 hover:bg-primary/10 hover:text-primary hover:ring-primary/20 focus-visible:ring-ring/50 inline-flex max-w-full cursor-pointer items-center gap-1.5 truncate rounded-md border px-2 py-0.5 text-left text-[11px] font-medium shadow-2xs transition-all duration-150 outline-none hover:ring-2 focus-visible:ring-2 active:scale-[0.98]"
    >
      {SingleIconComponent && (
        <SingleIconComponent size={12} className="shrink-0" />
      )}
      <span className="truncate">{activityName}</span>
    </button>
  )
}

function CommentsCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()

  const isRowEditingFlag = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const rowTempEntry = useTimeEntriesColumnsSelector(
    (options) => options.tempData?.[rowKey] ?? options.tempData?.[original.id],
  )
  const { getRowData, setTempData } = useTimeEntriesColumnsActions()

  const isEditing =
    !isGroupMaster && (Boolean(original.isSuggestion) || isRowEditingFlag)

  const updateField = (updates: Partial<SyncTimeEntryRxDBDTO>) => {
    setTempData((p) => ({
      ...p,
      [rowKey]: {
        ...p[rowKey],
        ...updates,
      },
      [original.id]: {
        ...p[original.id],
        ...updates,
      },
    }))
  }

  const shortCode =
    original.correlationId &&
    isValidTimeEntryCorrelationCode(original.correlationId)
      ? original.correlationId
      : null

  if (isEditing) {
    const rowData = rowTempEntry
      ? rowTempEntry
      : resolveRowTempData(rowKey, original.id, undefined, getRowData)
    let currentVal = ''

    if (rowData.comments !== undefined && rowData.comments !== null) {
      currentVal = rowData.comments
    }

    if (
      (rowData.comments === undefined || rowData.comments === null) &&
      original.comments
    ) {
      currentVal = original.comments
    }

    return (
      <div className="flex w-full min-w-0 items-center gap-1.5 pr-1">
        <div className="min-w-0 flex-1">
          <MemoizedCommentInput
            initialValue={currentVal}
            onChange={(val) => updateField({ comments: val })}
          />
        </div>
        {shortCode ? (
          <span
            data-testid="time-entry-correlation-code"
            className="text-muted-foreground/80 bg-muted/50 shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px] tracking-wider select-all"
            title={`Código de correlação: ${shortCode}`}
          >
            {shortCode}
          </span>
        ) : null}
      </div>
    )
  }

  const commentText = original.comments ? original.comments : ''
  const fullCommentWithCode = shortCode
    ? commentText
      ? `${commentText} - ${shortCode}`
      : shortCode
    : commentText

  if (!commentText) {
    if (!shortCode) {
      return (
        <span
          data-testid="time-entry-comment-cell"
          className="text-muted-foreground hover:text-foreground block cursor-default text-xs transition-colors"
          title="Sem comentários"
        >
          —
        </span>
      )
    }

    return (
      <LazyTooltip
        side="top"
        contentClassName="max-w-md whitespace-pre-wrap break-words text-xs"
        content={<p className="font-medium">{shortCode}</p>}
      >
        <div
          data-testid="time-entry-comment-cell"
          className="text-muted-foreground hover:text-foreground flex min-w-0 cursor-default items-center gap-1.5 text-xs transition-colors"
          title={shortCode}
        >
          <span
            data-testid="time-entry-correlation-code"
            className="text-muted-foreground/80 bg-muted/50 shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px] tracking-wider select-all"
          >
            {shortCode}
          </span>
        </div>
      </LazyTooltip>
    )
  }

  return (
    <LazyTooltip
      side="top"
      contentClassName="max-w-md whitespace-pre-wrap break-words text-xs"
      content={
        <p className="font-medium break-words whitespace-pre-wrap">
          {fullCommentWithCode}
        </p>
      }
    >
      <div
        data-testid="time-entry-comment-cell"
        className="text-muted-foreground hover:text-foreground block min-w-0 cursor-default text-xs break-words whitespace-normal transition-colors"
        title={fullCommentWithCode}
      >
        <span>{commentText}</span>
        {shortCode ? (
          <>
            <span className="text-muted-foreground/60"> - </span>
            <span
              data-testid="time-entry-correlation-code"
              className="text-muted-foreground/80 bg-muted/50 inline-block rounded-sm px-1.5 py-0.5 font-mono text-[10px] tracking-wider select-all"
            >
              {shortCode}
            </span>
          </>
        ) : null}
      </div>
    </LazyTooltip>
  )
}

function HoursCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()

  const isRowEditingFlag = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const rowTempEntry = useTimeEntriesColumnsSelector(
    (options) => options.tempData?.[rowKey] ?? options.tempData?.[original.id],
  )
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const { setEditingRows, getRowData, setTempData, onTimeChangeDirect } =
    useTimeEntriesColumnsActions()

  if (isGroupMaster) {
    return <MasterGroupTotalTimeCell subRows={original.subRows} />
  }

  if (original.timeStatus === 'running') {
    const initialSecs = original.timeSpent
      ? Math.round(original.timeSpent * 3600)
      : 0
    const startHHMM = toHHMM(original.startDate)
    return (
      <div className="flex shrink-0 items-center justify-end gap-2 whitespace-nowrap">
        {startHHMM && (
          <div className="text-muted-foreground/80 flex items-center gap-1 font-mono text-[11px]">
            <span>{startHHMM}</span>
            <span className="text-muted-foreground/40 text-[10px]">›</span>
            <span className="text-primary animate-pulse text-[10px] font-semibold">
              agora
            </span>
          </div>
        )}
        <RunningTimerCellWrapper
          initialSeconds={initialSecs}
          compact={compact}
        />
      </div>
    )
  }

  if (original.timeStatus === 'paused') {
    const startHHMM = toHHMM(original.startDate)
    return (
      <div className="flex shrink-0 items-center justify-end gap-2 whitespace-nowrap">
        {startHHMM && (
          <div className="text-muted-foreground/80 flex items-center gap-1 font-mono text-[11px]">
            <span>{startHHMM}</span>
            <span className="text-muted-foreground/40 text-[10px]">›</span>
            <span className="text-[10px] font-semibold text-amber-500">
              pausa
            </span>
          </div>
        )}
        <div
          className={cn(
            'flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400',
            compact ? 'px-2 py-0.5' : 'px-2.5 py-1',
          )}
        >
          <Pause className="h-2.5 w-2.5 fill-current" />
          <span>{decimalToHMS(original.timeSpent || 0)}</span>
        </div>
      </div>
    )
  }

  const isEditing =
    !isGroupMaster && (Boolean(original.isSuggestion) || isRowEditingFlag)

  const rowData = rowTempEntry
    ? rowTempEntry
    : resolveRowTempData(rowKey, original.id, undefined, getRowData)
  const mergedRow = { ...original, ...rowData }
  const resolvedEndDate = mergedRow.endDate
  return (
    <div className="flex shrink-0 items-center justify-end pr-2 whitespace-nowrap">
      <TimeEntryInputs
        startDate={mergedRow.startDate}
        endDate={
          resolvedEndDate !== null && resolvedEndDate !== undefined
            ? resolvedEndDate
            : undefined
        }
        timeSpent={mergedRow.timeSpent ?? 0}
        disabled={isGroupMaster && !original.isSuggestion}
        locked={!isEditing && !original.isSuggestion}
        onDoubleClick={() => {
          setEditingRows((prev) => ({
            ...prev,
            [rowKey]: true,
          }))
        }}
        onChange={(newData) => {
          if (original.isSuggestion || isEditing) {
            setTempData((p) => ({
              ...p,
              [rowKey]: { ...p[rowKey], ...newData },
              [original.id]: { ...p[original.id], ...newData },
            }))
            return
          }
          onTimeChangeDirect?.(rowKey, newData)
        }}
        compact={compact}
      />
    </div>
  )
}

function ActionsCell({ row }: { row: TanStackRow<SuggestionRow> }) {
  const original = row.original
  const rowKey = getRowKey(original)
  const isGroupMaster =
    Boolean(original.subRows && original.subRows.length > 1) &&
    !row.getParentRow()

  const isRowEditingFlag = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.editingRows[rowKey] || options.editingRows[original.id]),
  )
  const compact = useTimeEntriesColumnsSelector((options) =>
    Boolean(options.compact),
  )
  const {
    setEditingRows,
    onSaveRow,
    onCancelEdit,
    onDeleteRow,
    onDuplicateRow,
    onAcceptSuggestion,
    onDismissSuggestion,
    onPauseTimer,
    onResumeTimer,
    onStopTimer,
    onAddNewEntry,
  } = useTimeEntriesColumnsActions()

  if (isGroupMaster) {
    return (
      <div className="flex items-center justify-end pr-1">
        <Button
          type="button"
          variant="link"
          size="sm"
          onClick={(e) => {
            e.stopPropagation()
            const day = original.startDate
              ? parseISO(original.startDate)
              : new Date()
            const parentTask =
              original.task?.id && !hasNoTask(original)
                ? { id: original.task.id }
                : undefined
            onAddNewEntry?.(day, parentTask)
          }}
          className={cn(
            'text-foreground hover:text-foreground/80 h-6 gap-1 px-1 font-medium select-none',
            compact && 'h-5 px-0.5 text-[11px]',
          )}
          title="Adicionar entrada de tempo para esta tarefa"
        >
          <Plus
            className={cn('shrink-0', compact ? 'h-2.5 w-2.5' : 'h-3 w-3')}
          />
          <span className={cn(compact && 'text-[11px]')}>Adicionar</span>
        </Button>
      </div>
    )
  }

  const isEditing =
    !isGroupMaster && (Boolean(original.isSuggestion) || isRowEditingFlag)

  return (
    <TimeEntryRowActions
      row={original}
      isEditing={isEditing}
      compact={compact}
      onToggleEdit={() =>
        setEditingRows((prev) => {
          const next = { ...prev }
          const nextState = !isEditing
          if (nextState) {
            next[rowKey] = true
          } else {
            delete next[rowKey]
            delete next[original.id]
            Object.keys(next).forEach((k) => {
              if (k.endsWith(original.id)) {
                delete next[k]
              }
            })
          }
          return next
        })
      }
      onSave={() => onSaveRow(rowKey)}
      onCancelEdit={() => onCancelEdit(rowKey)}
      onDuplicate={() => onDuplicateRow(original)}
      onDelete={() => onDeleteRow(rowKey)}
      onAcceptSuggestion={() => onAcceptSuggestion(original)}
      onDismissSuggestion={() => onDismissSuggestion(rowKey)}
      onPauseTimer={onPauseTimer}
      onResumeTimer={onResumeTimer}
      onStopTimer={onStopTimer}
    />
  )
}

export function createTimeEntriesColumns(
  options: CreateColumnsOptions,
): ColumnDef<SuggestionRow>[] {
  const { compact = false } = options

  return [
    {
      id: 'expand',
      header: '',
      size: compact ? 58 : 66,
      minSize: compact ? 54 : 60,
      maxSize: compact ? 66 : 80,
      cell: ExpandCell,
    },

    {
      id: 'issue_id',
      accessorKey: 'task.id',
      header: () => (
        <div className="pl-1 text-left text-[10px] font-bold uppercase opacity-70">
          Ticket
        </div>
      ),
      size: compact ? 190 : 280,
      minSize: compact ? 140 : 200,
      maxSize: compact ? 250 : 380,
      cell: TaskCell,
    },

    {
      id: 'syncStatus',
      header: () => (
        <div className="text-center text-[10px] font-bold uppercase opacity-70">
          Sync
        </div>
      ),
      size: compact ? 88 : 112,
      minSize: compact ? 80 : 96,
      maxSize: compact ? 105 : 132,
      cell: SyncStatusTableCell,
    },
    ...(options.showQualityGateColumn !== false
      ? [
          {
            id: 'qualityGate',
            header: () => (
              <div
                className="text-center text-[10px] font-bold uppercase opacity-70"
                title="Qualidade"
              >
                Regras
              </div>
            ),
            size: compact ? 48 : 62,
            minSize: compact ? 44 : 56,
            maxSize: compact ? 60 : 74,
            cell: QualityGateTableCell,
          },
        ]
      : []),
    {
      id: 'activity',
      header: () => (
        <div className="text-[10px] font-bold uppercase opacity-70">
          Atividade
        </div>
      ),
      size: compact ? 110 : 140,
      minSize: compact ? 95 : 120,
      maxSize: compact ? 130 : 170,
      cell: ActivityCell,
    },
    {
      id: 'comments',
      accessorKey: 'comments',
      size: compact ? 180 : 320,
      minSize: compact ? 120 : 180,
      maxSize: compact ? 360 : 900,
      header: () => (
        <div className="text-[10px] font-bold uppercase opacity-70">
          Comentários
        </div>
      ),
      cell: CommentsCell,
    },
    {
      id: 'hours',
      size: compact ? 205 : 225,
      minSize: compact ? 195 : 215,
      maxSize: compact ? 220 : 245,
      header: () => (
        <div className="pr-2 text-right text-[10px] font-bold uppercase opacity-70">
          Tempo
        </div>
      ),
      cell: HoursCell,
    },
    {
      id: 'actions',
      header: '',
      size: compact ? 112 : 124,
      minSize: compact ? 108 : 118,
      maxSize: compact ? 128 : 140,
      cell: ActionsCell,
    },
  ]
}
