'use client'

import {
  buildPrefixedTaskReferenceComment,
  evaluateDayQualityGate,
  QUALITY_GATE_BLOCKED_ERROR_KEY,
  type QualityGateDayEvaluation,
  type QualityGateEntryEvaluation,
  type QualityGateEntryInput,
  type QualityGateOverrideReceipt,
  type QualityGateQuickFix,
} from '@rastrokit/application'
import { useQueryClient } from '@tanstack/react-query'
import React, { useCallback, useMemo, useRef } from 'react'
import { toast } from 'sonner'

import { useHostBridge } from '@/hooks'
import { useQualityGate } from '@/hooks/use-quality-gate'
import {
  requeueUnblockedQualityGateEntries,
  toQualityGateEntryInput,
} from '@/lib/quality-gate-storage'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import {
  type EntryPersistenceInput,
  requestEntryPersistenceBatch,
} from '@/local-runtime/persistence-client'
import {
  extractPureTaskId,
  getEntryLocalDayKey,
  getLocalDayKey,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'
import type { AppDatabase } from '@/stores/sync-store/types'
import { useSyncStore } from '@/stores/syncStore'

const EMPTY_ENTRIES: SyncTimeEntryRxDBDTO[] = []
const EMPTY_DRAFTS: SuggestionRow[] = []
const EMPTY_DAY_QUALITY_GATES: Readonly<
  Record<string, QualityGateDayEvaluation>
> = {}

export function groupEntriesByLocalDayKey<T extends SyncTimeEntryRxDBDTO>(
  items: readonly T[],
): Record<string, T[]> {
  const buckets: Record<string, T[]> = {}

  for (const item of items) {
    const dayKey = getEntryLocalDayKey(item)

    if (!dayKey) {
      continue
    }

    const list = buckets[dayKey]

    if (list) {
      list.push(item)
      continue
    }

    buckets[dayKey] = [item]
  }

  return buckets
}

export function resolveActivityNameForEntry(
  entry: SyncTimeEntryRxDBDTO,
  activitiesByConnection: Record<string, SyncMetadataItem[]>,
  activities: SyncMetadataItem[],
): string | undefined {
  const activityId = entry.activity?.id ? entry.activity.id : ''

  if (activityId.length > 0) {
    const connectionActivities =
      entry.connectionInstanceId &&
      activitiesByConnection[entry.connectionInstanceId]
        ? activitiesByConnection[entry.connectionInstanceId]
        : activities
    const found = connectionActivities.find((item) => item.id === activityId)

    if (found && found.name.trim().length > 0) {
      return found.name
    }
  }

  if (entry.activity?.name && entry.activity.name.trim().length > 0) {
    return entry.activity.name
  }

  return undefined
}

export function buildAutoFixUpdatesForEntry(
  row: SuggestionRow,
  evaluation: QualityGateEntryEvaluation,
  task?: SyncTaskRxDBDTO,
  activityName?: string,
): Partial<SyncTimeEntryRxDBDTO> | null {
  const updates: Partial<SyncTimeEntryRxDBDTO> = {}
  let hasUpdates = false
  let selectedDurationTargetSeconds = 0
  let sanitizedComment: string | null = null
  let prefixedComment: string | null = null
  let needsTaskReferencePrefix = false

  for (const finding of evaluation.findings) {
    if (finding.overridden) continue

    for (const quickFix of finding.quickFixes) {
      switch (quickFix.kind) {
        case 'round_duration':
        case 'adjust_min_duration': {
          if (quickFix.targetSeconds > selectedDurationTargetSeconds) {
            selectedDurationTargetSeconds = quickFix.targetSeconds
            updates.timeSpent = Number(
              (quickFix.targetSeconds / 3600).toFixed(4),
            )

            if (quickFix.newEndDate !== null) {
              updates.endDate = quickFix.newEndDate
            }

            hasUpdates = true
          }

          break
        }

        case 'sanitize_comment': {
          sanitizedComment = quickFix.sanitizedComment
          break
        }

        case 'prefix_task_reference': {
          prefixedComment = quickFix.updatedComment
          needsTaskReferencePrefix = true
          break
        }

        default:
          break
      }
    }
  }

  if (sanitizedComment !== null && needsTaskReferencePrefix) {
    const pureTaskId = extractPureTaskId(row.task?.id)
    const sanitizedEntry: SyncTimeEntryRxDBDTO = {
      ...row,
      task: { id: pureTaskId },
      comments: sanitizedComment,
    }
    const sanitizedInput = toQualityGateEntryInput(
      sanitizedEntry,
      task,
      activityName,
    )
    const composedComment = buildPrefixedTaskReferenceComment(sanitizedInput)

    updates.comments =
      composedComment !== null ? composedComment : sanitizedComment
    hasUpdates = true
  }

  if (sanitizedComment !== null && !needsTaskReferencePrefix) {
    updates.comments = sanitizedComment
    hasUpdates = true
  }

  if (sanitizedComment === null && prefixedComment !== null) {
    updates.comments = prefixedComment
    hasUpdates = true
  }

  if (!hasUpdates) {
    return null
  }

  return updates
}

export interface UseTimeEntriesQualityGateParams {
  readonly db: AppDatabase | null | undefined
  readonly days: readonly Date[]
  readonly entriesByDay: Readonly<Record<string, SyncTimeEntryRxDBDTO[]>>
  readonly draftsByDay: Readonly<Record<string, SuggestionRow[]>>
  readonly tempDataByDay: Readonly<
    Record<string, Record<string, Partial<SyncTimeEntryRxDBDTO>>>
  >
  readonly tasksById: Record<string, SyncTaskRxDBDTO>
  readonly activitiesByConnection: Record<string, SyncMetadataItem[]>
  readonly activities: SyncMetadataItem[]
  readonly memberIdsByConnection: Record<string, string>
  readonly handleSaveRow: (id: string) => Promise<void>
  readonly handleSaveRowsBatch: (ids: readonly string[]) => Promise<void>
  readonly handleDirectUpdateRow: (
    id: string,
    updates: Partial<SyncTimeEntryRxDBDTO>,
  ) => Promise<boolean>
  readonly handleDeleteEntry: (id: string) => Promise<void>
  readonly handleAcceptSuggestion: (
    row: SuggestionRow,
    confirmedOverlapToken?: string,
  ) => Promise<boolean>
  readonly handleAcceptAllSuggestions: (
    suggestions: SuggestionRow[],
  ) => Promise<void>
  readonly setEditingRows: React.Dispatch<
    React.SetStateAction<Record<string, boolean>>
  >
  readonly setTempData: React.Dispatch<
    React.SetStateAction<Record<string, Partial<SyncTimeEntryRxDBDTO>>>
  >
  readonly setRowBeingEdited: (id: string | null) => void
  readonly setTaskLookupOpen: (open: boolean) => void
  readonly setFocusedRowId?: (id: string | null) => void
}

export function useTimeEntriesQualityGate({
  db,
  days,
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
}: UseTimeEntriesQualityGateParams) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const forceSync = useSyncStore((state) => state.forceSync)
  const {
    hasAnyActiveBlueprint,
    overridesByEntryId,
    resolveBlueprintForConnection,
    approveEntryOverride,
  } = useQualityGate()

  const hasAnyQualityGateRetention = useMemo(() => {
    for (const list of Object.values(entriesByDay)) {
      for (const entry of list) {
        if (
          entry.syncStatus === 'error' &&
          entry.syncFailure?.messageKey === QUALITY_GATE_BLOCKED_ERROR_KEY
        ) {
          return true
        }
      }
    }

    return false
  }, [entriesByDay])

  const shouldShowQualityGateColumn =
    hasAnyActiveBlueprint || hasAnyQualityGateRetention

  const dayEvaluationCacheRef = useRef<
    Map<
      string,
      {
        readonly persisted: SyncTimeEntryRxDBDTO[] | undefined
        readonly drafts: SuggestionRow[] | undefined
        readonly dayTemp:
          Record<string, Partial<SyncTimeEntryRxDBDTO>> | undefined
        readonly tasksById: Record<string, SyncTaskRxDBDTO>
        readonly activitiesByConnection: Record<string, SyncMetadataItem[]>
        readonly activities: SyncMetadataItem[]
        readonly resolveBlueprintForConnection: typeof resolveBlueprintForConnection
        readonly overridesByEntryId: typeof overridesByEntryId
        readonly evaluation: QualityGateDayEvaluation | null
      }
    >
  >(new Map())

  const dayQualityGateByDayKey = useMemo<
    Readonly<Record<string, QualityGateDayEvaluation>>
  >(() => {
    if (!hasAnyActiveBlueprint) {
      dayEvaluationCacheRef.current.clear()
      return EMPTY_DAY_QUALITY_GATES
    }

    const previousCache = dayEvaluationCacheRef.current
    const nextCache = new Map<
      string,
      {
        readonly persisted: SyncTimeEntryRxDBDTO[] | undefined
        readonly drafts: SuggestionRow[] | undefined
        readonly dayTemp:
          Record<string, Partial<SyncTimeEntryRxDBDTO>> | undefined
        readonly tasksById: Record<string, SyncTaskRxDBDTO>
        readonly activitiesByConnection: Record<string, SyncMetadataItem[]>
        readonly activities: SyncMetadataItem[]
        readonly resolveBlueprintForConnection: typeof resolveBlueprintForConnection
        readonly overridesByEntryId: typeof overridesByEntryId
        readonly evaluation: QualityGateDayEvaluation | null
      }
    >()
    const evaluations: Record<string, QualityGateDayEvaluation> = {}

    for (const day of days) {
      const dayKey = getLocalDayKey(day)
      const persisted = entriesByDay[dayKey]
      const drafts = draftsByDay[dayKey]
      const dayTemp = tempDataByDay[dayKey]
      const cached = previousCache.get(dayKey)

      if (
        cached !== undefined &&
        cached.persisted === persisted &&
        cached.drafts === drafts &&
        cached.dayTemp === dayTemp &&
        cached.tasksById === tasksById &&
        cached.activitiesByConnection === activitiesByConnection &&
        cached.activities === activities &&
        cached.resolveBlueprintForConnection ===
          resolveBlueprintForConnection &&
        cached.overridesByEntryId === overridesByEntryId
      ) {
        nextCache.set(dayKey, cached)

        if (cached.evaluation !== null) {
          evaluations[dayKey] = cached.evaluation
        }

        continue
      }

      const inputs: QualityGateEntryInput[] = []

      if (persisted) {
        for (const entry of persisted) {
          const tempPatch = dayTemp ? dayTemp[entry.id] : undefined
          const mergedEntry: SyncTimeEntryRxDBDTO = tempPatch
            ? { ...entry, ...tempPatch }
            : entry
          const connId = mergedEntry.connectionInstanceId
            ? mergedEntry.connectionInstanceId
            : ''
          const pureTaskId = extractPureTaskId(mergedEntry.task?.id)
          const task =
            connId && pureTaskId
              ? tasksById[`${connId}::${pureTaskId}`]
              : undefined
          const activityName = resolveActivityNameForEntry(
            mergedEntry,
            activitiesByConnection,
            activities,
          )

          inputs.push(
            toQualityGateEntryInput(
              { ...mergedEntry, task: { id: pureTaskId } },
              task,
              activityName,
            ),
          )
        }
      }

      if (drafts) {
        for (const draft of drafts) {
          const tempPatch = dayTemp ? dayTemp[draft.id] : undefined
          const mergedDraft: SuggestionRow = tempPatch
            ? { ...draft, ...tempPatch }
            : draft

          if ((mergedDraft.timeSpent ? mergedDraft.timeSpent : 0) <= 0) {
            continue
          }

          const connId = mergedDraft.connectionInstanceId
            ? mergedDraft.connectionInstanceId
            : ''
          const pureTaskId = extractPureTaskId(mergedDraft.task?.id)
          const task =
            connId && pureTaskId
              ? tasksById[`${connId}::${pureTaskId}`]
              : undefined
          const activityName = resolveActivityNameForEntry(
            mergedDraft,
            activitiesByConnection,
            activities,
          )

          inputs.push({
            ...toQualityGateEntryInput(
              { ...mergedDraft, task: { id: pureTaskId } },
              task,
              activityName,
            ),
            isDraft: true,
          })
        }
      }

      const evaluation =
        inputs.length === 0
          ? null
          : evaluateDayQualityGate(
              dayKey,
              inputs,
              resolveBlueprintForConnection,
              overridesByEntryId,
            )

      nextCache.set(dayKey, {
        persisted,
        drafts,
        dayTemp,
        tasksById,
        activitiesByConnection,
        activities,
        resolveBlueprintForConnection,
        overridesByEntryId,
        evaluation,
      })

      if (evaluation !== null) {
        evaluations[dayKey] = evaluation
      }
    }

    dayEvaluationCacheRef.current = nextCache
    return evaluations
  }, [
    hasAnyActiveBlueprint,
    days,
    entriesByDay,
    draftsByDay,
    tempDataByDay,
    tasksById,
    activitiesByConnection,
    activities,
    resolveBlueprintForConnection,
    overridesByEntryId,
  ])

  const requeuePeerBlockedEntries = useCallback(async () => {
    if (!hasAnyActiveBlueprint || !db) return

    const releasedConnectionIds = await requeueUnblockedQualityGateEntries(db)

    if (!forceSync) return

    for (const connId of releasedConnectionIds) {
      void forceSync(connId, 'push')
    }
  }, [hasAnyActiveBlueprint, db, forceSync])

  const handleSaveRowWithQualityGate = useCallback(
    async (id: string) => {
      await handleSaveRow(id)
      await requeuePeerBlockedEntries()
    },
    [handleSaveRow, requeuePeerBlockedEntries],
  )

  const handleSaveRowsBatchWithQualityGate = useCallback(
    async (ids: readonly string[]) => {
      await handleSaveRowsBatch(ids)
      await requeuePeerBlockedEntries()
    },
    [handleSaveRowsBatch, requeuePeerBlockedEntries],
  )

  const handleDirectUpdateRowWithQualityGate = useCallback(
    async (id: string, updates: Partial<SyncTimeEntryRxDBDTO>) => {
      const updated = await handleDirectUpdateRow(id, updates)

      if (updated) {
        await requeuePeerBlockedEntries()
      }

      return updated
    },
    [handleDirectUpdateRow, requeuePeerBlockedEntries],
  )

  const handleDeleteEntryWithQualityGate = useCallback(
    async (id: string) => {
      await handleDeleteEntry(id)
      await requeuePeerBlockedEntries()
    },
    [handleDeleteEntry, requeuePeerBlockedEntries],
  )

  const handleAcceptSuggestionWithQualityGate = useCallback(
    async (row: SuggestionRow, confirmedOverlapToken?: string) => {
      const accepted = await handleAcceptSuggestion(row, confirmedOverlapToken)

      if (accepted) {
        await requeuePeerBlockedEntries()
      }

      return accepted
    },
    [handleAcceptSuggestion, requeuePeerBlockedEntries],
  )

  const handleAcceptAllSuggestionsWithQualityGate = useCallback(
    async (suggestions: SuggestionRow[]) => {
      await handleAcceptAllSuggestions(suggestions)
      await requeuePeerBlockedEntries()
    },
    [handleAcceptAllSuggestions, requeuePeerBlockedEntries],
  )

  const handleApplyQualityGateQuickFix = useCallback(
    async (row: SuggestionRow, fix: QualityGateQuickFix) => {
      switch (fix.kind) {
        case 'round_duration':
        case 'adjust_min_duration': {
          const timeSpent = Number((fix.targetSeconds / 3600).toFixed(4))
          const updates: Partial<SyncTimeEntryRxDBDTO> =
            fix.newEndDate !== null
              ? { timeSpent, endDate: fix.newEndDate }
              : { timeSpent }

          const updated = await handleDirectUpdateRow(row.id, updates)

          if (!updated) return

          if (!row.isDraft) {
            if (forceSync && row.connectionInstanceId) {
              void forceSync(row.connectionInstanceId, 'push')
            }

            await requeuePeerBlockedEntries()
          }

          toast.success('Duração ajustada pelas regras de qualidade')
          return
        }

        case 'sanitize_comment': {
          const updated = await handleDirectUpdateRow(row.id, {
            comments: fix.sanitizedComment,
          })

          if (!updated) return

          if (!row.isDraft) {
            if (forceSync && row.connectionInstanceId) {
              void forceSync(row.connectionInstanceId, 'push')
            }

            await requeuePeerBlockedEntries()
          }

          toast.success('Comentário ajustado pelas regras de qualidade')
          return
        }

        case 'prefix_task_reference': {
          const updated = await handleDirectUpdateRow(row.id, {
            comments: fix.updatedComment,
          })

          if (!updated) return

          if (!row.isDraft) {
            if (forceSync && row.connectionInstanceId) {
              void forceSync(row.connectionInstanceId, 'push')
            }

            await requeuePeerBlockedEntries()
          }

          toast.success('Referência da tarefa inserida no comentário')
          return
        }

        case 'focus_comment': {
          if (setFocusedRowId) {
            setFocusedRowId(row.id)
          }

          setEditingRows((prev) => ({
            ...prev,
            [row.id]: true,
          }))

          if (fix.suggestedComment !== null) {
            const suggested = fix.suggestedComment

            setTempData((prev) => ({
              ...prev,
              [row.id]: {
                ...prev[row.id],
                comments: suggested,
              },
            }))
          }

          if (typeof window !== 'undefined') {
            window.requestAnimationFrame(() => {
              const commentInput = document.querySelector<HTMLInputElement>(
                `tr[data-entry-id="${row.id}"] input[data-testid="time-entry-comment-input"]`,
              )
              commentInput?.focus()
            })
          }

          return
        }

        case 'change_task': {
          if (setFocusedRowId) {
            setFocusedRowId(row.id)
          }

          setRowBeingEdited(row.id)
          setEditingRows((prev) => ({
            ...prev,
            [row.id]: true,
          }))
          setTaskLookupOpen(true)
          return
        }

        case 'split_entry': {
          if (row.isDraft) {
            toast.info('Salve o rascunho antes de dividir em blocos')
            return
          }

          if (!db) {
            toast.error('Banco local indisponível para dividir a entrada')
            return
          }

          const [firstPart, ...remainingParts] = fix.parts

          if (!firstPart) return

          const firstTimeSpent = Number(
            (firstPart.durationSeconds / 3600).toFixed(4),
          )

          const firstUpdated = await handleDirectUpdateRow(row.id, {
            startDate: firstPart.startDate,
            endDate: firstPart.endDate,
            timeSpent: firstTimeSpent,
            comments: firstPart.comments,
          })

          if (!firstUpdated) return

          const connId = row.connectionInstanceId
            ? row.connectionInstanceId
            : ''
          const dsId = row.dataSourceId ? row.dataSourceId : 'default'
          const pureTaskId = extractPureTaskId(row.task?.id)
          const activityId = row.activity?.id ? row.activity.id : ''
          const activityName = resolveActivityNameForEntry(
            row,
            activitiesByConnection,
            activities,
          )
          let userId = 'local-user'

          if (row.user?.id && row.user.id.trim().length > 0) {
            userId = row.user.id
          }

          if (
            userId === 'local-user' &&
            connId &&
            memberIdsByConnection[connId]
          ) {
            userId = memberIdsByConnection[connId]
          }

          const isRemoteCandidate = Boolean(
            pureTaskId &&
            connId &&
            connId !== '0' &&
            activityId.trim().length > 0,
          )
          const batchInsertInputs: (EntryPersistenceInput & {
            readonly commandId?: string
          })[] = []
          const newEntriesById = new Map<string, SyncTimeEntryRxDBDTO>()

          for (const part of remainingParts) {
            const now = new Date().toISOString()
            const newEntryId = crypto.randomUUID()
            const newEntry: SyncTimeEntryRxDBDTO = {
              id: newEntryId,
              dataSourceId: dsId,
              connectionInstanceId: connId,
              syncStatus: isRemoteCandidate ? 'pending_push' : 'local_only',
              syncError: null,
              syncFailure: null,
              remoteId: null,
              lastPulledAt: null,
              lastPushedAt: null,
              task: { id: pureTaskId },
              taskData: row.taskData,
              activity: { id: activityId, name: activityName },
              user: { id: userId, name: row.user?.name },
              startDate: part.startDate,
              endDate: part.endDate,
              timeSpent: Number((part.durationSeconds / 3600).toFixed(4)),
              comments: part.comments,
              timeStatus: 'finished',
              type: row.type ? row.type : 'manual',
              source: row.source ? row.source : 'manual',
              createdAt: now,
              updatedAt: now,
              _deleted: false,
            }

            newEntriesById.set(newEntry.id, newEntry)
            batchInsertInputs.push({
              action: 'insertRecord',
              entryId: newEntry.id,
              record: newEntry,
              commandId: `${newEntry.id}:create`,
            })
          }

          const batchInsertion = await requestEntryPersistenceBatch(
            bridge,
            db,
            batchInsertInputs,
          )

          if (batchInsertion.isFailure()) {
            toast.error(batchInsertion.failure.messageKey)
            return
          }

          const createdRecords: SyncTimeEntryRxDBDTO[] = []

          for (const item of batchInsertion.success) {
            if (!item.ok) {
              toast.error(item.error.messageKey)
              return
            }

            const fallbackRecord = newEntriesById.get(item.entryId)
            const persistedRecord = item.record ? item.record : fallbackRecord
            if (!persistedRecord) continue

            createdRecords.push(persistedRecord)
            bridge.events.emit('time-entry:sync', persistedRecord)
          }

          if (createdRecords.length > 0) {
            queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
              { queryKey: ['time-entries-range'] },
              (previous) => {
                if (!previous) return [...createdRecords]
                const existingIds = new Set(previous.map((item) => item.id))
                const additions = createdRecords.filter(
                  (item) => !existingIds.has(item.id),
                )
                return [...additions, ...previous]
              },
            )
          }

          if (forceSync && connId && isRemoteCandidate) {
            void forceSync(connId, 'push')
          }

          await requeuePeerBlockedEntries()

          toast.success(
            `Entrada dividida em ${fix.parts.length} blocos com sucesso`,
          )
          return
        }
      }
    },
    [
      activities,
      activitiesByConnection,
      bridge,
      db,
      forceSync,
      handleDirectUpdateRow,
      memberIdsByConnection,
      queryClient,
      requeuePeerBlockedEntries,
      setEditingRows,
      setFocusedRowId,
      setRowBeingEdited,
      setTaskLookupOpen,
      setTempData,
    ],
  )

  const handleApproveQualityGateOverride = useCallback(
    async (receipt: QualityGateOverrideReceipt) => {
      const saved = await approveEntryOverride(receipt)

      if (!saved) {
        toast.error(
          'Não foi possível registrar a justificativa das regras de qualidade',
        )
        return
      }

      toast.success('Justificativa registrada. Entrada liberada para envio.')
    },
    [approveEntryOverride],
  )

  const autoFixContextRef = useRef({
    dayQualityGateByDayKey,
    entriesByDay,
    draftsByDay,
    tasksById,
    activitiesByConnection,
    activities,
  })
  autoFixContextRef.current = {
    dayQualityGateByDayKey,
    entriesByDay,
    draftsByDay,
    tasksById,
    activitiesByConnection,
    activities,
  }

  const handleAutoFixDayQualityGate = useCallback(
    async (dayKey: string) => {
      const ctx = autoFixContextRef.current
      const dayEvaluation = ctx.dayQualityGateByDayKey[dayKey]

      if (!dayEvaluation) return

      const dayPersistedEntries = ctx.entriesByDay[dayKey]
        ? ctx.entriesByDay[dayKey]
        : EMPTY_ENTRIES
      const dayDraftEntries = ctx.draftsByDay[dayKey]
        ? ctx.draftsByDay[dayKey]
        : EMPTY_DRAFTS
      const rowsById = new Map<string, SuggestionRow>()

      for (const entry of dayPersistedEntries) {
        rowsById.set(entry.id, entry)
      }

      for (const draft of dayDraftEntries) {
        rowsById.set(draft.id, draft)
      }

      let attemptedCount = 0
      let fixedEntriesCount = 0
      const touchedConnectionIds = new Set<string>()
      const persistedBatchEdits: EntryPersistenceInput[] = []
      const persistedRowsById = new Map<string, SuggestionRow>()
      const draftFixes: Array<{
        readonly row: SuggestionRow
        readonly updates: Partial<SyncTimeEntryRxDBDTO>
      }> = []

      for (const [entryId, evaluation] of Object.entries(
        dayEvaluation.entriesById,
      )) {
        const row = rowsById.get(entryId)

        if (!row) continue

        const connId = row.connectionInstanceId ? row.connectionInstanceId : ''
        const pureTaskId = extractPureTaskId(row.task?.id)
        const task =
          connId && pureTaskId
            ? ctx.tasksById[`${connId}::${pureTaskId}`]
            : undefined
        const activityName = resolveActivityNameForEntry(
          row,
          ctx.activitiesByConnection,
          ctx.activities,
        )
        const updates = buildAutoFixUpdatesForEntry(
          row,
          evaluation,
          task,
          activityName,
        )

        if (updates === null) continue

        attemptedCount += 1

        if (row.isDraft) {
          draftFixes.push({ row, updates })
          continue
        }

        persistedRowsById.set(row.id, row)
        persistedBatchEdits.push({
          action: 'editRecord',
          entryId: row.id,
          changes: updates,
        })
      }

      for (const draftFix of draftFixes) {
        const updated = await handleDirectUpdateRow(
          draftFix.row.id,
          draftFix.updates,
        )

        if (updated) {
          fixedEntriesCount += 1
        }
      }

      if (persistedBatchEdits.length > 0 && db) {
        const batchResult = await requestEntryPersistenceBatch(
          bridge,
          db,
          persistedBatchEdits,
        )

        if (batchResult.isSuccess()) {
          const updatedRecords = new Map<string, SyncTimeEntryRxDBDTO>()

          for (const item of batchResult.success) {
            if (!item.ok || !item.record) continue

            fixedEntriesCount += 1
            updatedRecords.set(item.entryId, item.record)
            const sourceRow = persistedRowsById.get(item.entryId)

            if (sourceRow?.connectionInstanceId) {
              touchedConnectionIds.add(sourceRow.connectionInstanceId)
            }
          }

          if (updatedRecords.size > 0) {
            queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
              { queryKey: ['time-entries-range'] },
              (previous) => {
                if (!previous) return Array.from(updatedRecords.values())
                return previous.map((entry) => {
                  const updated = updatedRecords.get(entry.id)
                  return updated ? updated : entry
                })
              },
            )
          }
        }
      }

      if (fixedEntriesCount > 0) {
        if (forceSync) {
          for (const connId of touchedConnectionIds) {
            void forceSync(connId, 'push')
          }
        }

        await requeuePeerBlockedEntries()

        const suffix =
          fixedEntriesCount === 1
            ? 'entrada corrigida automaticamente'
            : 'entradas corrigidas automaticamente'
        toast.success(
          `${fixedEntriesCount} ${suffix} pelas regras de qualidade`,
        )
        return
      }

      if (attemptedCount === 0) {
        toast.info('Nenhuma correção automática disponível para este dia.')
      }
    },
    [
      bridge,
      db,
      forceSync,
      handleDirectUpdateRow,
      queryClient,
      requeuePeerBlockedEntries,
    ],
  )

  return {
    hasAnyActiveBlueprint,
    shouldShowQualityGateColumn,
    dayQualityGateByDayKey,
    requeuePeerBlockedEntries,
    handleSaveRowWithQualityGate,
    handleSaveRowsBatchWithQualityGate,
    handleDirectUpdateRowWithQualityGate,
    handleDeleteEntryWithQualityGate,
    handleAcceptSuggestionWithQualityGate,
    handleAcceptAllSuggestionsWithQualityGate,
    handleApplyQualityGateQuickFix,
    handleApproveQualityGateOverride,
    handleAutoFixDayQualityGate,
  }
}
