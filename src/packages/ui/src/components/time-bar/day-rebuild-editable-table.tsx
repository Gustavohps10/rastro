'use client'

import {
  buildPrefixedTaskReferenceComment,
  evaluateDayQualityGate,
  type QualityGateDayEvaluation,
  type QualityGateEntryEvaluation,
  type QualityGateEntryInput,
  type QualityGateOverrideReceipt,
  type QualityGateQuickFix,
} from '@rastrokit/application'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
  AlertTriangle,
  Clock,
  FileCheck2,
  Info,
  MessageSquareDiff,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useCallback, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { DataSourceLogo } from '@/components/datasource-logo'
import { TaskPopover } from '@/components/task-popover'
import { TimeEntryInputs } from '@/components/time-entry-inputs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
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
import { useQualityGate } from '@/hooks/use-quality-gate'
import { cn } from '@/lib/utils'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import {
  type DayCloseDraft,
  type DayCloseEvidenceProof,
  sanitizeSuggestedComment,
} from '@/pages/time-entries/lib/day-close'
import type { DayCloseOperation } from '@/pages/time-entries/lib/day-close-command'
import { useSyncStore } from '@/stores/syncStore'

import type { ConfirmedDayEntrySnapshot } from './agent-actions-store'

export interface EditableRebuildRow {
  readonly id: string
  readonly selected?: boolean
  readonly task: SyncTaskRxDBDTO | null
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
  readonly evidence?: DayCloseEvidenceProof
}

export interface ValidatedRebuildPayload {
  readonly drafts: readonly DayCloseDraft[]
  readonly selectedIds: ReadonlySet<string>
  readonly activityIds: Readonly<Record<string, string>>
  readonly hasErrors: boolean
  readonly hasTasklessSelectedRows: boolean
  readonly tasklessSelectedCount: number
  readonly actionableCount: number
  readonly alreadyLoggedSeconds: number
  readonly addedOrAdjustedSeconds: number
  readonly totalSeconds: number
  readonly overlapRowIds: ReadonlySet<string>
  readonly invalidTimeRowIds: ReadonlySet<string>
}

export type DayClosePunchMatchStatus =
  'exact' | 'within_tolerance' | 'under_goal' | 'over_goal' | 'none'

export interface DayClosePostValidationSummary {
  readonly punchStatus: DayClosePunchMatchStatus
  readonly punchDeltaSeconds: number
  readonly tasklessSelectedCount: number
  readonly belowMinDurationCount: number
  readonly qualityGateBlockedCount: number
  readonly qualityGateWarningCount: number
}

const PUNCH_GOAL_TOLERANCE_SECONDS = 300

export function evaluateDayClosePostValidation(params: {
  readonly rows: readonly EditableRebuildRow[]
  readonly validation: ValidatedRebuildPayload
  readonly punchGoalSeconds: number | null | undefined
  readonly dayQualityGateEval: QualityGateDayEvaluation
}): DayClosePostValidationSummary {
  let punchStatus: DayClosePunchMatchStatus = 'none'
  let punchDeltaSeconds = 0

  if (
    params.punchGoalSeconds !== null &&
    params.punchGoalSeconds !== undefined &&
    params.punchGoalSeconds > 0
  ) {
    punchDeltaSeconds = params.validation.totalSeconds - params.punchGoalSeconds

    if (punchDeltaSeconds === 0) {
      punchStatus = 'exact'
    }

    if (
      punchDeltaSeconds !== 0 &&
      Math.abs(punchDeltaSeconds) <= PUNCH_GOAL_TOLERANCE_SECONDS
    ) {
      punchStatus = 'within_tolerance'
    }

    if (punchDeltaSeconds < -PUNCH_GOAL_TOLERANCE_SECONDS) {
      punchStatus = 'under_goal'
    }

    if (punchDeltaSeconds > PUNCH_GOAL_TOLERANCE_SECONDS) {
      punchStatus = 'over_goal'
    }
  }

  let belowMinDurationCount = 0

  for (const row of params.rows) {
    if (row.selected === false) continue

    const entryEval = params.dayQualityGateEval.entriesById[row.id]
    if (!entryEval) continue

    const hasMinDurationFinding = entryEval.findings.some(
      (finding) =>
        !finding.overridden && finding.ruleId === 'min-entry-duration',
    )

    if (hasMinDurationFinding) {
      belowMinDurationCount += 1
    }
  }

  return {
    punchStatus,
    punchDeltaSeconds,
    tasklessSelectedCount: params.validation.tasklessSelectedCount,
    belowMinDurationCount,
    qualityGateBlockedCount: params.dayQualityGateEval.totalBlocked,
    qualityGateWarningCount: params.dayQualityGateEval.totalWarnings,
  }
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
    (row.task ? row.task.sourceId : undefined) !== row.originalTaskId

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
        ...(draft.task !== null && {
          originalTask: draft.task,
          originalTaskId: draft.task.sourceId,
        }),
        originalActivityId: actId,
        originalComment: draft.description,
      }),
      ...(draft.suggestionSource !== undefined && {
        suggestionSource: draft.suggestionSource,
      }),
      ...(draft.evidence !== undefined && {
        evidence: draft.evidence,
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
      reason: 'Entrada de tempo já salva no dia.',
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
  const actionableIntervals: {
    readonly id: string
    readonly startMs: number
    readonly endMs: number
  }[] = []
  let alreadyLoggedSeconds = 0
  let addedOrAdjustedSeconds = 0
  let actionableCount = 0
  let tasklessSelectedCount = 0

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

    if (row.task === null) {
      tasklessSelectedCount += 1
    }

    const cleanComment = sanitizeSuggestedComment(row.comment)

    let draftActivityId: string | undefined
    if (row.activityId.length > 0) {
      draftActivityId = row.activityId
    }

    let draftBlockTitle = cleanComment
    if (row.task !== null) {
      draftBlockTitle = row.task.title
    }

    drafts.push({
      block: {
        id: row.id,
        title: draftBlockTitle,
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

    actionableIntervals.push({
      id: row.id,
      startMs: Date.parse(startIso),
      endMs: Date.parse(endIso),
    })
  }

  const sortedIntervals = [...actionableIntervals].sort(
    (first, second) => first.startMs - second.startMs,
  )

  for (let index = 0; index + 1 < sortedIntervals.length; index += 1) {
    const current = sortedIntervals[index]

    if (current === undefined) continue

    for (
      let nextIndex = index + 1;
      nextIndex < sortedIntervals.length;
      nextIndex += 1
    ) {
      const candidate = sortedIntervals[nextIndex]

      if (candidate === undefined || candidate.startMs >= current.endMs) {
        break
      }

      overlapRowIds.add(current.id)
      overlapRowIds.add(candidate.id)
    }
  }

  const totalSeconds = alreadyLoggedSeconds + addedOrAdjustedSeconds

  return {
    drafts,
    selectedIds,
    activityIds,
    hasErrors: actionableCount === 0 || invalidTimeRowIds.size > 0,
    hasTasklessSelectedRows: tasklessSelectedCount > 0,
    tasklessSelectedCount,
    actionableCount,
    alreadyLoggedSeconds,
    addedOrAdjustedSeconds,
    totalSeconds,
    overlapRowIds,
    invalidTimeRowIds,
  }
}

function resolveTaskEstimatedHours(task: SyncTaskRxDBDTO): number | null {
  if (!task.estimatedTimes || task.estimatedTimes.length === 0) {
    return null
  }

  let total = 0

  for (const item of task.estimatedTimes) {
    if (Number.isFinite(item.hours) && item.hours > 0) {
      total += item.hours
    }
  }

  return total > 0 ? total : null
}

function resolveRowActivityName(
  row: EditableRebuildRow,
  activitiesByConnection: Readonly<Record<string, readonly SyncMetadataItem[]>>,
): string | null {
  if (row.activityId.length === 0 || row.task === null) {
    return null
  }

  const list = activitiesByConnection[row.task.connectionInstanceId]

  if (!list) {
    return null
  }

  const matched = list.find(
    (item) => String(item.id) === String(row.activityId),
  )

  if (!matched) {
    return null
  }

  return matched.name
}

export function buildRebuildQualityGateEntryInputs(
  date: string,
  rows: readonly EditableRebuildRow[],
  activitiesByConnection: Readonly<Record<string, readonly SyncMetadataItem[]>>,
): QualityGateEntryInput[] {
  const inputs: QualityGateEntryInput[] = []

  for (const row of rows) {
    if (row.selected === false) {
      continue
    }

    const startDate = localHHmmToIso(date, row.startTime)
    const endDate = localHHmmToIso(date, row.endTime)
    const durationSeconds = computeRowSeconds(date, row.startTime, row.endTime)

    if (startDate === null || endDate === null || durationSeconds === null) {
      continue
    }

    inputs.push({
      id: row.id,
      connectionInstanceId:
        row.task !== null ? row.task.connectionInstanceId : '',
      taskId: row.task !== null ? row.task.sourceId : '',
      taskTitle: row.task !== null ? row.task.title : null,
      taskStatusName: row.task !== null ? row.task.status.name : null,
      taskProjectName:
        row.task !== null && row.task.projectName ? row.task.projectName : null,
      taskEstimatedHours:
        row.task !== null ? resolveTaskEstimatedHours(row.task) : null,
      taskSpentHours:
        row.task !== null &&
        row.task.spentHours !== undefined &&
        row.task.spentHours !== null
          ? row.task.spentHours
          : null,
      activityId: row.activityId,
      activityName: resolveRowActivityName(row, activitiesByConnection),
      startDate,
      endDate,
      durationSeconds,
      comments: row.comment,
      timeStatus: row.isRunning === true ? 'running' : 'finished',
      isDeleted: false,
      isSuggestion: false,
      isDraft: row.targetEntryId === undefined,
      isSynced: row.targetEntryId !== undefined,
    })
  }

  return inputs
}

function resolveAdjustedEndTime(
  date: string,
  startTime: string,
  targetSeconds: number,
  newEndDate: string | null,
): string | null {
  let candidateEnd: string | null = null

  if (newEndDate !== null) {
    candidateEnd = isoToLocalHHmm(newEndDate)
  }

  if (candidateEnd === null) {
    const startIso = localHHmmToIso(date, startTime)

    if (startIso === null) {
      return null
    }

    candidateEnd = isoToLocalHHmm(
      new Date(Date.parse(startIso) + targetSeconds * 1000).toISOString(),
    )
  }

  if (computeRowSeconds(date, startTime, candidateEnd) !== null) {
    return candidateEnd
  }

  if (computeRowSeconds(date, startTime, '23:59') !== null) {
    return '23:59'
  }

  return null
}

function defaultSplitRowIdFactory(baseId: string, index: number): string {
  return `${baseId}-split-${index + 1}-${crypto.randomUUID().slice(0, 8)}`
}

export function applyQualityGateQuickFixToRows(
  date: string,
  rows: readonly EditableRebuildRow[],
  rowId: string,
  fix: QualityGateQuickFix,
  createSplitRowId: (
    baseId: string,
    index: number,
  ) => string = defaultSplitRowIdFactory,
): EditableRebuildRow[] {
  if (fix.kind === 'round_duration' || fix.kind === 'adjust_min_duration') {
    return rows.map((row) => {
      if (row.id !== rowId) return row

      const nextEndTime = resolveAdjustedEndTime(
        date,
        row.startTime,
        fix.targetSeconds,
        fix.newEndDate,
      )

      if (nextEndTime === null) return row

      return {
        ...row,
        endTime: nextEndTime,
      }
    })
  }

  if (fix.kind === 'sanitize_comment') {
    return rows.map((row) => {
      if (row.id !== rowId) return row

      return {
        ...row,
        comment: fix.sanitizedComment.slice(0, 255),
      }
    })
  }

  if (fix.kind === 'prefix_task_reference') {
    return rows.map((row) => {
      if (row.id !== rowId) return row

      return {
        ...row,
        comment: fix.updatedComment.slice(0, 255),
      }
    })
  }

  if (fix.kind === 'focus_comment') {
    if (fix.suggestedComment === null) {
      return [...rows]
    }

    const suggested = fix.suggestedComment

    return rows.map((row) => {
      if (row.id !== rowId) return row

      return {
        ...row,
        comment: suggested.slice(0, 255),
      }
    })
  }

  if (fix.kind === 'split_entry') {
    if (fix.parts.length === 0) {
      return [...rows]
    }

    const nextRows: EditableRebuildRow[] = []

    for (const row of rows) {
      if (row.id !== rowId) {
        nextRows.push(row)
        continue
      }

      for (let index = 0; index < fix.parts.length; index += 1) {
        const part = fix.parts[index]

        if (part === undefined) continue

        const partStart = isoToLocalHHmm(part.startDate)
        const partEnd = isoToLocalHHmm(part.endDate)
        const partComment = part.comments.slice(0, 255)

        if (index === 0 && row.targetEntryId !== undefined) {
          nextRows.push({
            ...row,
            startTime: partStart,
            endTime: partEnd,
            comment: partComment,
            operation: 'extend',
          })
          continue
        }

        nextRows.push({
          id: createSplitRowId(row.id, index),
          selected: row.selected,
          task: row.task,
          activityId: row.activityId,
          comment: partComment,
          startTime: partStart,
          endTime: partEnd,
          reason: row.reason,
          operation: 'create',
          ...(row.suggestionSource !== undefined && {
            suggestionSource: row.suggestionSource,
          }),
        })
      }
    }

    return nextRows
  }

  return [...rows]
}

export function applyAllAutoFixableQualityGateFixes(
  date: string,
  rows: readonly EditableRebuildRow[],
  dayEvaluation: QualityGateDayEvaluation,
  entryInputsById: ReadonlyMap<string, QualityGateEntryInput>,
): EditableRebuildRow[] {
  return rows.map((row) => {
    const rowEval = dayEvaluation.entriesById[row.id]

    if (!rowEval || rowEval.findings.length === 0) {
      return row
    }

    let nextEndTime = row.endTime
    let nextComment = row.comment
    let sanitizedInPass = false
    let prefixFixComment: string | null = null
    let needsPrefixAfterSanitize = false
    let durationFix: {
      readonly targetSeconds: number
      readonly newEndDate: string | null
    } | null = null

    for (const finding of rowEval.findings) {
      if (finding.overridden) continue

      for (const fix of finding.quickFixes) {
        if (
          fix.kind === 'adjust_min_duration' ||
          fix.kind === 'round_duration'
        ) {
          if (
            durationFix === null ||
            fix.targetSeconds > durationFix.targetSeconds
          ) {
            durationFix = {
              targetSeconds: fix.targetSeconds,
              newEndDate: fix.newEndDate,
            }
          }

          continue
        }

        if (fix.kind === 'sanitize_comment') {
          nextComment = fix.sanitizedComment.slice(0, 255)
          sanitizedInPass = true
          continue
        }

        if (fix.kind === 'prefix_task_reference') {
          prefixFixComment = fix.updatedComment.slice(0, 255)
          needsPrefixAfterSanitize = true
        }
      }
    }

    if (durationFix !== null) {
      const adjustedEnd = resolveAdjustedEndTime(
        date,
        row.startTime,
        durationFix.targetSeconds,
        durationFix.newEndDate,
      )

      if (adjustedEnd !== null) {
        nextEndTime = adjustedEnd
      }
    }

    if (needsPrefixAfterSanitize) {
      if (!sanitizedInPass && prefixFixComment !== null) {
        nextComment = prefixFixComment
      }

      if (sanitizedInPass) {
        const baseInput = entryInputsById.get(row.id)

        if (baseInput !== undefined) {
          const prefixed = buildPrefixedTaskReferenceComment({
            ...baseInput,
            comments: nextComment,
          })

          if (prefixed !== null) {
            nextComment = prefixed.slice(0, 255)
          }
        }
      }
    }

    if (nextEndTime === row.endTime && nextComment === row.comment) {
      return row
    }

    return {
      ...row,
      endTime: nextEndTime,
      comment: nextComment,
    }
  })
}

export function resolveRebuildRowOverridesById(
  rows: readonly EditableRebuildRow[],
  overridesByEntryId: Readonly<Record<string, QualityGateOverrideReceipt>>,
): Record<string, QualityGateOverrideReceipt> {
  const mapped: Record<string, QualityGateOverrideReceipt> = {}

  for (const row of rows) {
    let receipt: QualityGateOverrideReceipt | undefined

    if (row.targetEntryId !== undefined) {
      receipt = overridesByEntryId[row.targetEntryId]
    }

    if (receipt === undefined) {
      receipt = overridesByEntryId[row.id]
    }

    if (receipt !== undefined) {
      mapped[row.id] = receipt
    }
  }

  return mapped
}

function buildQualityGateSummaryLabel(
  evaluation: QualityGateDayEvaluation,
): string {
  const parts: string[] = []

  if (evaluation.totalBlocked > 0) {
    parts.push(
      `${evaluation.totalBlocked} ${evaluation.totalBlocked === 1 ? 'bloqueio' : 'bloqueios'}`,
    )
  }

  if (evaluation.totalWarnings > 0) {
    parts.push(
      `${evaluation.totalWarnings} ${evaluation.totalWarnings === 1 ? 'alerta' : 'alertas'}`,
    )
  }

  return `Qualidade: ${parts.join(' · ')}`
}

function RowQualityGatePopover({
  rowIndex,
  evaluation,
  disabled,
  onApplyQuickFix,
  onFocusComment,
  onFocusTask,
}: {
  readonly rowIndex: number
  readonly evaluation: QualityGateEntryEvaluation
  readonly disabled: boolean
  readonly onApplyQuickFix: (fix: QualityGateQuickFix) => void
  readonly onFocusComment: () => void
  readonly onFocusTask: () => void
}) {
  const [open, setOpen] = useState(false)
  const pendingFocusTargetRef = useRef<'comment' | 'task' | null>(null)
  const isBlocked = evaluation.status === 'blocked'
  const activeFindings = evaluation.findings.filter(
    (finding) => !finding.overridden,
  )
  const findingsCount = activeFindings.length
  const findingsWord = findingsCount === 1 ? 'achado' : 'achados'

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={`row-quality-gate-trigger-${evaluation.entryId}`}
          aria-label={`Qualidade da linha ${rowIndex + 1} (${findingsCount} ${findingsWord})`}
          title={
            isBlocked
              ? 'Bloqueio das regras de qualidade — clique para ver detalhes e corrigir'
              : 'Aviso das regras de qualidade — clique para ver detalhes e corrigir'
          }
          className={cn(
            'inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[10px] font-medium tabular-nums transition-colors',
            isBlocked
              ? 'border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/15'
              : 'border-border bg-muted/70 text-foreground hover:bg-accent hover:text-accent-foreground',
          )}
        >
          {isBlocked ? (
            <ShieldAlert className="size-3 shrink-0" />
          ) : (
            <AlertTriangle className="text-primary size-3 shrink-0" />
          )}
          <span>{findingsCount}</span>
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-80 p-3"
        onCloseAutoFocus={(event) => {
          const target = pendingFocusTargetRef.current

          if (target === null) {
            return
          }

          event.preventDefault()
          pendingFocusTargetRef.current = null

          if (target === 'comment') {
            onFocusComment()
            return
          }

          onFocusTask()
        }}
      >
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-foreground text-xs font-semibold">
              Qualidade
            </span>
            <Badge
              variant={isBlocked ? 'destructive' : 'secondary'}
              className="px-1.5 py-0 text-[10px]"
            >
              {isBlocked ? 'Bloqueio' : 'Alerta'}
            </Badge>
          </div>

          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto overscroll-contain">
            {activeFindings.map((finding) => (
              <div
                key={`${finding.ruleId}-${finding.title}`}
                className="border-border/70 bg-muted/20 flex flex-col gap-1.5 rounded-md border p-2.5"
              >
                <div className="flex items-center gap-1.5">
                  <Badge
                    variant={
                      finding.severity === 'error' ? 'destructive' : 'secondary'
                    }
                    className="px-1.5 py-0 text-[10px]"
                  >
                    {finding.severity === 'error' ? 'Bloqueio' : 'Alerta'}
                  </Badge>
                  <span className="text-foreground text-xs font-medium">
                    {finding.title}
                  </span>
                </div>

                <p className="text-muted-foreground text-[11px] leading-relaxed">
                  {finding.message}
                </p>

                {finding.quickFixes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {finding.quickFixes.map((fix) => (
                      <Button
                        key={`${finding.ruleId}-${fix.kind}-${fix.label}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={disabled}
                        className="h-6 gap-1 px-2 text-[11px]"
                        onClick={() => {
                          if (
                            fix.kind === 'focus_comment' &&
                            fix.suggestedComment === null
                          ) {
                            pendingFocusTargetRef.current = 'comment'
                            setOpen(false)
                            return
                          }

                          if (fix.kind === 'change_task') {
                            pendingFocusTargetRef.current = 'task'
                            setOpen(false)
                            return
                          }

                          onApplyQuickFix(fix)
                          setOpen(false)
                        }}
                      >
                        <Wand2 className="size-3" />
                        {fix.label}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

function resolvePunchEvidenceSummary(
  status: 'within' | 'outside' | 'partial',
): {
  readonly label: string
  readonly badgeClass: string
} {
  if (status === 'within') {
    return {
      label: 'Dentro do ponto',
      badgeClass:
        'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    }
  }

  if (status === 'partial') {
    return {
      label: 'Parcialmente no ponto',
      badgeClass:
        'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    }
  }

  return {
    label: 'Fora das batidas do ponto',
    badgeClass:
      'border-amber-500/50 bg-amber-500/15 text-amber-700 dark:text-amber-300',
  }
}

function RowEvidenceProofPopover({
  rowIndex,
  rowId,
  reason,
  evidence,
}: {
  readonly rowIndex: number
  readonly rowId: string
  readonly reason: string
  readonly evidence: DayCloseEvidenceProof
}) {
  const [open, setOpen] = useState(false)
  const itemsCount = evidence.blocks.length + evidence.events.length
  const isOutsidePunch = evidence.punch?.status === 'outside'
  const isPartialPunch = evidence.punch?.status === 'partial'
  const hasPunchWarning = isOutsidePunch || isPartialPunch
  const itemsWord = itemsCount === 1 ? 'evidência' : 'evidências'

  let triggerTitle = 'Inspecionar origem factual e evidências capturadas'
  if (isOutsidePunch) {
    triggerTitle =
      'Horário fora das batidas do ponto — clique para inspecionar evidências'
  }

  let punchMeta: ReturnType<typeof resolvePunchEvidenceSummary> | null = null
  if (evidence.punch !== null) {
    punchMeta = resolvePunchEvidenceSummary(evidence.punch.status)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={`rebuild-evidence-trigger-${rowId}`}
          aria-label={`Evidências da linha ${rowIndex + 1} (${itemsCount} ${itemsWord})`}
          title={triggerTitle}
          className={cn(
            'inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-1.5 text-[10px] font-medium tabular-nums transition-colors',
            hasPunchWarning
              ? 'border-amber-500/45 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300'
              : 'border-border bg-muted/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground',
          )}
        >
          {itemsCount > 0 ? (
            <>
              <FileCheck2 className="size-3 shrink-0" />
              <span>{itemsCount}</span>
            </>
          ) : (
            <Clock className="size-3 shrink-0" />
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-88 p-3">
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-foreground text-xs font-semibold">
              Origem factual
            </span>
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {itemsCount > 0 ? `${itemsCount} ${itemsWord}` : 'Faixa do ponto'}
            </Badge>
          </div>

          <div className="flex max-h-72 flex-col gap-2 overflow-y-auto overscroll-contain pr-0.5">
            {evidence.punch !== null && punchMeta !== null && (
              <div className="border-border/70 bg-muted/20 flex flex-col gap-1 rounded-md border p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                    Ponto
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium',
                      punchMeta.badgeClass,
                    )}
                  >
                    {punchMeta.label}
                  </span>
                </div>
                {evidence.punch.matchedWindows.length > 0 && (
                  <p className="text-foreground font-mono text-[11px] tabular-nums">
                    Faixa: {evidence.punch.matchedWindows.join(' · ')}
                  </p>
                )}
              </div>
            )}

            {evidence.blocks.length > 0 && (
              <div className="border-border/70 bg-muted/20 flex flex-col gap-1.5 rounded-md border p-2">
                <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                  Intervalos observados
                </span>
                <div className="flex flex-col gap-1.5">
                  {evidence.blocks.map((block) => (
                    <div
                      key={`${block.id}-${block.startTime}-${block.endTime}`}
                      className="flex flex-col gap-0.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-foreground font-medium">
                          {block.source}
                        </span>
                        <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                          {block.startTime}–{block.endTime} ·{' '}
                          {formatDurationCompact(block.seconds)}
                        </span>
                      </div>
                      <p className="text-muted-foreground line-clamp-2 leading-snug break-words">
                        {block.title}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {evidence.events.length > 0 && (
              <div className="border-border/70 bg-muted/20 flex flex-col gap-1.5 rounded-md border p-2">
                <span className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                  Eventos associados
                </span>
                <div className="flex flex-col gap-1.5">
                  {evidence.events.map((eventItem, idx) => (
                    <div
                      key={`${eventItem.source}-${eventItem.time}-${idx}`}
                      className="flex flex-col gap-0.5 text-[11px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-foreground font-medium">
                          {eventItem.source}
                          {eventItem.key !== null && (
                            <span className="text-muted-foreground ml-1 font-mono text-[10px]">
                              #{eventItem.key}
                            </span>
                          )}
                        </span>
                        <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                          {eventItem.time}
                        </span>
                      </div>
                      <p className="text-muted-foreground line-clamp-2 leading-snug break-words">
                        {eventItem.title}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {reason.length > 0 && (
              <p className="text-muted-foreground border-border/50 border-t pt-1.5 text-[11px] leading-snug">
                {reason}
              </p>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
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
  const { resolveBlueprintForConnection, overridesByEntryId } = useQualityGate()
  const commentInputRefs = useRef<Map<string, HTMLInputElement>>(new Map())
  const taskTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map())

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
      if (row.task !== null) {
        map.set(row.task.id, row.task)
      }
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

  const qualityGateInputs = useMemo(
    () =>
      buildRebuildQualityGateEntryInputs(date, rows, activitiesByConnection),
    [activitiesByConnection, date, rows],
  )

  const qualityGateInputsById = useMemo(() => {
    const map = new Map<string, QualityGateEntryInput>()

    for (const input of qualityGateInputs) {
      map.set(input.id, input)
    }

    return map
  }, [qualityGateInputs])

  const rowOverridesById = useMemo(
    () => resolveRebuildRowOverridesById(rows, overridesByEntryId),
    [overridesByEntryId, rows],
  )

  const dayQualityGateEval = useMemo(
    () =>
      evaluateDayQualityGate(
        date,
        qualityGateInputs,
        resolveBlueprintForConnection,
        rowOverridesById,
      ),
    [date, qualityGateInputs, resolveBlueprintForConnection, rowOverridesById],
  )

  const postValidation = useMemo(
    () =>
      evaluateDayClosePostValidation({
        rows,
        validation,
        punchGoalSeconds,
        dayQualityGateEval,
      }),
    [dayQualityGateEval, punchGoalSeconds, rows, validation],
  )

  const handleApplyRowQuickFix = useCallback(
    (rowId: string, fix: QualityGateQuickFix) => {
      onChangeRows(applyQualityGateQuickFixToRows(date, rows, rowId, fix))
    },
    [date, onChangeRows, rows],
  )

  const handleFocusRowComment = useCallback((rowId: string) => {
    commentInputRefs.current.get(rowId)?.focus()
  }, [])

  const handleFocusRowTask = useCallback((rowId: string) => {
    taskTriggerRefs.current.get(rowId)?.focus()
  }, [])

  const handleApplyAllAutoFixable = useCallback(() => {
    const nextRows = applyAllAutoFixableQualityGateFixes(
      date,
      rows,
      dayQualityGateEval,
      qualityGateInputsById,
    )

    let changedCount = 0

    for (let index = 0; index < rows.length; index += 1) {
      const prevRow = rows[index]
      const nextRow = nextRows[index]

      if (
        prevRow !== undefined &&
        nextRow !== undefined &&
        (prevRow.endTime !== nextRow.endTime ||
          prevRow.comment !== nextRow.comment)
      ) {
        changedCount += 1
      }
    }

    onChangeRows(nextRows)

    if (changedCount === 0) {
      return
    }

    const nextValidation = validateAndBuildRebuildDrafts(date, nextRows)
    const label =
      changedCount === 1
        ? '1 entrada de tempo ajustada'
        : `${changedCount} entradas de tempo ajustadas`

    if (nextValidation.overlapRowIds.size > 0) {
      toast.warning(
        `${label} pelas regras de qualidade. Revise os horários marcados com sobreposição.`,
      )
      return
    }

    toast.success(`${label} automaticamente pelas regras de qualidade.`)
  }, [date, dayQualityGateEval, onChangeRows, qualityGateInputsById, rows])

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
    if (
      targetRow.task !== null &&
      nextTask.connectionInstanceId !== targetRow.task.connectionInstanceId
    ) {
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
  const hasQualityGateIssues =
    dayQualityGateEval.totalBlocked > 0 || dayQualityGateEval.totalWarnings > 0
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
              Já registrado:{' '}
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
          {hasQualityGateIssues && (
            <Badge
              variant={
                dayQualityGateEval.totalBlocked > 0 ? 'outline' : 'secondary'
              }
              data-testid="quality-gate-summary-badge"
              className={cn(
                'gap-1 px-2 py-0.5 text-[11px] font-medium tabular-nums',
                dayQualityGateEval.totalBlocked > 0 &&
                  'border-destructive/50 bg-destructive/10 text-destructive',
              )}
            >
              {dayQualityGateEval.totalBlocked > 0 ? (
                <ShieldAlert className="size-3" />
              ) : (
                <AlertTriangle className="text-primary size-3" />
              )}
              {buildQualityGateSummaryLabel(dayQualityGateEval)}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dayQualityGateEval.totalAutoFixable > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={handleApplyAllAutoFixable}
            >
              <Wand2 className="size-3.5" />
              Corrigir auto-fixáveis
            </Button>
          )}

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
      </div>

      {dayQualityGateEval.totalBlocked > 0 && (
        <div
          role="status"
          data-testid="quality-gate-blocked-notice"
          className="border-destructive/40 bg-destructive/10 text-destructive flex items-center gap-2 rounded-md border px-3 py-2 text-xs"
        >
          <ShieldAlert className="size-3.5 shrink-0" />
          <span>
            {dayQualityGateEval.totalBlocked === 1
              ? '1 entrada de tempo está bloqueada pelas regras de qualidade. Você ainda pode aplicar localmente, mas ela ficará retida antes do envio ao servidor até ser corrigida ou justificada.'
              : `${dayQualityGateEval.totalBlocked} entradas de tempo estão bloqueadas pelas regras de qualidade. Você ainda pode aplicar localmente, mas elas ficarão retidas antes do envio ao servidor até serem corrigidas ou justificadas.`}
          </span>
        </div>
      )}

      {validation.overlapRowIds.size > 0 && (
        <div
          role="status"
          data-testid="day-rebuild-overlap-notice"
          className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          <AlertTriangle className="size-3.5 shrink-0" />
          <span>
            {validation.overlapRowIds.size} entradas de tempo possuem horários
            sobrepostos. Ajuste início ou fim para manter a linha do tempo
            contínua.
          </span>
        </div>
      )}

      {postValidation.punchStatus !== 'none' &&
        (postValidation.punchStatus === 'under_goal' ||
          postValidation.punchStatus === 'over_goal') && (
          <div
            role="status"
            data-testid="day-rebuild-punch-divergence"
            className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
          >
            <Clock className="size-3.5 shrink-0" />
            <span>
              {postValidation.punchStatus === 'under_goal'
                ? `Saldo abaixo da meta do ponto em ${formatDurationCompact(Math.abs(postValidation.punchDeltaSeconds))} (fora da tolerância de 5 min).`
                : `Total acima da meta do ponto em ${formatDurationCompact(Math.abs(postValidation.punchDeltaSeconds))} (fora da tolerância de 5 min).`}
            </span>
          </div>
        )}

      {applyDirectly === true && postValidation.tasklessSelectedCount > 0 && (
        <div
          role="alert"
          data-testid="day-rebuild-taskless-alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>
              {postValidation.tasklessSelectedCount === 1
                ? '1 entrada selecionada está sem tarefa vinculada. Entradas sem tarefa só podem ser salvas como sugestões pendentes.'
                : `${postValidation.tasklessSelectedCount} entradas selecionadas estão sem tarefa vinculada. Entradas sem tarefa só podem ser salvas como sugestões pendentes.`}
            </span>
          </span>
          {onChangeApplyDirectly !== undefined && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[11px]"
              onClick={() => onChangeApplyDirectly(false)}
            >
              Salvar como sugestões pendentes
            </Button>
          )}
        </div>
      )}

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
                <th className="w-36 px-2 py-2 text-left">Origem</th>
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
                  row.task !== null
                    ? activitiesByConnection[row.task.connectionInstanceId]
                    : undefined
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
                const rowQualityEval = dayQualityGateEval.entriesById[row.id]
                const hasRowQualityFindings =
                  rowQualityEval !== undefined &&
                  rowQualityEval.findings.some((finding) => !finding.overridden)
                const isRowQualityBlocked =
                  rowQualityEval !== undefined &&
                  rowQualityEval.status === 'blocked'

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
                  originLabel = 'Já registrado'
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
                      (isInvalidRow || isRowQualityBlocked) &&
                        'bg-destructive/5',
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
                        taskId={row.task ? row.task.sourceId : ''}
                        selectedConnectionId={
                          row.task ? row.task.connectionInstanceId : ''
                        }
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
                            ref={(element) => {
                              if (element !== null) {
                                taskTriggerRefs.current.set(row.id, element)
                                return
                              }

                              taskTriggerRefs.current.delete(row.id)
                            }}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isLockedRunning}
                            aria-label={`Ticket da linha ${index + 1}`}
                            title={
                              row.task !== null
                                ? `#${row.task.sourceId} - ${row.task.title}`
                                : 'Selecione uma tarefa antes de enviar ao provedor'
                            }
                            className={cn(
                              'bg-background flex h-7 w-full max-w-[260px] items-center justify-start gap-1.5 px-2 text-xs font-medium shadow-2xs',
                              row.task !== null
                                ? 'border-primary/40 hover:border-primary'
                                : 'border-dashed border-amber-500/60 text-amber-700 hover:border-amber-500 dark:text-amber-300',
                            )}
                          >
                            {row.task !== null ? (
                              <>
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
                              </>
                            ) : (
                              <>
                                <MessageSquareDiff className="size-3.5 shrink-0" />
                                <span className="truncate">
                                  Selecione uma tarefa (pendente)
                                </span>
                              </>
                            )}
                          </Button>
                        }
                      />
                    </td>

                    <td className="px-2 py-2 align-middle whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={originVariant}
                          className="px-1.5 py-0 text-[10px] font-medium"
                        >
                          {originLabel}
                        </Badge>
                        {row.evidence !== undefined && (
                          <RowEvidenceProofPopover
                            rowIndex={index}
                            rowId={row.id}
                            reason={row.reason}
                            evidence={row.evidence}
                          />
                        )}
                      </div>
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
                          ref={(element) => {
                            if (element !== null) {
                              commentInputRefs.current.set(row.id, element)
                              return
                            }

                            commentInputRefs.current.delete(row.id)
                          }}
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
                        {hasRowQualityFindings &&
                          rowQualityEval !== undefined && (
                            <RowQualityGatePopover
                              rowIndex={index}
                              evaluation={rowQualityEval}
                              disabled={isLockedRunning}
                              onApplyQuickFix={(fix) =>
                                handleApplyRowQuickFix(row.id, fix)
                              }
                              onFocusComment={() =>
                                handleFocusRowComment(row.id)
                              }
                              onFocusTask={() => handleFocusRowTask(row.id)}
                            />
                          )}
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
                  Aplicar diretamente como entradas de tempo do dia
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
