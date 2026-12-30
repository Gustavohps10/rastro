import type {
  ConflictingTimeEntry,
  LocalRuntimeUnitCommand,
  TimeInterval,
} from '@rastrokit/application'
import { useQueryClient } from '@tanstack/react-query'
import { addSeconds, parseISO } from 'date-fns'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { useHostBridge } from '@/hooks'
import { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import {
  type EntryPersistenceInput,
  getDatabaseScope,
  requestEntryPersistence,
  requestEntryPersistenceBatch,
} from '@/local-runtime/persistence-client'
import {
  cleanTaskId,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'
import { useConflictModalStore } from '@/stores/conflictModalStore'
import type { PendingTimeEntryDraft } from '@/stores/pendingTimeEntryDraftStore'
import { AppDatabase, useSyncStore } from '@/stores/syncStore'
import { useTimeEntryStore } from '@/stores/timeEntryStore'

export interface PendingOverlapResolution {
  readonly row: SuggestionRow
  readonly conflicts: readonly ConflictingTimeEntry[]
  readonly conflictToken: string
  readonly targetInterval?: TimeInterval
}

export function selectFresherCachedEntry(
  cached: SyncTimeEntryRxDBDTO,
  persisted: SyncTimeEntryRxDBDTO,
): SyncTimeEntryRxDBDTO {
  if (cached.updatedAt > persisted.updatedAt) {
    return cached
  }

  const pushAlreadyAdvanced =
    cached.updatedAt === persisted.updatedAt &&
    persisted.syncStatus === 'pending_push' &&
    cached.syncStatus !== 'pending_push' &&
    cached.syncStatus !== 'local_only'

  if (pushAlreadyAdvanced) {
    return cached
  }

  return persisted
}

export function useTimeEntryMutations(
  db: AppDatabase | null | undefined,
  memberIdsByConnection: Record<string, string>,
) {
  const queryClient = useQueryClient()
  const bridge = useHostBridge()
  const forceSync = useSyncStore((s) => s.forceSync)
  const activeTimeEntry = useTimeEntryStore((s) => s.active)
  const setActive = useTimeEntryStore((s) => s.setActive)
  const clearActive = useTimeEntryStore((s) => s.clear)

  const [draftEntries, setDraftEntries] = useState<SuggestionRow[]>([])
  const [editingRows, setEditingRows] = useState<Record<string, boolean>>({})
  const [pendingOverlapResolution, setPendingOverlapResolution] =
    useState<PendingOverlapResolution | null>(null)
  const [tempData, setTempDataState] = useState<
    Record<string, Partial<SyncTimeEntryRxDBDTO>>
  >({})
  const [rowBeingEdited, setRowBeingEdited] = useState<string | null>(null)
  const [taskLookupOpen, setTaskLookupOpen] = useState(false)

  const tempDataRef = useRef(tempData)
  tempDataRef.current = tempData

  const setTempData = useCallback(
    (
      updater:
        | Record<string, Partial<SyncTimeEntryRxDBDTO>>
        | ((
            prev: Record<string, Partial<SyncTimeEntryRxDBDTO>>,
          ) => Record<string, Partial<SyncTimeEntryRxDBDTO>>),
    ) => {
      const next =
        typeof updater === 'function' ? updater(tempDataRef.current) : updater
      tempDataRef.current = next
      setTempDataState(next)
    },
    [],
  )

  const draftEntriesRef = useRef(draftEntries)
  draftEntriesRef.current = draftEntries

  const savingRowsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!bridge?.events?.on) return

    const unsub = bridge.events.on<SyncTimeEntryRxDBDTO>(
      'time-entry:conflict-resolved',
      (updatedEntry) => {
        if (!updatedEntry?.id) return
        const targetId = updatedEntry.id

        setTempData((prev) => {
          const next = { ...prev }
          delete next[targetId]
          Object.keys(next).forEach((k) => {
            if (k.endsWith(targetId)) {
              delete next[k]
            }
          })
          return next
        })

        setEditingRows((prev) => {
          const next = { ...prev }
          delete next[targetId]
          Object.keys(next).forEach((k) => {
            if (k.endsWith(targetId)) {
              delete next[k]
            }
          })
          return next
        })
      },
    )

    return () => unsub?.()
  }, [bridge])

  const getRowData = useCallback((id: string) => {
    return tempDataRef.current[id]
  }, [])

  const handleDuplicateEntry = useCallback(
    (sourceRow: SuggestionRow) => {
      const draftId = crypto.randomUUID()

      const rawTaskId = sourceRow.taskData?.sourceId
        ? sourceRow.taskData.sourceId
        : sourceRow.task?.id
          ? sourceRow.task.id
          : ''
      const sanitizedTaskId = cleanTaskId(rawTaskId)

      const activityId = sourceRow.activity?.id ? sourceRow.activity.id : ''
      const activityName = sourceRow.activity?.name

      const connId = sourceRow.connectionInstanceId
        ? sourceRow.connectionInstanceId
        : ''
      const dsId = sourceRow.dataSourceId ? sourceRow.dataSourceId : 'default'

      let memberId = 'local-user'
      if (connId && memberIdsByConnection[connId]) {
        memberId = memberIdsByConnection[connId]
      } else if (sourceRow.user?.id) {
        memberId = sourceRow.user.id
      }

      const timeSpent =
        sourceRow.timeSpent !== undefined ? sourceRow.timeSpent : 0
      const now = new Date().toISOString()
      const startDate = sourceRow.startDate ? sourceRow.startDate : now
      let endDate = sourceRow.endDate
      if (!endDate || endDate === startDate) {
        const startDateObj = parseISO(startDate)
        endDate = addSeconds(
          startDateObj,
          Math.round(timeSpent * 3600),
        ).toISOString()
      }

      const draftRow: SuggestionRow = {
        id: draftId,
        remoteId: null,
        connectionInstanceId: connId,
        dataSourceId: dsId,
        syncStatus: 'local_only',
        lastPulledAt: null,
        lastPushedAt: null,
        task: { id: sanitizedTaskId },
        taskData: sourceRow.taskData,
        activity: { id: activityId, name: activityName },
        user: { id: memberId, name: sourceRow.user?.name },
        startDate,
        endDate,
        timeSpent,
        comments: sourceRow.comments ? sourceRow.comments : '',
        timeStatus: 'finished',
        type: sourceRow.type ? sourceRow.type : 'manual',
        isDraft: true,
        createdAt: now,
        updatedAt: now,
        _deleted: false,
        subRows: [],
      }

      setDraftEntries((prev) => [...prev, draftRow])
      setEditingRows((prev) => ({ ...prev, [draftId]: true }))
      setTempData((prev) => ({
        ...prev,
        [draftId]: {
          connectionInstanceId: connId,
          dataSourceId: dsId,
          task: { id: sanitizedTaskId },
          taskData: sourceRow.taskData,
          activity: { id: activityId, name: activityName },
          startDate,
          endDate,
          timeSpent,
          comments: sourceRow.comments ? sourceRow.comments : '',
        },
      }))
    },
    [memberIdsByConnection],
  )

  const handleAddNewEntry = useCallback(
    (
      day: Date,
      parentTask?: { id: string },
      prefill?: PendingTimeEntryDraft,
    ) => {
      const draftId = crypto.randomUUID()
      const startOfDayIso = day.toISOString()
      const startDateIso = prefill ? prefill.startDate : startOfDayIso
      const endDateIso = prefill ? prefill.endDate : startOfDayIso
      const timeSpentHours = prefill
        ? Number((prefill.durationSeconds / 3600).toFixed(4))
        : 0
      const initialComments = prefill ? prefill.comments : ''
      const initialTaskId = prefill?.taskId
        ? prefill.taskId
        : parentTask
          ? parentTask.id
          : ''

      const availableConnKeys = Object.keys(memberIdsByConnection).filter(
        (k) => k !== '0' && k !== '',
      )
      const defaultConnId = availableConnKeys[0] ? availableConnKeys[0] : ''
      const defaultUserId =
        defaultConnId && memberIdsByConnection[defaultConnId]
          ? memberIdsByConnection[defaultConnId]
          : 'local-user'

      const draftRow: SuggestionRow = {
        id: draftId,
        _deleted: false,
        connectionInstanceId: defaultConnId,
        dataSourceId: '',
        syncStatus: 'local_only',
        lastPulledAt: null,
        lastPushedAt: null,
        task: { id: initialTaskId },
        activity: { id: '' },
        user: { id: defaultUserId },
        startDate: startDateIso,
        endDate: endDateIso,
        timeSpent: timeSpentHours,
        timeStatus: 'finished',
        comments: initialComments,
        type: 'manual',
        isDraft: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        subRows: [],
      }

      setDraftEntries((prev) => [...prev, draftRow])
      setEditingRows((prev) => ({ ...prev, [draftId]: true }))
      setTempData((prev) => ({
        ...prev,
        [draftId]: {
          task: { id: initialTaskId },
          activity: { id: '' },
          comments: initialComments,
          timeSpent: timeSpentHours,
          startDate: startDateIso,
          endDate: endDateIso,
        },
      }))

      return draftId
    },
    [memberIdsByConnection],
  )

  const handleCancelEdit = useCallback(async (rowId: string) => {
    // 1. Remove drafts
    setDraftEntries((prev) => prev.filter((d) => d.id !== rowId))

    // 2. Clear editing state
    setEditingRows((prev) => {
      const next = { ...prev }
      delete next[rowId]
      Object.keys(next).forEach((k) => {
        if (k === rowId || k.endsWith(rowId) || rowId.endsWith(k)) {
          delete next[k]
        }
      })
      return next
    })

    // 3. Clear temp data
    setTempData((prev) => {
      const next = { ...prev }
      delete next[rowId]
      Object.keys(next).forEach((k) => {
        if (k === rowId || k.endsWith(rowId) || rowId.endsWith(k)) {
          delete next[k]
        }
      })
      return next
    })
  }, [])

  const handleSaveRow = useCallback(
    async (rowUid: string) => {
      if (!db) return
      if (savingRowsRef.current.has(rowUid)) return

      savingRowsRef.current.add(rowUid)
      try {
        const isDraft = draftEntriesRef.current.some((d) => d.id === rowUid)

        if (isDraft) {
          const draft = draftEntriesRef.current.find((d) => d.id === rowUid)
          if (!draft) return

          let changes: Partial<SyncTimeEntryRxDBDTO> = {}
          if (tempDataRef.current[rowUid]) {
            changes = tempDataRef.current[rowUid]
          } else if (tempDataRef.current[draft.id]) {
            changes = tempDataRef.current[draft.id]
          }

          const id = draft.id
          const now = new Date().toISOString()

          let resolvedTaskData: SyncTaskRxDBDTO | undefined = undefined
          if (changes.taskData) {
            resolvedTaskData = changes.taskData
          } else if (draft.taskData) {
            resolvedTaskData = draft.taskData
          }

          let connId = ''
          if (changes.connectionInstanceId) {
            connId = changes.connectionInstanceId
          } else if (resolvedTaskData?.connectionInstanceId) {
            connId = resolvedTaskData.connectionInstanceId
          } else if (draft.connectionInstanceId) {
            connId = draft.connectionInstanceId
          } else {
            const availableConnKeys = Object.keys(memberIdsByConnection)
            if (availableConnKeys.length > 0) {
              connId = availableConnKeys[0]
            }
          }

          let dsId = 'default'
          if (changes.dataSourceId) {
            dsId = changes.dataSourceId
          } else if (resolvedTaskData?.dataSourceId) {
            dsId = resolvedTaskData.dataSourceId
          } else if (draft.dataSourceId) {
            dsId = draft.dataSourceId
          }

          let memberId = 'local-user'
          if (connId && memberIdsByConnection[connId]) {
            memberId = memberIdsByConnection[connId]
          } else if (draft.user?.id) {
            memberId = draft.user.id
          }

          let rawTaskId = ''
          if (changes.taskData?.sourceId) {
            rawTaskId = changes.taskData.sourceId
          } else if (changes.task?.id) {
            rawTaskId = changes.task.id
          } else if (draft.taskData?.sourceId) {
            rawTaskId = draft.taskData.sourceId
          } else if (draft.task?.id) {
            rawTaskId = draft.task.id
          }
          const sanitizedTaskId = cleanTaskId(rawTaskId)

          let activityId = ''
          let activityName: string | undefined = undefined
          if (changes.activity?.id) {
            activityId = changes.activity.id
            activityName = changes.activity.name
          } else if (draft.activity?.id) {
            activityId = draft.activity.id
            activityName = draft.activity.name
          }

          const isRemoteCandidate = Boolean(
            sanitizedTaskId &&
            connId &&
            connId !== '0' &&
            activityId &&
            activityId.trim() !== '',
          )

          let resolvedStartDate = now
          if (changes.startDate) {
            resolvedStartDate = changes.startDate
          }
          if (!changes.startDate && draft.startDate)
            resolvedStartDate = draft.startDate

          let resolvedTimeSpent = 0
          if (changes.timeSpent !== undefined) {
            resolvedTimeSpent = changes.timeSpent
          }
          if (changes.timeSpent === undefined && draft.timeSpent !== undefined)
            resolvedTimeSpent = draft.timeSpent

          let resolvedEndDate = changes.endDate
          if (!resolvedEndDate && draft.endDate) {
            resolvedEndDate = draft.endDate
          }

          if (resolvedTimeSpent <= 0) {
            toast.error('A duração da entrada de tempo deve ser maior que 0')
            return
          }

          const startDateObj = parseISO(resolvedStartDate)
          if (!resolvedEndDate || resolvedEndDate === resolvedStartDate) {
            resolvedEndDate = addSeconds(
              startDateObj,
              Math.round(resolvedTimeSpent * 3600),
            ).toISOString()
          }

          let resolvedComments: string | null = null
          if (changes.comments !== undefined) {
            resolvedComments = changes.comments
          }
          if (changes.comments === undefined && draft.comments !== undefined) {
            resolvedComments = draft.comments
          }

          const newEntry: SyncTimeEntryRxDBDTO = {
            id,
            dataSourceId: dsId,
            connectionInstanceId: connId,
            syncStatus: isRemoteCandidate ? 'pending_push' : 'local_only',
            syncError: null,
            remoteId: null,
            lastPulledAt: null,
            lastPushedAt: null,
            task: { id: sanitizedTaskId },
            taskData: resolvedTaskData,
            activity: { id: activityId, name: activityName },
            user: { id: memberId, name: draft.user?.name },
            startDate: resolvedStartDate,
            endDate: resolvedEndDate,
            timeSpent: resolvedTimeSpent,
            comments: resolvedComments,
            timeStatus: 'finished',
            type: 'manual',
            createdAt: now,
            updatedAt: now,
            _deleted: false,
          }

          const insertion = await requestEntryPersistence(
            bridge,
            db,
            {
              action: 'insertRecord',
              entryId: newEntry.id,
              record: newEntry,
            },
            `${newEntry.id}:create`,
          )
          if (insertion.isFailure()) {
            toast.error(insertion.failure.messageKey)
            return
          }

          // Injeta a nova entidade persistida no cache da query ANTES de remover o rascunho
          queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
            { queryKey: ['time-entries-range'] },
            (previous) => {
              if (!previous) return [newEntry]
              const exists = previous.some((item) => item.id === newEntry.id)
              if (exists) {
                return previous.map((item) =>
                  item.id === newEntry.id ? newEntry : item,
                )
              }
              return [newEntry, ...previous]
            },
          )

          setDraftEntries((prev) => prev.filter((d) => d.id !== rowUid))
          setEditingRows((prev) => {
            const next = { ...prev }
            delete next[rowUid]
            delete next[draft.id]
            return next
          })
          setTempData((prev) => {
            const next = { ...prev }
            delete next[rowUid]
            delete next[draft.id]
            return next
          })

          if (
            forceSync &&
            newEntry.connectionInstanceId &&
            newEntry.syncStatus === 'pending_push'
          ) {
            forceSync(newEntry.connectionInstanceId, 'push').catch((err) => {
              console.error('Erro ao sincronizar nova entrada de tempo:', err)
            })
          }

          bridge.events.emit('time-entry:sync', newEntry)
          toast.success('Registro salvo com sucesso!')
          return
        }

        // Persisted row update
        const doc = await db.timeEntries.findOne(rowUid).exec()

        if (!doc) {
          toast.error('Entrada de Tempo não encontrado para salvar')
          return
        }

        const docJson = doc.toMutableJSON()
        let rawChanges: Partial<SyncTimeEntryRxDBDTO> = {}
        if (tempDataRef.current[rowUid]) {
          rawChanges = tempDataRef.current[rowUid]
        } else if (tempDataRef.current[docJson.id]) {
          rawChanges = tempDataRef.current[docJson.id]
        }

        const changes = { ...rawChanges }
        if (changes.taskData?.sourceId) {
          changes.task = {
            ...changes.task,
            id: cleanTaskId(changes.taskData.sourceId),
          }
        } else if (changes.task?.id !== undefined) {
          changes.task = {
            ...changes.task,
            id: cleanTaskId(changes.task.id),
          }
        }

        const finalTimeSpent =
          changes.timeSpent !== undefined
            ? changes.timeSpent
            : docJson.timeSpent
        if (finalTimeSpent <= 0) {
          toast.error('A duração da entrada de tempo deve ser maior que 0')
          return
        }

        const isSuggestion = docJson.timeStatus === 'suggestion'
        let nextTimeStatus = docJson.timeStatus
        if (!isSuggestion && changes.timeStatus)
          nextTimeStatus = changes.timeStatus

        const isLinkedToRemote = Boolean(
          (docJson.remoteId &&
            docJson.remoteId.trim() !== '' &&
            !docJson.remoteId.startsWith('local-')) ||
          docJson.syncStatus === 'synced',
        )

        if (
          changes.connectionInstanceId &&
          changes.connectionInstanceId !== docJson.connectionInstanceId &&
          Boolean(docJson.confirmationState)
        ) {
          console.log('[MUTATION-DEBUG BLOCKED_BY_CONFIRMATION_STATE]')
          toast.error('Confirme a operação remota antes de trocar a conexão')
          return
        }

        if (isLinkedToRemote) {
          if (
            changes.task?.id !== undefined &&
            !cleanTaskId(changes.task.id) &&
            Boolean(cleanTaskId(docJson.task.id))
          ) {
            toast.error('Registros remotos não podem ficar sem tarefa')
            return
          }

          if (
            changes.activity?.id !== undefined &&
            !changes.activity.id.trim()
          ) {
            toast.error('Registros remotos não podem ficar sem atividade')
            return
          }
        }

        console.log(
          '[MUTATION-DEBUG handleSaveRow]',
          JSON.stringify({
            rowUid,
            docId: doc.id,
            changesConn: changes.connectionInstanceId,
            docConn: docJson.connectionInstanceId,
            hasConfirmationState: Boolean(docJson.confirmationState),
            confirmationState: docJson.confirmationState,
            syncStatus: docJson.syncStatus,
          }),
        )

        const edit = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: doc.id,
          changes: { ...changes, timeStatus: nextTimeStatus },
        })
        if (edit.isFailure()) {
          console.log(
            '[MUTATION-DEBUG EDIT_FAILURE]',
            JSON.stringify(edit.failure),
          )
          toast.error(edit.failure.messageKey)
          return
        }
        const updatedJson = edit.success
        if (!updatedJson) return
        if (updatedJson._deleted) return
        toast.success(
          isSuggestion ? 'Sugestão confirmada e salva!' : 'Alterações salvas',
        )

        // Injeta a atualização no cache do TanStack Query ANTES de limpar tempData
        // e de disparar forceSync, preservando transições já aplicadas pelo Push Gate/sync.
        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return [updatedJson]
            return previous.map((item) => {
              if (
                item.id === updatedJson.id ||
                item.id === rowUid ||
                item.id === docJson.id
              ) {
                return selectFresherCachedEntry(item, updatedJson)
              }
              return item
            })
          },
        )

        if (
          forceSync &&
          updatedJson.connectionInstanceId &&
          updatedJson.syncStatus === 'pending_push'
        ) {
          forceSync(updatedJson.connectionInstanceId, 'push').catch((err) => {
            console.error(
              'Erro ao sincronizar entrada de tempo atualizado:',
              err,
            )
          })
        }

        // Sincroniza a store local e via IPC para todas as janelas
        const isCurrentActive =
          activeTimeEntry &&
          (activeTimeEntry.id === updatedJson.id ||
            activeTimeEntry.id === rowUid)

        if (isCurrentActive) {
          if (updatedJson.timeStatus === 'finished') clearActive()
          if (updatedJson.timeStatus !== 'finished') setActive(updatedJson)
        }

        bridge.events.emit('time-entry:sync', updatedJson)

        setEditingRows((prev) => {
          const next = { ...prev }
          delete next[rowUid]
          delete next[docJson.id]
          return next
        })
        setTempData((prev) => {
          const next = { ...prev }
          delete next[rowUid]
          delete next[docJson.id]
          return next
        })
      } finally {
        savingRowsRef.current.delete(rowUid)
      }
    },
    [
      db,
      memberIdsByConnection,
      queryClient,
      bridge,
      activeTimeEntry,
      setActive,
      clearActive,
      forceSync,
    ],
  )

  const handleDeleteEntry = useCallback(
    async (id: string) => {
      if (!db) return
      const doc = await db.timeEntries.findOne(id).exec()
      if (!doc) return

      const docJson = doc.toMutableJSON()

      try {
        // Use getLatest() to avoid CONFLICT when the pull has updated the document
        // between findOne() and remove() with a newer revision.
        const deletion = await requestEntryPersistence(bridge, db, {
          action: 'deleteRecord',
          entryId: doc.id,
        })
        if (deletion.isFailure()) {
          toast.error(deletion.failure.messageKey)
          return
        }
      } catch {
        toast.error('Erro ao remover registro. Tente novamente.')
        return
      }

      const isCurrentActive =
        activeTimeEntry &&
        (activeTimeEntry.id === docJson.id || activeTimeEntry.id === id)

      if (isCurrentActive) {
        clearActive()
        bridge.events.emit('time-entry:sync', null)
      }

      queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
        { queryKey: ['time-entries-range'] },
        (previous) => {
          if (!previous) return []
          return previous.filter(
            (item) => item.id !== docJson.id && item.id !== id,
          )
        },
      )

      toast.success('Registro removido')
    },
    [db, queryClient, bridge, activeTimeEntry, clearActive],
  )

  const pendingOverlapResolutionRef = useRef<PendingOverlapResolution | null>(
    null,
  )
  pendingOverlapResolutionRef.current = pendingOverlapResolution

  const handleAcceptSuggestion = useCallback(
    async (
      row: SuggestionRow,
      confirmationToken?: string,
    ): Promise<boolean> => {
      if (!db) return false
      try {
        const doc = await db.timeEntries.findOne(row.id).exec()
        if (!doc) {
          toast.error('Sugestão não encontrada')
          return false
        }

        const inMemoryEdits = tempDataRef.current[row.id]
        const resolvedTimeSpent =
          inMemoryEdits !== undefined && inMemoryEdits.timeSpent !== undefined
            ? inMemoryEdits.timeSpent
            : doc.timeSpent

        if (resolvedTimeSpent <= 0) {
          toast.error('A duração da entrada de tempo deve ser maior que 0')
          return false
        }

        const workspaceScope = getDatabaseScope(db)
        if (workspaceScope.isFailure()) {
          toast.error('Workspace scope indisponível')
          return false
        }
        const workspaceId = workspaceScope.success

        if (!confirmationToken && doc.startDate && doc.endDate) {
          const overlapCheck = await bridge.localRuntime.request({
            action: 'detectOverlaps',
            workspaceId,
            start: doc.startDate,
            end: doc.endDate,
            excludeEntryId: doc.id,
          })

          if (!overlapCheck.ok) {
            toast.error(overlapCheck.error.messageKey)
            return false
          }

          const overlap = overlapCheck.value.overlap
          if (overlap && overlap.hasOverlap) {
            const resolution: PendingOverlapResolution = {
              row,
              conflicts: overlap.conflicts || [],
              conflictToken: overlap.conflictToken || '',
              targetInterval: { start: doc.startDate, end: doc.endDate },
            }
            pendingOverlapResolutionRef.current = resolution
            setPendingOverlapResolution(resolution)
            return false
          }
        }

        const runtimeResult = await bridge.localRuntime.request({
          action: 'acceptSuggestion',
          workspaceId,
          entryId: doc.id,
          commandId: crypto.randomUUID(),
          confirmation: confirmationToken
            ? { conflictToken: confirmationToken }
            : undefined,
        })

        if (!runtimeResult.ok) {
          if (
            runtimeResult.error.statusCode === 409 &&
            runtimeResult.error.messageKey === 'TIME_ENTRY_OVERLAP_DETECTED'
          ) {
            if (doc.startDate && doc.endDate) {
              const overlapCheck = await bridge.localRuntime.request({
                action: 'detectOverlaps',
                workspaceId,
                start: doc.startDate,
                end: doc.endDate,
                excludeEntryId: doc.id,
              })
              if (overlapCheck.ok && overlapCheck.value.overlap?.hasOverlap) {
                const resolution: PendingOverlapResolution = {
                  row,
                  conflicts: overlapCheck.value.overlap.conflicts,
                  conflictToken: overlapCheck.value.overlap.conflictToken || '',
                  targetInterval: { start: doc.startDate, end: doc.endDate },
                }
                pendingOverlapResolutionRef.current = resolution
                setPendingOverlapResolution(resolution)
                return false
              }
            }
          }
          toast.error(runtimeResult.error.messageKey)
          return false
        }

        pendingOverlapResolutionRef.current = null
        setPendingOverlapResolution(null)
        toast.success('Sugestão confirmada com sucesso!')

        if (inMemoryEdits) {
          const changesToPersist: Partial<SyncTimeEntryRxDBDTO> = {
            ...inMemoryEdits,
          }
          delete changesToPersist.timeStatus
          if (Object.keys(changesToPersist).length > 0) {
            await requestEntryPersistence(bridge, db, {
              action: 'editRecord',
              entryId: doc.id,
              changes: changesToPersist,
            })
          }
        }

        const updatedDoc = await db.timeEntries.findOne(row.id).exec()
        if (updatedDoc) {
          const updatedJson = updatedDoc.toMutableJSON()
          queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
            { queryKey: ['time-entries-range'] },
            (previous) => {
              if (!previous) return [updatedJson]
              return previous.map((item) =>
                item.id === updatedJson.id || item.id === row.id
                  ? updatedJson
                  : item,
              )
            },
          )
        }

        setEditingRows((prev) => {
          const next = { ...prev }
          delete next[row.id]
          return next
        })
        setTempData((prev) => {
          const next = { ...prev }
          delete next[row.id]
          return next
        })
        return true
      } catch (err) {
        console.error('Erro ao aceitar sugestão:', err)
        toast.error('Erro ao processar aceite da sugestão')
        return false
      }
    },
    [bridge.localRuntime, bridge, db, queryClient],
  )

  const handleAcceptAllSuggestions = useCallback(
    async (suggestions: SuggestionRow[]) => {
      if (!db || suggestions.length === 0) return

      const workspaceScope = getDatabaseScope(db)
      if (workspaceScope.isFailure()) {
        toast.error('Workspace scope indisponível')
        return
      }

      const workspaceId = workspaceScope.success
      const batchId = crypto.randomUUID()
      const commands: LocalRuntimeUnitCommand[] = suggestions.map(
        (sug, index) => ({
          action: 'acceptSuggestion',
          workspaceId,
          entryId: sug.id,
          commandId: `accept-all:${batchId}:${index}:${sug.id}`,
        }),
      )

      const response = await bridge.localRuntime.request({
        action: 'batch',
        workspaceId,
        commandId: `accept-all:${batchId}`,
        commands,
      })

      if (!response.ok) {
        toast.error(response.error.messageKey)
        return
      }

      const results = response.value.batchResults
        ? response.value.batchResults
        : []
      const acceptedIds: string[] = []
      let firstOverlapRow: SuggestionRow | null = null
      let firstErrorKey: string | null = null

      for (let index = 0; index < results.length; index += 1) {
        const item = results[index]
        const row = suggestions[index]

        if (!item || !row) continue

        if (item.ok) {
          acceptedIds.push(row.id)
          continue
        }

        if (
          item.error.statusCode === 409 &&
          item.error.messageKey === 'TIME_ENTRY_OVERLAP_DETECTED' &&
          firstOverlapRow === null
        ) {
          firstOverlapRow = row
          continue
        }

        if (firstErrorKey === null) {
          firstErrorKey = item.error.messageKey
        }
      }

      const editInputs: EntryPersistenceInput[] = []

      for (const acceptedId of acceptedIds) {
        const edits = tempDataRef.current[acceptedId]
        if (!edits) continue

        const changesToPersist: Partial<SyncTimeEntryRxDBDTO> = { ...edits }
        delete changesToPersist.timeStatus

        if (Object.keys(changesToPersist).length > 0) {
          editInputs.push({
            action: 'editRecord',
            entryId: acceptedId,
            changes: changesToPersist,
          })
        }
      }

      if (editInputs.length > 0) {
        await requestEntryPersistenceBatch(bridge, db, editInputs)
      }

      if (acceptedIds.length > 0) {
        const updatedMap = await db.timeEntries.findByIds(acceptedIds).exec()
        const updatedById = new Map<string, SyncTimeEntryRxDBDTO>()

        for (const [id, doc] of updatedMap.entries()) {
          updatedById.set(id, doc.toMutableJSON())
        }

        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return Array.from(updatedById.values())
            return previous.map((item) => {
              const updated = updatedById.get(item.id)
              return updated ? updated : item
            })
          },
        )

        setEditingRows((prev) => {
          const next = { ...prev }
          for (const id of acceptedIds) delete next[id]
          return next
        })
        setTempData((prev) => {
          const next = { ...prev }
          for (const id of acceptedIds) delete next[id]
          return next
        })
        toast.success(
          `${acceptedIds.length} sugestão(ões) confirmada(s) com sucesso!`,
        )
      }

      if (firstOverlapRow !== null) {
        await handleAcceptSuggestion(firstOverlapRow)
        return
      }

      if (firstErrorKey !== null && acceptedIds.length === 0) {
        toast.error(firstErrorKey)
      }
    },
    [bridge, db, handleAcceptSuggestion, queryClient],
  )

  const handleDismissSuggestion = useCallback(
    async (id: string) => {
      if (!db) return
      try {
        const doc = await db.timeEntries.findOne(id).exec()
        if (doc) {
          const deletion = await requestEntryPersistence(bridge, db, {
            action: 'deleteRecord',
            entryId: doc.id,
          })
          if (deletion.isFailure()) {
            toast.error(deletion.failure.messageKey)
            return
          }
          toast.info('Sugestão descartada')

          queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
            { queryKey: ['time-entries-range'] },
            (previous) => {
              if (!previous) return []
              return previous.filter((item) => item.id !== id)
            },
          )

          setEditingRows((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
          setTempData((prev) => {
            const next = { ...prev }
            delete next[id]
            return next
          })
        } else {
          console.warn('Sugestão não encontrada para remoção:', id)
        }
      } catch (err) {
        console.error('Erro ao descartar sugestao:', err)
        toast.error('Erro ao descartar sugestão')
      }
    },
    [db, queryClient],
  )

  const handleDirectUpdateRow = useCallback(
    async (
      rowId: string,
      rawUpdates: Partial<SyncTimeEntryRxDBDTO>,
    ): Promise<boolean> => {
      const updates = { ...rawUpdates }
      if (updates.task?.id !== undefined) {
        updates.task = {
          ...updates.task,
          id: cleanTaskId(updates.task.id),
        }
      }

      // 1. Update tempData so any active editing session reflects this change
      setTempData((prev) => ({
        ...prev,
        [rowId]: {
          ...prev[rowId],
          ...updates,
        },
      }))

      // 2. If it's a draft, update draftEntries state
      const isDraft = draftEntriesRef.current.some((d) => d.id === rowId)
      if (isDraft) {
        setDraftEntries((prev) =>
          prev.map((d) => (d.id === rowId ? { ...d, ...updates } : d)),
        )
        return true
      }

      // 3. If it's a persisted entry, patch RxDB
      if (!db) return false
      try {
        const doc = await db.timeEntries.findOne(rowId).exec()

        if (!doc) return false

        const isLinkedToRemote = Boolean(
          (doc.remoteId &&
            doc.remoteId.trim() !== '' &&
            !doc.remoteId.startsWith('local-')) ||
          doc.syncStatus === 'synced',
        )

        if (
          updates.connectionInstanceId &&
          updates.connectionInstanceId !== doc.connectionInstanceId &&
          Boolean(doc.confirmationState)
        ) {
          toast.error('Confirme a operação remota antes de trocar a conexão')
          return false
        }

        if (isLinkedToRemote) {
          if (
            updates.task?.id !== undefined &&
            !cleanTaskId(updates.task.id) &&
            Boolean(cleanTaskId(doc.task.id))
          ) {
            toast.error('Registros remotos não podem ficar sem tarefa')
            return false
          }

          if (
            updates.activity?.id !== undefined &&
            !updates.activity.id.trim()
          ) {
            toast.error('Registros remotos não podem ficar sem atividade')
            return false
          }
        }

        console.log('[DEBUG handleDirectUpdateRow]', {
          id: doc.id,
          updatesConn: updates.connectionInstanceId,
          docConn: doc.connectionInstanceId,
          confirmationState: doc.confirmationState,
          syncStatus: doc.syncStatus,
        })

        const edit = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: doc.id,
          changes: updates,
        })
        if (edit.isFailure()) {
          toast.error(edit.failure.messageKey)
          return false
        }
        const updatedJson = edit.success
        if (!updatedJson) return false
        if (updatedJson._deleted) return false

        const isCurrentActive =
          activeTimeEntry &&
          (activeTimeEntry.id === updatedJson.id ||
            activeTimeEntry.id === rowId)

        if (isCurrentActive) {
          setActive(updatedJson)
        }

        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return previous
            return previous.map((item) => {
              if (item.id === updatedJson.id || item.id === rowId) {
                return selectFresherCachedEntry(item, updatedJson)
              }
              return item
            })
          },
        )

        setTempData((prev) => {
          const next = { ...prev }
          delete next[rowId]
          return next
        })

        bridge.events.emit('time-entry:sync', updatedJson)
        return true
      } catch (err) {
        console.error('Erro ao atualizar entrada de tempo diretamente:', err)
        toast.error('Erro ao atualizar entrada de tempo')
        return false
      }
    },
    [db, queryClient, bridge, activeTimeEntry, setActive],
  )

  const [conflictRowBeingResolved, setConflictRowBeingResolved] =
    useState<SuggestionRow | null>(null)

  const handleOpenConflictResolution = useCallback((row: SuggestionRow) => {
    setConflictRowBeingResolved(row)
    useConflictModalStore.getState().openConflictModal(row.id)
  }, [])

  const handleCloseConflictResolution = useCallback(() => {
    setConflictRowBeingResolved(null)
  }, [])

  const handleResolveConflict = useCallback(
    async (rowId: string, resolution: 'local' | 'remote') => {
      if (!db) return
      const doc = await db.timeEntries.findOne(rowId).exec()
      const server = doc?.conflictData?.server
      if (!doc || !server) {
        toast.error('Snapshot remoto indisponível para resolução de conflito')
        return
      }
      const resolved = await requestEntryPersistence(bridge, db, {
        action: 'resolveConflict',
        entryId: rowId,
        expectedServer: server,
        selection: {
          periodAndDuration: resolution,
          comments: resolution,
          task: resolution,
          activity: resolution,
        },
      })
      if (resolved.isFailure()) {
        toast.error(resolved.failure.messageKey)
        return
      }
      const updated = resolved.success
      if (!updated) return
      if (updated.syncStatus === 'conflict') {
        toast.error(
          'O conflito mudou. Revise os dados atuais antes de resolver.',
        )
        return
      }
      const value = updated
      queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
        { queryKey: ['time-entries-range'] },
        (previous) =>
          previous?.map((item) => (item.id === value.id ? value : item)),
      )
      bridge.events.emit('time-entry:sync', value)
      toast.success('Conflito resolvido com sucesso!')
      if (value.syncStatus === 'pending_push' && forceSync)
        await forceSync(value.connectionInstanceId, 'push')
    },
    [db, queryClient, bridge, forceSync],
  )

  const handleConfirmRetryAmbiguousCreation = useCallback(
    async (rowId: string) => {
      if (!db) {
        toast.error('Banco local indisponível para tentar novamente')
        return
      }

      try {
        const doc = await db.timeEntries.findOne(rowId).exec()
        if (!doc) {
          toast.error('Entrada de Tempo não encontrado para nova tentativa')
          return
        }

        const currentData = doc.toMutableJSON()
        if (currentData.syncStatus !== 'ambiguous') {
          toast.error('O estado da entrada de tempo mudou. Atualize a lista.')
          return
        }

        const recreation = await requestEntryPersistence(bridge, db, {
          action: 'authorizeRecreation',
          entryId: rowId,
        })
        if (recreation.isFailure()) {
          toast.error(recreation.failure.messageKey)
          return
        }
        const updatedData = recreation.success
        if (!updatedData) return
        if (updatedData.syncStatus !== 'pending_push') {
          toast.error('O estado da entrada de tempo mudou. Atualize a lista.')
          return
        }

        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return previous
            return previous.map((item) =>
              item.id === updatedData.id ? updatedData : item,
            )
          },
        )
        bridge.events.emit('time-entry:sync', updatedData)
        toast.warning(
          'Nova criação autorizada. Se o registro já existir no servidor, ele poderá ser duplicado.',
        )
        if (forceSync) await forceSync(updatedData.connectionInstanceId, 'push')
      } catch (error) {
        console.error('Erro ao tentar criar entrada de tempo novamente:', error)
        toast.error('Não foi possível iniciar a nova tentativa de criação')
      }
    },
    [db, queryClient, bridge, forceSync],
  )

  const handleRetryFailedSync = useCallback(
    async (rowId: string) => {
      if (!db) {
        toast.error('Banco local indisponível para reenviar')
        return
      }

      try {
        const doc = await db.timeEntries.findOne(rowId).exec()
        if (!doc) {
          toast.error('Entrada de Tempo não encontrada para reenvio')
          return
        }

        const currentData = doc.toMutableJSON()
        if (currentData.syncStatus !== 'error') {
          toast.error('O estado da entrada de tempo mudou. Atualize a lista.')
          return
        }

        const retryResult = await requestEntryPersistence(bridge, db, {
          action: 'editRecord',
          entryId: rowId,
          changes: {},
        })

        if (retryResult.isFailure()) {
          toast.error(retryResult.failure.messageKey)
          return
        }

        const updatedData = retryResult.success
        if (!updatedData) return

        queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
          { queryKey: ['time-entries-range'] },
          (previous) => {
            if (!previous) return previous
            return previous.map((item) =>
              item.id === updatedData.id ? updatedData : item,
            )
          },
        )
        bridge.events.emit('time-entry:sync', updatedData)

        if (updatedData.syncStatus === 'error') {
          toast.error(
            updatedData.syncError
              ? updatedData.syncError
              : 'Entrada de tempo ainda retida antes do envio.',
          )
          return
        }

        if (updatedData.syncStatus === 'pending_push' && forceSync) {
          toast.info('Entrada de tempo re-enfileirada para sincronização.')
          await forceSync(updatedData.connectionInstanceId, 'push')
        }
      } catch (error) {
        console.error('Erro ao tentar reenviar entrada de tempo:', error)
        toast.error('Não foi possível reenviar a entrada de tempo')
      }
    },
    [db, queryClient, bridge, forceSync],
  )

  const handleSaveRowsBatch = useCallback(
    async (rowUids: readonly string[]) => {
      if (!db || rowUids.length === 0) return

      const uniqueIds = Array.from(new Set(rowUids)).filter(
        (id) => !savingRowsRef.current.has(id),
      )

      if (uniqueIds.length === 0) return

      if (uniqueIds.length === 1) {
        const [singleId] = uniqueIds

        if (singleId) {
          await handleSaveRow(singleId)
        }

        return
      }

      for (const id of uniqueIds) {
        savingRowsRef.current.add(id)
      }

      try {
        const draftsById = new Map<string, SuggestionRow>()

        for (const draft of draftEntriesRef.current) {
          draftsById.set(draft.id, draft)
        }

        const persistedIds = uniqueIds.filter((id) => !draftsById.has(id))
        const existingDocsMap =
          persistedIds.length > 0
            ? await db.timeEntries.findByIds(persistedIds).exec()
            : new Map()

        const batchInputs: (EntryPersistenceInput & {
          readonly commandId?: string
        })[] = []
        const newDraftsById = new Map<string, SyncTimeEntryRxDBDTO>()
        const draftRowUidsById = new Map<string, string>()
        const persistedRowUidsById = new Map<string, string>()
        const now = new Date().toISOString()

        for (const rowUid of uniqueIds) {
          const draft = draftsById.get(rowUid)

          if (draft) {
            let changes: Partial<SyncTimeEntryRxDBDTO> = {}

            if (tempDataRef.current[rowUid]) {
              changes = tempDataRef.current[rowUid]
            }

            if (!tempDataRef.current[rowUid] && tempDataRef.current[draft.id]) {
              changes = tempDataRef.current[draft.id]
            }

            const resolvedTaskData = changes.taskData
              ? changes.taskData
              : draft.taskData

            let connId = ''

            if (changes.connectionInstanceId) {
              connId = changes.connectionInstanceId
            }

            if (!connId && resolvedTaskData?.connectionInstanceId) {
              connId = resolvedTaskData.connectionInstanceId
            }

            if (!connId && draft.connectionInstanceId) {
              connId = draft.connectionInstanceId
            }

            if (!connId) {
              const availableConnKeys = Object.keys(memberIdsByConnection)

              if (availableConnKeys.length === 1) {
                const [onlyConn] = availableConnKeys

                if (onlyConn) {
                  connId = onlyConn
                }
              }
            }

            let dsId = 'default'

            if (changes.dataSourceId) {
              dsId = changes.dataSourceId
            }

            if (!changes.dataSourceId && resolvedTaskData?.dataSourceId) {
              dsId = resolvedTaskData.dataSourceId
            }

            if (
              !changes.dataSourceId &&
              !resolvedTaskData?.dataSourceId &&
              draft.dataSourceId
            ) {
              dsId = draft.dataSourceId
            }

            let memberId = 'local-user'

            if (connId && memberIdsByConnection[connId]) {
              memberId = memberIdsByConnection[connId]
            }

            if ((!connId || !memberIdsByConnection[connId]) && draft.user?.id) {
              memberId = draft.user.id
            }

            let rawTaskId = ''

            if (changes.taskData?.sourceId) {
              rawTaskId = changes.taskData.sourceId
            }

            if (!rawTaskId && changes.task?.id) {
              rawTaskId = changes.task.id
            }

            if (!rawTaskId && draft.taskData?.sourceId) {
              rawTaskId = draft.taskData.sourceId
            }

            if (!rawTaskId && draft.task?.id) {
              rawTaskId = draft.task.id
            }

            const sanitizedTaskId = cleanTaskId(rawTaskId)
            let activityId = ''
            let activityName: string | undefined

            if (changes.activity?.id) {
              activityId = changes.activity.id
              activityName = changes.activity.name
            }

            if (!changes.activity?.id && draft.activity?.id) {
              activityId = draft.activity.id
              activityName = draft.activity.name
            }

            const isRemoteCandidate = Boolean(
              sanitizedTaskId &&
              connId &&
              connId !== '0' &&
              activityId.trim().length > 0,
            )

            let resolvedStartDate = now

            if (changes.startDate) {
              resolvedStartDate = changes.startDate
            }

            if (!changes.startDate && draft.startDate) {
              resolvedStartDate = draft.startDate
            }

            let resolvedTimeSpent = 0

            if (changes.timeSpent !== undefined) {
              resolvedTimeSpent = changes.timeSpent
            }

            if (
              changes.timeSpent === undefined &&
              draft.timeSpent !== undefined
            ) {
              resolvedTimeSpent = draft.timeSpent
            }

            if (resolvedTimeSpent <= 0) {
              toast.error('A duração da entrada de tempo deve ser maior que 0')
              continue
            }

            let resolvedEndDate = changes.endDate
              ? changes.endDate
              : draft.endDate
            const startDateObj = parseISO(resolvedStartDate)

            if (!resolvedEndDate || resolvedEndDate === resolvedStartDate) {
              resolvedEndDate = addSeconds(
                startDateObj,
                Math.round(resolvedTimeSpent * 3600),
              ).toISOString()
            }

            let resolvedComments: string | null = null

            if (changes.comments !== undefined) {
              resolvedComments = changes.comments
            }

            if (
              changes.comments === undefined &&
              draft.comments !== undefined
            ) {
              resolvedComments = draft.comments
            }

            const newEntry: SyncTimeEntryRxDBDTO = {
              id: draft.id,
              dataSourceId: dsId,
              connectionInstanceId: connId,
              syncStatus: isRemoteCandidate ? 'pending_push' : 'local_only',
              syncError: null,
              remoteId: null,
              lastPulledAt: null,
              lastPushedAt: null,
              task: { id: sanitizedTaskId },
              taskData: resolvedTaskData,
              activity: { id: activityId, name: activityName },
              user: { id: memberId, name: draft.user?.name },
              startDate: resolvedStartDate,
              endDate: resolvedEndDate,
              timeSpent: resolvedTimeSpent,
              comments: resolvedComments,
              timeStatus: 'finished',
              type: 'manual',
              createdAt: now,
              updatedAt: now,
              _deleted: false,
            }

            newDraftsById.set(newEntry.id, newEntry)
            draftRowUidsById.set(newEntry.id, rowUid)
            batchInputs.push({
              action: 'insertRecord',
              entryId: newEntry.id,
              record: newEntry,
              commandId: `${newEntry.id}:create`,
            })
            continue
          }

          const doc = existingDocsMap.get(rowUid)
          if (!doc) continue

          const docJson = doc.toMutableJSON()
          let rawChanges: Partial<SyncTimeEntryRxDBDTO> = {}

          if (tempDataRef.current[rowUid]) {
            rawChanges = tempDataRef.current[rowUid]
          }

          if (!tempDataRef.current[rowUid] && tempDataRef.current[docJson.id]) {
            rawChanges = tempDataRef.current[docJson.id]
          }

          const changes: Partial<SyncTimeEntryRxDBDTO> = { ...rawChanges }

          if (changes.taskData?.sourceId) {
            changes.task = {
              ...changes.task,
              id: cleanTaskId(changes.taskData.sourceId),
            }
          }

          if (!changes.taskData?.sourceId && changes.task?.id !== undefined) {
            changes.task = {
              ...changes.task,
              id: cleanTaskId(changes.task.id),
            }
          }

          const finalTimeSpent =
            changes.timeSpent !== undefined
              ? changes.timeSpent
              : docJson.timeSpent

          if (finalTimeSpent <= 0) {
            toast.error('A duração da entrada de tempo deve ser maior que 0')
            continue
          }

          const isSuggestion = docJson.timeStatus === 'suggestion'
          const nextTimeStatus =
            !isSuggestion && changes.timeStatus
              ? changes.timeStatus
              : docJson.timeStatus
          const isLinkedToRemote = Boolean(
            (docJson.remoteId &&
              docJson.remoteId.trim() !== '' &&
              !docJson.remoteId.startsWith('local-')) ||
            docJson.syncStatus === 'synced',
          )

          if (
            changes.connectionInstanceId &&
            changes.connectionInstanceId !== docJson.connectionInstanceId &&
            Boolean(docJson.confirmationState)
          ) {
            toast.error('Confirme a operação remota antes de trocar a conexão')
            continue
          }

          if (isLinkedToRemote) {
            if (
              changes.task?.id !== undefined &&
              !cleanTaskId(changes.task.id) &&
              Boolean(cleanTaskId(docJson.task.id))
            ) {
              toast.error('Registros remotos não podem ficar sem tarefa')
              continue
            }

            if (
              changes.activity?.id !== undefined &&
              !changes.activity.id.trim()
            ) {
              toast.error('Registros remotos não podem ficar sem atividade')
              continue
            }
          }

          persistedRowUidsById.set(doc.id, rowUid)
          batchInputs.push({
            action: 'editRecord',
            entryId: doc.id,
            changes: { ...changes, timeStatus: nextTimeStatus },
          })
        }

        if (batchInputs.length === 0) return

        const batchResult = await requestEntryPersistenceBatch(
          bridge,
          db,
          batchInputs,
        )

        if (batchResult.isFailure()) {
          toast.error(batchResult.failure.messageKey)
          return
        }

        const savedRecords = new Map<string, SyncTimeEntryRxDBDTO>()
        const savedDraftIds = new Set<string>()
        const clearedRowIds = new Set<string>()
        const touchedConnections = new Set<string>()
        let savedCount = 0

        for (const item of batchResult.success) {
          if (!item.ok) {
            toast.error(item.error.messageKey)
            continue
          }

          const fallbackDraft = newDraftsById.get(item.entryId)
          const record = item.record ? item.record : fallbackDraft

          if (!record || record._deleted) continue

          savedCount += 1
          savedRecords.set(record.id, record)

          const draftRowUid = draftRowUidsById.get(item.entryId)

          if (draftRowUid) {
            savedDraftIds.add(draftRowUid)
            clearedRowIds.add(draftRowUid)
            clearedRowIds.add(record.id)
            bridge.events.emit('time-entry:sync', record)
          }

          const persistedRowUid = persistedRowUidsById.get(item.entryId)

          if (persistedRowUid) {
            clearedRowIds.add(persistedRowUid)
            clearedRowIds.add(record.id)
          }

          if (
            record.connectionInstanceId &&
            record.syncStatus === 'pending_push'
          ) {
            touchedConnections.add(record.connectionInstanceId)
          }
        }

        if (savedRecords.size > 0) {
          queryClient.setQueriesData<SyncTimeEntryRxDBDTO[]>(
            { queryKey: ['time-entries-range'] },
            (previous) => {
              if (!previous) return Array.from(savedRecords.values())

              const seen = new Set<string>()
              const updatedList = previous.map((item) => {
                const saved = savedRecords.get(item.id)
                if (!saved) return item
                seen.add(saved.id)
                return selectFresherCachedEntry(item, saved)
              })
              const additions: SyncTimeEntryRxDBDTO[] = []

              for (const [id, record] of savedRecords.entries()) {
                if (!seen.has(id)) {
                  additions.push(record)
                }
              }

              return [...additions, ...updatedList]
            },
          )
        }

        if (savedDraftIds.size > 0) {
          setDraftEntries((prev) =>
            prev.filter((draft) => !savedDraftIds.has(draft.id)),
          )
        }

        if (clearedRowIds.size > 0) {
          setEditingRows((prev) => {
            const next = { ...prev }
            for (const id of clearedRowIds) delete next[id]
            return next
          })
          setTempData((prev) => {
            const next = { ...prev }
            for (const id of clearedRowIds) delete next[id]
            return next
          })
        }

        if (forceSync) {
          for (const connId of touchedConnections) {
            forceSync(connId, 'push').catch((err) => {
              console.error('Erro ao sincronizar entradas em lote:', err)
            })
          }
        }

        if (savedCount > 0) {
          toast.success(`${savedCount} entradas de tempo salvas com sucesso!`)
        }
      } finally {
        for (const id of uniqueIds) {
          savingRowsRef.current.delete(id)
        }
      }
    },
    [bridge, db, forceSync, handleSaveRow, memberIdsByConnection, queryClient],
  )

  const handleResolveConflictAndClose = useCallback(
    async (rowId: string, resolution: 'local' | 'remote') => {
      try {
        await handleResolveConflict(rowId, resolution)
        setConflictRowBeingResolved(null)
      } catch (err) {
        console.error('Falha na resolução de conflito:', err)
      }
    },
    [handleResolveConflict],
  )

  return {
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
    handleDeleteEntry,
    handleDuplicateEntry,
    handleStartDuplicate: handleDuplicateEntry,
    handleAddNewEntry,
    handleCancelEdit,
    handleAcceptSuggestion,
    handleAcceptAllSuggestions,
    handleDismissSuggestion,
    handleResolveConflict,
    handleConfirmRetryAmbiguousCreation,
    handleRetryFailedSync,
    conflictRowBeingResolved,
    setConflictRowBeingResolved,
    handleOpenConflictResolution,
    handleCloseConflictResolution,
    handleResolveConflictAndClose,
    pendingOverlapResolution,
    setPendingOverlapResolution,
  }
}
