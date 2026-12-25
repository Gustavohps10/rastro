'use client'

import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
  AlertTriangle,
  Clock,
  Info,
  MessageSquareDiff,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { useMemo } from 'react'

import { DataSourceLogo } from '@/components/datasource-logo'
import { TaskPopover } from '@/components/task-popover'
import { TimeEntryInputs } from '@/components/time-entry-inputs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import {
  type DayCloseDraft,
  sanitizeSuggestedComment,
} from '@/pages/time-entries/lib/day-close'
import type { DayCloseOperation } from '@/pages/time-entries/lib/day-close-command'
import { useSyncStore } from '@/stores/syncStore'

import type { ConfirmedDayEntrySnapshot } from './agent-actions-store'

export interface EditableRebuildRow {
  readonly id: string
  readonly selected?: boolean
  readonly task: SyncTaskRxDBDTO
  readonly activityId: string
  readonly comment: string
  readonly startTime: string
  readonly endTime: string
  readonly reason: string
  readonly operation?: DayCloseOperation
  readonly targetEntryId?: string
  readonly originalStartTime?: string
  readonly originalEndTime?: string
  readonly originalSeconds?: number
  readonly originalTask?: SyncTaskRxDBDTO
  readonly originalTaskId?: string
  readonly originalActivityId?: string
  readonly originalComment?: string
  readonly isRunning?: boolean
  readonly suggestionSource?: string
}

export interface ValidatedRebuildPayload {
  readonly drafts: readonly DayCloseDraft[]
  readonly selectedIds: ReadonlySet<string>
  readonly activityIds: Readonly<Record<string, string>>
  readonly hasErrors: boolean
  readonly actionableCount: number
  readonly alreadyLoggedSeconds: number
  readonly addedOrAdjustedSeconds: number
  readonly totalSeconds: number
  readonly overlapRowIds: ReadonlySet<string>
  readonly invalidTimeRowIds: ReadonlySet<string>
}

function isoToLocalHHmm(isoString: string): string {
  const parsed = new Date(isoString)
  if (!Number.isFinite(parsed.getTime())) return '09:00'

  return format(parsed, 'HH:mm')
}

function localHHmmToIso(date: string, hhmm: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null

  const parsed = new Date(`${date}T${hhmm}:00`)
  if (!Number.isFinite(parsed.getTime())) return null

  return parsed.toISOString()
}

function computeRowSeconds(
  date: string,
  startTime: string,
  endTime: string,
): number | null {
  const startIso = localHHmmToIso(date, startTime)
  const endIso = localHHmmToIso(date, endTime)
  if (!startIso || !endIso) return null

  const diffMs = new Date(endIso).getTime() - new Date(startIso).getTime()
  if (diffMs <= 0) return null

  return Math.round(diffMs / 1000)
}

function formatDurationCompact(seconds: number): string {
  if (seconds <= 0) return '0m'

  const totalMinutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

function formatSignedDurationDelta(deltaSeconds: number): string {
  if (deltaSeconds === 0) return '0m'
  if (deltaSeconds > 0) return `+${formatDurationCompact(deltaSeconds)}`
  return `-${formatDurationCompact(Math.abs(deltaSeconds))}`
}

function resolveEffectiveOperation(row: EditableRebuildRow): DayCloseOperation {
  if (!row.targetEntryId) return 'create'
  if (row.isRunning) return 'keep'

  const changed =
    row.startTime !== row.originalStartTime ||
    row.endTime !== row.originalEndTime ||
    row.comment !== row.originalComment ||
    row.activityId !== row.originalActivityId ||
    row.task.sourceId !== row.originalTaskId

  if (changed || row.operation === 'extend') {
    return 'extend'
  }

  return 'keep'
}

export function draftsToEditableRebuildRows(
  drafts: readonly DayCloseDraft[],
  confirmedEntries: readonly ConfirmedDayEntrySnapshot[] = [],
): EditableRebuildRow[] {
  const targetedEntryIds = new Set<string>()
  const rows: EditableRebuildRow[] = []

  for (const draft of drafts) {
    if (draft.targetEntryId) {
      targetedEntryIds.add(draft.targetEntryId)
    }

    const origStart = draft.originalStart
      ? isoToLocalHHmm(draft.originalStart)
      : isoToLocalHHmm(draft.block.start)
    const origEnd = draft.originalEnd
      ? isoToLocalHHmm(draft.originalEnd)
      : isoToLocalHHmm(draft.block.end)

    let origSec = draft.block.seconds
    if (draft.originalSeconds !== undefined) {
      origSec = draft.originalSeconds
    }

    const actId = draft.activityId ? String(draft.activityId) : ''

    rows.push({
      id: draft.block.id,
      selected: true,
      task: draft.task,
      activityId: actId,
      comment: draft.description,
      startTime: isoToLocalHHmm(draft.block.start),
      endTime: isoToLocalHHmm(draft.block.end),
      reason: draft.reason,
      ...(draft.operation !== undefined && { operation: draft.operation }),
      ...(draft.targetEntryId !== undefined && {
        targetEntryId: draft.targetEntryId,
        originalStartTime: origStart,
        originalEndTime: origEnd,
        originalSeconds: origSec,
        originalTask: draft.task,
        originalTaskId: draft.task.sourceId,
        originalActivityId: actId,
        originalComment: draft.description,
      }),
      ...(draft.suggestionSource !== undefined && {
        suggestionSource: draft.suggestionSource,
      }),
    })
  }

  for (const entry of confirmedEntries) {
    if (targetedEntryIds.has(entry.id)) continue

    const startTime = entry.startDate
      ? isoToLocalHHmm(entry.startDate)
      : '09:00'
    let endTime = startTime

    if (entry.endDate) {
      endTime = isoToLocalHHmm(entry.endDate)
    }

    if (!entry.endDate && entry.startDate && entry.timeSpentSeconds > 0) {
      endTime = isoToLocalHHmm(
        new Date(
          Date.parse(entry.startDate) + entry.timeSpentSeconds * 1000,
        ).toISOString(),
      )
    }

    const actId = entry.activityId ? String(entry.activityId) : ''

    rows.push({
      id: `entry:${entry.id}`,
      selected: true,
      task: entry.task,
      activityId: actId,
      comment: entry.comments,
      startTime,
      endTime,
      reason: 'Apontamento já salvo no dia.',
      operation: 'keep',
      targetEntryId: entry.id,
      originalStartTime: startTime,
      originalEndTime: endTime,
      originalSeconds: entry.timeSpentSeconds,
      originalTask: entry.task,
      originalTaskId: entry.task.sourceId,
      originalActivityId: actId,
      originalComment: entry.comments,
      isRunning: entry.isRunning,
    })
  }

  return rows.sort((first, second) =>
    first.startTime.localeCompare(second.startTime),
  )
}

export function validateAndBuildRebuildDrafts(
  date: string,
  rows: readonly EditableRebuildRow[],
): ValidatedRebuildPayload {
  const overlapRowIds = new Set<string>()
  const invalidTimeRowIds = new Set<string>()
  const drafts: DayCloseDraft[] = []
  const selectedIds = new Set<string>()
  const activityIds: Record<string, string> = {}
  let alreadyLoggedSeconds = 0
  let addedOrAdjustedSeconds = 0
  let actionableCount = 0

  for (const row of rows) {
    const effectiveOp = resolveEffectiveOperation(row)
    const isExistingEntry = row.targetEntryId !== undefined

    let baselineSeconds = 0
    if (row.originalSeconds !== undefined) {
      baselineSeconds = row.originalSeconds
    }

    if (isExistingEntry) {
      alreadyLoggedSeconds += baselineSeconds
    }

    if (row.selected === false) {
      continue
    }

    const startIso = localHHmmToIso(date, row.startTime)
    const endIso = localHHmmToIso(date, row.endTime)
    const seconds = computeRowSeconds(date, row.startTime, row.endTime)

    if (effectiveOp === 'keep' && row.isRunning) {
      continue
    }

    if (!startIso || !endIso || seconds === null) {
      if (effectiveOp !== 'keep') {
        invalidTimeRowIds.add(row.id)
      }

      continue
    }

    if (effectiveOp === 'keep') {
      continue
    }

    if (effectiveOp === 'extend') {
      addedOrAdjustedSeconds += seconds - baselineSeconds
    }

    if (effectiveOp === 'create') {
      addedOrAdjustedSeconds += seconds
    }

    actionableCount += 1

    const cleanComment = sanitizeSuggestedComment(row.comment)

    let draftActivityId: string | undefined
    if (row.activityId.length > 0) {
      draftActivityId = row.activityId
    }

    drafts.push({
      block: {
        id: row.id,
        title: row.task.title,
        source: 'day-rebuild',
        start: startIso,
        end: endIso,
        seconds,
      },
      task: row.task,
      activityId: draftActivityId,
      description: cleanComment,
      reason: row.reason,
      operation: effectiveOp,
      ...(row.targetEntryId !== undefined && {
        targetEntryId: row.targetEntryId,
      }),
    })

    selectedIds.add(row.id)
    if (row.activityId) {
      activityIds[row.id] = row.activityId
    }
  }

  const totalSeconds = alreadyLoggedSeconds + addedOrAdjustedSeconds

  return {
    drafts,
    selectedIds,
    activityIds,
    hasErrors: actionableCount === 0 || invalidTimeRowIds.size > 0,
    actionableCount,
    alreadyLoggedSeconds,
    addedOrAdjustedSeconds,
    totalSeconds,
    overlapRowIds,
    invalidTimeRowIds,
  }
}

export function DayRebuildEditableTable({
  date,
  rows,
  onChangeRows,
  activitiesByConnection,
  replacePendingSuggestions,
  onChangeReplacePendingSuggestions,
  applyDirectly,
  onChangeApplyDirectly,
  punchGoalSeconds = null,
  punchLabel = null,
  extraTasks = [],
}: {
  readonly date: string
  readonly rows: readonly EditableRebuildRow[]
  readonly onChangeRows: (next: readonly EditableRebuildRow[]) => void
  readonly activitiesByConnection: Readonly<
    Record<string, readonly SyncMetadataItem[]>
  >
  readonly replacePendingSuggestions: boolean
  readonly onChangeReplacePendingSuggestions: (next: boolean) => void
  readonly applyDirectly?: boolean
  readonly onChangeApplyDirectly?: (next: boolean) => void
  readonly punchGoalSeconds?: number | null
  readonly punchLabel?: string | null
  readonly extraTasks?: readonly SyncTaskRxDBDTO[]
}) {
  const db = useSyncStore((state) => state.db)

  const { data: syncedTasks = [] } = useQuery({
    queryKey: ['day-rebuild-synced-tasks', db ? db.name : 'none'],
    enabled: db !== null,
    queryFn: async (): Promise<readonly SyncTaskRxDBDTO[]> => {
      if (!db) return []
      const docs = await db.tasks.find({ selector: { _deleted: false } }).exec()
      return docs.map((doc) => doc.toMutableJSON())
    },
    staleTime: 60_000,
  })

  const availableTasks = useMemo(() => {
    const map = new Map<string, SyncTaskRxDBDTO>()

    for (const row of rows) {
      map.set(row.task.id, row.task)
    }

    for (const task of extraTasks) {
      if (!map.has(task.id)) {
        map.set(task.id, task)
      }
    }

    for (const task of syncedTasks) {
      if (!map.has(task.id)) {
        map.set(task.id, task)
      }
    }

    return Array.from(map.values()).sort((first, second) =>
      first.title.localeCompare(second.title),
    )
  }, [extraTasks, rows, syncedTasks])

  const taskByReferenceKey = useMemo(() => {
    const map = new Map<string, SyncTaskRxDBDTO>()

    for (const task of availableTasks) {
      map.set(`${task.connectionInstanceId}::${task.sourceId}`, task)
    }

    return map
  }, [availableTasks])

  const validation = useMemo(
    () => validateAndBuildRebuildDrafts(date, rows),
    [date, rows],
  )

  const selectedCount = rows.filter((row) => row.selected !== false).length
  const allSelected = rows.length > 0 && selectedCount === rows.length

  const updateRow = (
    rowId: string,
    patch: Partial<Omit<EditableRebuildRow, 'id'>>,
  ) => {
    onChangeRows(
      rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)),
    )
  }

  const handleToggleAll = (checked: boolean) => {
    onChangeRows(rows.map((row) => ({ ...row, selected: checked })))
  }

  const handleTaskSelected = (rowId: string, nextTask: SyncTaskRxDBDTO) => {
    const targetRow = rows.find((row) => row.id === rowId)
    if (!targetRow) return

    const allowedActivities =
      activitiesByConnection[nextTask.connectionInstanceId]
    let nextActivityId = targetRow.activityId
    if (nextTask.connectionInstanceId !== targetRow.task.connectionInstanceId) {
      nextActivityId = ''
    }

    if (
      nextActivityId.length > 0 &&
      allowedActivities &&
      allowedActivities.every(
        (item) => String(item.id) !== String(nextActivityId),
      )
    ) {
      nextActivityId = ''
    }

    updateRow(rowId, {
      task: nextTask,
      activityId: nextActivityId,
    })
  }

  const handleReferenceSelected = (
    rowId: string,
    taskId: string,
    connectionInstanceId: string,
    dataSourceId?: string,
  ) => {
    const matched = taskByReferenceKey.get(`${connectionInstanceId}::${taskId}`)
    if (matched) {
      handleTaskSelected(rowId, matched)
      return
    }

    const fallback = availableTasks.find(
      (task) =>
        task.sourceId === taskId &&
        (connectionInstanceId === '' ||
          task.connectionInstanceId === connectionInstanceId),
    )
    if (fallback) {
      handleTaskSelected(rowId, fallback)
      return
    }

    let resolvedDataSourceId = ''
    if (dataSourceId && dataSourceId.length > 0) {
      resolvedDataSourceId = dataSourceId
    }

    if (resolvedDataSourceId.length === 0) {
      const connectionSample = availableTasks.find(
        (task) =>
          task.connectionInstanceId === connectionInstanceId &&
          task.dataSourceId.length > 0,
      )
      if (connectionSample) {
        resolvedDataSourceId = connectionSample.dataSourceId
      }
    }

    const syntheticTask: SyncTaskRxDBDTO = {
      id: `${connectionInstanceId}::${taskId}`,
      sourceId: taskId,
      connectionInstanceId,
      dataSourceId: resolvedDataSourceId,
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      title: `Tarefa #${taskId}`,
      status: { id: '0', name: 'Aberta' },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      timeEntryIds: [],
    }

    handleTaskSelected(rowId, syntheticTask)
  }

  const handleDeleteRow = (rowId: string) => {
    onChangeRows(rows.filter((row) => row.id !== rowId))
  }

  const handleRevertRow = (rowId: string) => {
    onChangeRows(
      rows.map((row) => {
        if (row.id !== rowId || !row.targetEntryId) return row

        return {
          ...row,
          selected: true,
          operation: 'keep',
          task: row.originalTask ? row.originalTask : row.task,
          startTime: row.originalStartTime
            ? row.originalStartTime
            : row.startTime,
          endTime: row.originalEndTime ? row.originalEndTime : row.endTime,
          comment:
            row.originalComment !== undefined
              ? row.originalComment
              : row.comment,
          activityId:
            row.originalActivityId !== undefined
              ? row.originalActivityId
              : row.activityId,
        }
      }),
    )
  }

  const handleAddRow = () => {
    const fallbackTask = availableTasks.find((task) => task.id.length > 0)
    if (!fallbackTask) return

    const lastRow = rows.length > 0 ? rows[rows.length - 1] : undefined
    let startTime = '09:00'
    let endTime = '09:30'

    if (lastRow && /^\d{2}:\d{2}$/.test(lastRow.endTime)) {
      startTime = lastRow.endTime
      const parsedEnd = localHHmmToIso(date, startTime)
      if (parsedEnd) {
        const nextEndDate = new Date(
          new Date(parsedEnd).getTime() + 30 * 60_000,
        )
        const formattedEnd = format(nextEndDate, 'HH:mm')
        if (formattedEnd > startTime) {
          endTime = formattedEnd
        }
      }
    }

    const created: EditableRebuildRow = {
      id: `manual-${crypto.randomUUID()}`,
      selected: true,
      task: fallbackTask,
      activityId: '',
      comment: '',
      startTime,
      endTime,
      reason: 'Adicionado manualmente.',
    }

    onChangeRows([...rows, created])
  }

  const hasInvalidTimes = validation.invalidTimeRowIds.size > 0
  const hasPunchGoal =
    punchGoalSeconds !== null &&
    punchGoalSeconds !== undefined &&
    punchGoalSeconds > 0
  const punchDeltaSeconds = hasPunchGoal
    ? validation.totalSeconds - punchGoalSeconds
    : 0

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted-foreground tabular-nums">
            {selectedCount} de {rows.length} selecionada(s)
          </span>
          {validation.alreadyLoggedSeconds > 0 && (
            <span className="bg-muted/50 text-muted-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] tabular-nums">
              Já apontado:{' '}
              {formatDurationCompact(validation.alreadyLoggedSeconds)}
            </span>
          )}
          {validation.addedOrAdjustedSeconds !== 0 && (
            <span className="bg-muted/50 text-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] tabular-nums">
              Ajustes:{' '}
              {formatSignedDurationDelta(validation.addedOrAdjustedSeconds)}
            </span>
          )}
          {validation.totalSeconds > 0 && (
            <span className="bg-muted/70 text-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums">
              <Clock className="text-primary size-3" />
              Total final: {formatDurationCompact(validation.totalSeconds)}
            </span>
          )}
          {hasPunchGoal && (
            <span
              title={punchLabel ? punchLabel : undefined}
              className="border-border/70 bg-background text-muted-foreground inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] tabular-nums"
            >
              Ponto: {formatDurationCompact(punchGoalSeconds)} (
              {punchDeltaSeconds === 0
                ? 'fechado'
                : formatSignedDurationDelta(punchDeltaSeconds)}
              )
            </span>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1 px-2.5 text-xs"
          disabled={availableTasks.length === 0}
          onClick={handleAddRow}
        >
          <Plus className="size-3.5" />
          Adicionar linha
        </Button>
      </div>

      {hasInvalidTimes && (
        <div
          role="alert"
          className="border-destructive/40 bg-destructive/10 text-destructive flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
        >
          <AlertTriangle className="size-3.5 shrink-0" />
          <span>
            Confira os horários: cada lançamento selecionado precisa ter fim
            maior que o início.
          </span>
        </div>
      )}

      {rows.length === 0 && (
        <div className="text-muted-foreground rounded-lg border border-dashed p-5 text-center text-xs">
          Nenhum lançamento sugerido. Clique em &quot;Adicionar linha&quot; ou
          execute a ação novamente.
        </div>
      )}

      {rows.length > 0 && (
        <div className="border-border/80 bg-card/30 overflow-x-auto rounded-lg border">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-border/70 bg-muted/40 text-muted-foreground border-b text-[10px] font-semibold tracking-wider uppercase">
                <th className="w-9 px-2.5 py-2 text-center">
                  <Checkbox
                    aria-label="Selecionar todos os lançamentos"
                    checked={allSelected}
                    onCheckedChange={(checked) =>
                      handleToggleAll(checked === true)
                    }
                  />
                </th>
                <th className="min-w-[230px] px-2 py-2 text-left">Ticket</th>
                <th className="w-28 px-2 py-2 text-left">Origem</th>
                <th className="w-40 px-2 py-2 text-left">Atividade</th>
                <th className="min-w-[200px] px-2 py-2 text-left">
                  Comentários
                </th>
                <th className="w-44 px-2 py-2 text-right">Tempo</th>
                <th className="w-14 px-2.5 py-2 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-border/60 divide-y">
              {rows.map((row, index) => {
                const isSelected = row.selected !== false
                const effectiveOp = resolveEffectiveOperation(row)
                const isLockedRunning = row.isRunning === true
                const isExistingRow = row.targetEntryId !== undefined
                const rawActivities =
                  activitiesByConnection[row.task.connectionInstanceId]
                const activities: readonly SyncMetadataItem[] = rawActivities
                  ? rawActivities
                  : []
                const formattedActivities = activities.map((act) => ({
                  id: String(act.id),
                  name: act.name,
                }))
                const rowStartIso = localHHmmToIso(date, row.startTime)
                const rowEndIso = localHHmmToIso(date, row.endTime)
                const durationSeconds = computeRowSeconds(
                  date,
                  row.startTime,
                  row.endTime,
                )
                const durationHours =
                  durationSeconds !== null ? durationSeconds / 3600 : 0
                const isInvalidRow = validation.invalidTimeRowIds.has(row.id)

                let originLabel = 'Nova'
                let originVariant: 'default' | 'secondary' | 'outline' =
                  'outline'

                if (isLockedRunning) {
                  originLabel = 'Em andamento'
                  originVariant = 'secondary'
                }

                if (!isLockedRunning && effectiveOp === 'extend') {
                  originLabel = 'Estender'
                  originVariant = 'default'
                }

                if (
                  !isLockedRunning &&
                  isExistingRow &&
                  effectiveOp === 'keep'
                ) {
                  originLabel = 'Já apontado'
                  originVariant = 'secondary'
                }

                if (
                  !isLockedRunning &&
                  !isExistingRow &&
                  row.suggestionSource
                ) {
                  originLabel = row.suggestionSource
                  originVariant = 'outline'
                }

                return (
                  <tr
                    key={row.id}
                    data-testid={`rebuild-row-${row.id}`}
                    className={cn(
                      'hover:bg-muted/25 transition-colors',
                      !isSelected && 'opacity-50',
                      isInvalidRow && 'bg-destructive/5',
                    )}
                  >
                    <td className="px-2.5 py-2 text-center align-middle">
                      <Checkbox
                        aria-label={`Selecionar linha ${index + 1}`}
                        checked={isSelected}
                        disabled={isLockedRunning}
                        onCheckedChange={(checked) =>
                          updateRow(row.id, { selected: checked === true })
                        }
                      />
                    </td>

                    <td className="px-2 py-2 align-middle">
                      <TaskPopover
                        side="bottom"
                        align="start"
                        hideDetails
                        taskId={row.task.sourceId}
                        selectedConnectionId={row.task.connectionInstanceId}
                        selectedActivity={row.activityId}
                        activities={formattedActivities}
                        onSelectTask={(task) =>
                          handleTaskSelected(row.id, task)
                        }
                        onSelectReference={(taskId, connectionId, context) =>
                          handleReferenceSelected(
                            row.id,
                            taskId,
                            connectionId,
                            context.dataSourceId,
                          )
                        }
                        trigger={
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isLockedRunning}
                            aria-label={`Ticket da linha ${index + 1}`}
                            title={`#${row.task.sourceId} - ${row.task.title}`}
                            className="border-primary/40 bg-background hover:border-primary flex h-7 w-full max-w-[260px] items-center justify-start gap-1.5 px-2 text-xs font-medium shadow-2xs"
                          >
                            <DataSourceLogo
                              connectionInstanceId={
                                row.task.connectionInstanceId
                              }
                              dataSourceId={row.task.dataSourceId}
                              className="size-3.5 shrink-0 rounded-xs"
                              fallback={
                                <MessageSquareDiff className="text-primary size-3.5 shrink-0" />
                              }
                            />
                            <span className="truncate">
                              #{row.task.sourceId} - {row.task.title}
                            </span>
                          </Button>
                        }
                      />
                    </td>

                    <td className="px-2 py-2 align-middle whitespace-nowrap">
                      <Badge
                        variant={originVariant}
                        className="px-1.5 py-0 text-[10px] font-medium"
                      >
                        {originLabel}
                      </Badge>
                    </td>

                    <td className="px-2 py-2 align-middle">
                      <Select
                        value={row.activityId}
                        disabled={isLockedRunning || activities.length === 0}
                        onValueChange={(value) =>
                          updateRow(row.id, { activityId: value })
                        }
                      >
                        <SelectTrigger
                          aria-label={`Atividade da linha ${index + 1}`}
                          className="h-7 w-full px-2 text-xs"
                        >
                          <SelectValue placeholder="Sem atividade" />
                        </SelectTrigger>
                        <SelectContent>
                          {activities.map((act) => (
                            <SelectItem
                              key={act.id}
                              value={String(act.id)}
                              className="text-xs"
                            >
                              {act.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>

                    <td className="px-2 py-2 align-middle">
                      <div className="flex items-center gap-1.5">
                        <Input
                          value={row.comment}
                          maxLength={255}
                          disabled={isLockedRunning}
                          aria-label={`Comentário da linha ${index + 1}`}
                          placeholder="Adicionar comentário..."
                          onChange={(event) =>
                            updateRow(row.id, { comment: event.target.value })
                          }
                          className="h-7 min-w-[170px] px-2 text-xs"
                        />
                        {row.reason && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label={`Motivo da linha ${index + 1}`}
                                className="text-muted-foreground/70 hover:text-foreground shrink-0"
                              >
                                <Info className="size-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent
                              side="top"
                              className="max-w-xs text-xs"
                            >
                              {row.reason}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </td>

                    <td className="px-2 py-2 text-right align-middle whitespace-nowrap">
                      <div className="flex justify-end">
                        <TimeEntryInputs
                          startDate={
                            rowStartIso !== null ? rowStartIso : undefined
                          }
                          endDate={rowEndIso !== null ? rowEndIso : undefined}
                          timeSpent={durationHours}
                          disabled={isLockedRunning}
                          onChange={(nextData) => {
                            if (nextData.startDate && nextData.endDate) {
                              updateRow(row.id, {
                                startTime: isoToLocalHHmm(nextData.startDate),
                                endTime: isoToLocalHHmm(nextData.endDate),
                              })
                            }
                          }}
                        />
                      </div>
                    </td>

                    <td className="px-2.5 py-2 text-right align-middle whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {isExistingRow && effectiveOp === 'extend' && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-foreground size-7"
                            title="Restaurar horário e texto originais"
                            aria-label={`Restaurar linha ${index + 1}`}
                            onClick={() => handleRevertRow(row.id)}
                          >
                            <RotateCcw className="size-3.5" />
                          </Button>
                        )}

                        {!isExistingRow && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="text-muted-foreground hover:text-destructive size-7"
                            title="Remover linha"
                            aria-label={`Remover linha ${index + 1}`}
                            onClick={() => handleDeleteRow(row.id)}
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {validation.actionableCount > 0 && (
        <div className="flex flex-col gap-2">
          {onChangeApplyDirectly !== undefined && (
            <div className="bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
              <div className="flex min-w-0 flex-col gap-0.5">
                <Label
                  htmlFor="apply-directly-switch"
                  className="cursor-pointer text-xs font-medium"
                >
                  Aplicar diretamente como apontamentos do dia
                </Label>
                <span className="text-muted-foreground text-[11px]">
                  Quando desligado, grava apenas como sugestões pendentes para
                  aceitar depois na lista principal.
                </span>
              </div>
              <Switch
                id="apply-directly-switch"
                checked={applyDirectly === true}
                onCheckedChange={onChangeApplyDirectly}
              />
            </div>
          )}

          <div className="bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label
                htmlFor="replace-pending-suggestions-switch"
                className="cursor-pointer text-xs font-medium"
              >
                Substituir sugestões pendentes do dia
              </Label>
              <span className="text-muted-foreground text-[11px]">
                Remove sugestões geradas anteriormente e ainda não aceitas deste
                dia antes de aplicar.
              </span>
            </div>
            <Switch
              id="replace-pending-suggestions-switch"
              checked={replacePendingSuggestions}
              onCheckedChange={onChangeReplacePendingSuggestions}
            />
          </div>
        </div>
      )}
    </div>
  )
}
