import type {
  CoreCacheQuery,
  CoreCacheValue,
  CoreTask,
  ILocalWorkspaceExecutor,
  LocalPersistenceBatchItemResult,
  LocalPersistenceCommand,
  LocalPersistenceResponse,
  LocalPersistenceUnitCommand,
  LocalRuntimeBatchItemResult,
  LocalRuntimeCommand,
  LocalRuntimeQuery,
  LocalRuntimeResult,
  LocalRuntimeUnitCommand,
  LocalTimeEntrySnapshot,
  TimeOverlapDetectionResult,
} from '@rastrokit/application'
import type { CoreTaskReference } from '@rastrokit/application'
import {
  detectTimeOverlap,
  emptyResult,
  planLocalRuntimeCommand,
  resultFor,
  toPublicRecord,
} from '@rastrokit/application/local-runtime'
import { AppError, Either } from '@rastrokit/shared/helpers'
import {
  type MangoQuery,
  type MangoQuerySelector,
  normalizeMangoQuery,
  prepareQuery,
} from 'rxdb'
import type { StoreApi } from 'zustand'

import { reviewEntriesQuality } from '@/lib/quality-gate-review'
import { requeueUnblockedQualityGateEntries } from '@/lib/quality-gate-storage'
import { mapTaskViewModelToRxDB } from '@/lib/tasks-enrichment'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import type { AppDatabase, SyncStore } from '@/stores/sync-store/types'

import {
  type BrowserCommand,
  BrowserCommandReceipts,
  commandFingerprint,
  type CommandReceipt,
  recordFingerprint,
} from './command-receipts'
import { readLocalMetadata, saveLocalMetadata } from './local-metadata'

export class BrowserWorkspaceExecutor implements ILocalWorkspaceExecutor {
  private tail: Promise<void> = Promise.resolve()
  constructor(
    readonly workspaceId: string,
    readonly store: StoreApi<SyncStore>,
    private readonly receipts: BrowserCommandReceipts,
    private readonly authorize: (
      input: BrowserCommand,
      before: LocalTimeEntrySnapshot | null,
    ) => Promise<Either<AppError, BrowserCommand>>,
  ) {}

  queryCore(
    input: CoreCacheQuery,
    dataSourceId: string,
  ): Promise<Either<AppError, CoreCacheValue>> {
    return this.serial(async () => {
      try {
        const db = this.store.getState().db
        if (db === null)
          return Either.failure(AppError.Http(503, 'CORE_CACHE_UNAVAILABLE'))
        if (input.action === 'taskReferences') {
          const literal = input.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          const selector: MangoQuery<SyncTimeEntryRxDBDTO>['selector'] = {
            _deleted: { $ne: true },
            'task.id': { $regex: literal, $options: 'i' },
          }

          if (input.origin === 'remote')
            selector.connectionInstanceId = input.connectionInstanceId
          if (input.origin === 'local') selector.syncStatus = 'local_only'
          const documents = await db.timeEntries
            .find({
              selector,
              sort: [{ updatedAt: 'desc' }],
              limit: input.limit,
            })
            .exec()
          const references = new Map<string, CoreTaskReference>()

          for (const document of documents) {
            if (!document.task?.id) continue
            references.set(document.task.id, {
              workspaceId: input.workspaceId,
              connectionInstanceId: input.connectionInstanceId,
              taskId: document.task.id,
            })
          }

          return Either.success({
            kind: 'taskReferences',
            references: Array.from(references.values()),
          })
        }
        if (input.action === 'localMetadata') {
          const values = await readLocalMetadata(db)
          return Either.success({
            kind: 'localMetadata',
            values,
            revision: JSON.stringify(values),
          })
        }

        if (input.action === 'saveLocalMetadata')
          return saveLocalMetadata(db, input.values, input.revision)

        if (input.action === 'cacheTasks') {
          if (input.tasks.length === 0) {
            return Either.success({ kind: 'cachedTasks' })
          }

          const mappedRecords = input.tasks.map((task) =>
            mapTaskViewModelToRxDB(
              task,
              input.connectionInstanceId,
              dataSourceId,
            ),
          )
          const existingMap = await db.tasks
            .findByIds(mappedRecords.map((record) => record.id))
            .exec()
          const toUpsert: SyncTaskRxDBDTO[] = []

          for (const record of mappedRecords) {
            const existing = existingMap.get(record.id)

            if (existing === undefined) {
              toUpsert.push(record)
              continue
            }

            const current = existing.toMutableJSON(true)

            if (current.syncStatus !== 'synced' || current._deleted) {
              continue
            }

            if (current.updatedAt > record.updatedAt) {
              continue
            }

            toUpsert.push({ ...record, timeEntryIds: current.timeEntryIds })
          }

          if (toUpsert.length > 0) {
            await db.tasks.bulkUpsert(toUpsert)
          }

          return Either.success({ kind: 'cachedTasks' })
        }

        if (input.action === 'metadata') {
          let document = await db.metadata
            .findOne(`${input.connectionInstanceId}::metadata`)
            .exec()

          if (document && document.dataSourceId !== dataSourceId) {
            document = null
          }

          if (!document) {
            const documents = await db.metadata
              .find({
                selector: {
                  connectionInstanceId: input.connectionInstanceId,
                  dataSourceId,
                },
                limit: 2,
              })
              .exec()

            if (documents.length === 0)
              return Either.failure(
                AppError.Http(503, 'CORE_METADATA_UNAVAILABLE'),
              )

            if (documents.length !== 1)
              return Either.failure(
                AppError.Http(409, 'CORE_METADATA_AMBIGUOUS'),
              )

            for (const doc of documents) {
              document = doc
            }
          }

          if (!document)
            return Either.failure(
              AppError.Http(503, 'CORE_METADATA_UNAVAILABLE'),
            )

          const record = document.toMutableJSON()

          return Either.success({
            kind: 'metadata',
            metadata: {
              workspaceId: input.workspaceId,
              connectionInstanceId: input.connectionInstanceId,
              dataSourceId,
              lastPulledAt: record.lastPulledAt,
              values: {
                activities: record.activities,
                taskStatuses: record.taskStatuses,
                taskPriorities: record.taskPriorities,
                trackStatuses: record.trackStatuses,
                participantRoles: record.participantRoles,
                estimationTypes: record.estimationTypes,
              },
            },
          })
        }
        if (input.action === 'task') {
          const document = await db.tasks
            .findOne({
              selector: {
                connectionInstanceId: input.connectionInstanceId,
                sourceId: input.taskId,
                dataSourceId,
              },
            })
            .exec()
          if (document === null)
            return Either.failure(AppError.NotFound('TASK_NOT_FOUND'))
          return Either.success({
            kind: 'task',
            task: toCoreTask(input.workspaceId, document.toMutableJSON()),
          })
        }
        if (input.action !== 'tasks')
          return Either.failure(AppError.Internal('CORE_QUERY_INVALID'))
        const query: MangoQuery<SyncTaskRxDBDTO> = {
          selector: {
            connectionInstanceId: input.connectionInstanceId,
            dataSourceId,
          },
          sort: [{ sourceId: 'asc' }],
          limit: input.limit + 1,
        }
        if (input.cursor !== undefined)
          query.selector = {
            ...query.selector,
            sourceId: { $gt: input.cursor },
          }
        if (input.offset !== undefined) query.skip = input.offset
        if (input.sortByUpdatedAt !== undefined)
          query.sort = [{ updatedAt: input.sortByUpdatedAt }]
        if (input.statusId !== undefined)
          query.selector = { ...query.selector, 'status.id': input.statusId }
        if (input.priorityId !== undefined)
          query.selector = {
            ...query.selector,
            'priority.id': input.priorityId,
          }
        if (input.assignedMemberId !== undefined)
          query.selector = {
            ...query.selector,
            $or: [
              { 'assignedTo.id': input.assignedMemberId },
              { participants: { $elemMatch: { id: input.assignedMemberId } } },
            ],
          }
        if (input.search !== undefined && input.search.length > 0) {
          const literal = input.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          query.selector = {
            ...query.selector,
            $and: [
              {
                $or: [
                  { title: { $regex: literal, $options: 'i' } },
                  { sourceId: { $regex: literal, $options: 'i' } },
                ],
              },
            ],
          }
        }
        const documents = await db.tasks.find(query).exec()
        const hasMore = documents.length > input.limit
        const pageDocuments = documents.slice(0, input.limit)
        const lastDocument = pageDocuments[pageDocuments.length - 1]
        if (hasMore && lastDocument === undefined)
          return Either.failure(AppError.Internal('CORE_TASK_PAGE_INVALID'))
        let nextCursor: string | undefined = undefined
        if (lastDocument !== undefined) {
          nextCursor = toCoreTask(
            input.workspaceId,
            lastDocument.toMutableJSON(),
          ).taskId
        }
        return Either.success({
          kind: 'tasks',
          tasks: pageDocuments.map((document) =>
            toCoreTask(input.workspaceId, document.toMutableJSON()),
          ),
          hasMore,
          nextCursor,
        })
      } catch (error) {
        if (error instanceof Error)
          return Either.failure(AppError.Internal(error.message))
        return Either.failure(AppError.Internal('CORE_CACHE_READ_FAILED'))
      }
    })
  }

  execute(
    input: LocalRuntimeCommand,
  ): Promise<Either<AppError, LocalRuntimeResult>> {
    return this.serial(async () => {
      if (input.action === 'batch') {
        const batch = await this.executeRuntimeBatch(input.commands)
        if (batch.isSuccess()) await this.releaseHeldEntries()
        return batch
      }

      const committed = await this.mutate(input)
      if (committed.isFailure()) return committed.forwardFailure()
      await this.releaseHeldEntries()
      return Either.success({
        ...committed.success.result,
        replayed: committed.success.replayed === true,
      })
    })
  }

  /**
   * Uma regra pode somar o dia inteiro: mudar uma entrada libera as outras que
   * ela retinha. Nas telas do Rastro, quem chama é a página de Entrada de Tempo.
   */
  private async releaseHeldEntries(): Promise<void> {
    const db = this.store.getState().db
    if (!db) return

    try {
      await requeueUnblockedQualityGateEntries(db)
    } catch (error) {
      // A mudança da pessoa já foi gravada e não pode voltar como falha.
      console.error('Falha ao liberar entradas de tempo retidas', error)
    }
  }

  query(
    input: LocalRuntimeQuery,
  ): Promise<Either<AppError, LocalRuntimeResult>> {
    return this.serial(async () => {
      try {
        const db = this.store.getState().db
        if (!db)
          return Either.failure(
            AppError.Http(503, 'WORKSPACE_DATABASE_UNAVAILABLE'),
          )
        if (input.action === 'get') {
          const document = await db.timeEntries.findOne(input.entryId).exec()
          if (!document) return Either.success(emptyResult())
          return Either.success(resultFor(document.toMutableJSON(true)))
        }
        if (input.action === 'detectOverlaps') {
          const query: MangoQuery<LocalTimeEntrySnapshot> = {
            selector: {
              _deleted: false,
              timeStatus: { $ne: 'suggestion' },
              startDate: { $lt: input.end },
              $or: [
                { endDate: { $gt: input.start } },
                { endDate: null },
                { endDate: { $exists: false } },
              ],
            },
          }
          if (input.excludeEntryId !== undefined)
            query.selector = {
              ...query.selector,
              id: { $ne: input.excludeEntryId },
            }
          const documents = await db.timeEntries.find(query).exec()
          const detected = await detectTimeOverlap(
            {
              workspaceId: input.workspaceId,
              interval: { start: input.start, end: input.end },
              excludeEntryId: input.excludeEntryId,
            },
            documents.map((document) => document.toMutableJSON(true)),
            () => new Date().toISOString(),
          )
          if (detected.isFailure()) return detected.forwardFailure()
          return Either.success({
            ...emptyResult(),
            overlap: detected.success,
          })
        }
        if (input.action === 'reviewQuality') {
          const qualityReviews = await reviewEntriesQuality(db, input.filter)
          return Either.success({ ...emptyResult(), qualityReviews })
        }
        if (input.action === 'timerState') {
          const timerDocuments = await db.timeEntries
            .find({
              selector: {
                timeStatus: { $in: ['running', 'paused'] },
              },
            })
            .exec()
          const active = timerDocuments.map((document) =>
            document.toMutableJSON(true),
          )
          if (active.length > 1)
            return Either.failure(AppError.Http(409, 'MULTIPLE_ACTIVE_TIMERS'))
          for (const record of active) return Either.success(resultFor(record))
          return Either.success(emptyResult())
        }

        const selector: MangoQuerySelector<SyncTimeEntryRxDBDTO> = {}
        const filter = input.filter
        if (filter.connectionInstanceId !== undefined)
          selector.connectionInstanceId = filter.connectionInstanceId
        if (filter.taskId !== undefined) selector['task.id'] = filter.taskId
        if (filter.source !== undefined) selector.source = filter.source

        const startDateRange: { $gte?: string; $lte?: string } = {}
        if (filter.startDate !== undefined)
          startDateRange.$gte = filter.startDate
        if (filter.endDate !== undefined) startDateRange.$lte = filter.endDate
        if (Object.keys(startDateRange).length > 0)
          selector.startDate = startDateRange

        const documents = await db.timeEntries.find({ selector }).exec()
        const selectedRecords = documents.map((document) =>
          document.toMutableJSON(true),
        )
        const entries = selectedRecords.map((record) => toPublicRecord(record))
        const pendingWrites = selectedRecords.some(
          (record) =>
            (!record._deleted && record.syncStatus !== 'synced') ||
            (record._deleted &&
              record.deletionConfirmed !== true &&
              record.remoteDeleted !== true),
        )
        return Either.success({ ...emptyResult(), entries, pendingWrites })
      } catch (error) {
        if (error instanceof Error)
          return Either.failure(AppError.Internal(error.message))
        return Either.failure(AppError.Internal('LOCAL_QUERY_FAILED'))
      }
    })
  }

  requestInternal(
    input: LocalPersistenceCommand,
  ): Promise<LocalPersistenceResponse> {
    return this.serial(async () => {
      if (input.action === 'batch') {
        if (
          !input.commandId.trim() ||
          input.workspaceId !== this.workspaceId ||
          input.commands.length === 0
        ) {
          return {
            ok: false,
            error: { messageKey: 'INVALID_COMMAND_SCOPE', statusCode: 422 },
          }
        }

        return this.executePersistenceBatch(input.commands)
      }

      if (
        !input.commandId.trim() ||
        !input.entryId.trim() ||
        input.workspaceId !== this.workspaceId
      )
        return {
          ok: false,
          error: { messageKey: 'INVALID_COMMAND_SCOPE', statusCode: 422 },
        }
      const committed = await this.mutate(input)
      if (committed.isFailure())
        return {
          ok: false,
          error: {
            messageKey: committed.failure.messageKey,
            statusCode: committed.failure.statusCode,
          },
        }
      const record = committed.success.after
      if (record._deleted)
        return {
          ok: true,
          record: null,
          replayed: committed.success.replayed === true,
        }
      return { ok: true, record, replayed: committed.success.replayed === true }
    })
  }

  async recover(): Promise<Either<AppError, void>> {
    const pending = await this.receipts.pending()
    if (pending.isFailure()) return pending.forwardFailure()
    for (const receipt of pending.success) {
      const result = await this.commitReceipt(receipt)
      if (result.isFailure()) {
        const stored = await this.receipts.get(receipt.id)
        if (stored.isSuccess() && stored.success?.status === 'rejected')
          continue
        return result.forwardFailure()
      }
    }

    await this.repairOrphanedDeletedTombstones()
    return Either.success()
  }

  private async repairOrphanedDeletedTombstones(): Promise<void> {
    const db = this.store.getState().db
    if (!db) return

    const mangoQuery = normalizeMangoQuery(db.timeEntries.schema.jsonSchema, {
      selector: {
        syncStatus: 'pending_push',
      },
      sort: [{ id: 'asc' }],
    })
    const queryResult = await db.timeEntries.storageInstance.query(
      prepareQuery(db.timeEntries.schema.jsonSchema, mangoQuery),
    )

    const toRepair: SyncTimeEntryRxDBDTO[] = []

    for (const rawDoc of queryResult.documents) {
      if (!rawDoc._deleted) continue

      const isUnlinkedLocal = rawDoc.connectionInstanceId.trim().length === 0
      const isUnpushedSuggestion =
        rawDoc.timeStatus === 'suggestion' &&
        !rawDoc.remoteId &&
        !rawDoc.creationState &&
        !rawDoc.confirmationState
      if (!isUnlinkedLocal && !isUnpushedSuggestion) continue

      toRepair.push({
        ...rawDoc,
        syncStatus: 'local_only',
      })
    }

    if (toRepair.length > 0) {
      await db.timeEntries.bulkUpsert(toRepair)
    }
  }

  async close(): Promise<Either<AppError, void>> {
    await this.tail
    try {
      await this.store.getState().destroy()
      await this.receipts.close()
      return Either.success()
    } catch (error) {
      if (error instanceof Error)
        return Either.failure(AppError.Internal(error.message))
      return Either.failure(AppError.Internal('WORKSPACE_CLOSE_FAILED'))
    }
  }

  serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation)
    this.tail = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  private async executeRuntimeBatch(
    commands: readonly LocalRuntimeUnitCommand[],
  ): Promise<Either<AppError, LocalRuntimeResult>> {
    const outcome = await this.mutateBatch(commands)

    if (outcome.isFailure()) {
      return outcome.forwardFailure()
    }

    const batchResults: LocalRuntimeBatchItemResult[] = []
    const entries: LocalRuntimeResult['entries'] = []
    let allReplayed = true
    let pendingWrites = false

    for (const item of outcome.success) {
      if (!item.ok) {
        allReplayed = false
        batchResults.push({
          commandId: item.commandId,
          entryId: item.entryId,
          ok: false,
          error: {
            messageKey: item.error.messageKey,
            statusCode: item.error.statusCode,
            details: item.error.details,
          },
        })
        continue
      }

      if (!item.replayed) {
        allReplayed = false
      }

      if (item.receipt.result.entry !== null) {
        entries.push(item.receipt.result.entry)
      }

      if (item.receipt.result.pendingWrites) {
        pendingWrites = true
      }

      batchResults.push({
        commandId: item.commandId,
        entryId: item.entryId,
        ok: true,
        replayed: item.replayed,
        entry: item.receipt.result.entry,
        deleted: item.receipt.result.deleted,
      })
    }

    return Either.success({
      ...emptyResult(),
      replayed: allReplayed && outcome.success.length > 0,
      entries,
      pendingWrites,
      batchResults,
    })
  }

  private async executePersistenceBatch(
    commands: readonly LocalPersistenceUnitCommand[],
  ): Promise<LocalPersistenceResponse> {
    for (const command of commands) {
      if (
        !command.commandId.trim() ||
        !command.entryId.trim() ||
        command.workspaceId !== this.workspaceId
      ) {
        return {
          ok: false,
          error: { messageKey: 'INVALID_COMMAND_SCOPE', statusCode: 422 },
        }
      }
    }

    const outcome = await this.mutateBatch(commands)

    if (outcome.isFailure()) {
      return {
        ok: false,
        error: {
          messageKey: outcome.failure.messageKey,
          statusCode: outcome.failure.statusCode,
        },
      }
    }

    const records: (LocalTimeEntrySnapshot | null)[] = []
    const batchResults: LocalPersistenceBatchItemResult[] = []
    let allReplayed = true

    for (const item of outcome.success) {
      if (!item.ok) {
        allReplayed = false
        records.push(null)
        batchResults.push({
          commandId: item.commandId,
          entryId: item.entryId,
          ok: false,
          error: {
            messageKey: item.error.messageKey,
            statusCode: item.error.statusCode,
          },
        })
        continue
      }

      if (!item.replayed) {
        allReplayed = false
      }

      const record = item.receipt.after._deleted ? null : item.receipt.after
      records.push(record)
      batchResults.push({
        commandId: item.commandId,
        entryId: item.entryId,
        ok: true,
        replayed: item.replayed,
        record,
      })
    }

    let lastRecord: LocalTimeEntrySnapshot | null = null
    const tailRecord = records[records.length - 1]

    if (tailRecord !== undefined) {
      lastRecord = tailRecord
    }

    return {
      ok: true,
      record: lastRecord,
      records,
      batchResults,
      replayed: allReplayed && outcome.success.length > 0,
    }
  }

  private async mutateBatch(commands: readonly BrowserCommand[]): Promise<
    Either<
      AppError,
      readonly (
        | {
            readonly ok: true
            readonly commandId: string
            readonly entryId: string
            readonly receipt: CommandReceipt
            readonly replayed: boolean
          }
        | {
            readonly ok: false
            readonly commandId: string
            readonly entryId: string
            readonly error: AppError
          }
      )[]
    >
  > {
    try {
      const recovery = await this.recover()
      if (recovery.isFailure()) return recovery.forwardFailure()

      const db = this.store.getState().db
      if (!db) {
        return Either.failure(
          AppError.Http(503, 'WORKSPACE_DATABASE_UNAVAILABLE'),
        )
      }

      const existingReceiptsResult = await this.receipts.getMany(
        commands.map((command) => command.commandId),
      )
      if (existingReceiptsResult.isFailure()) {
        return existingReceiptsResult.forwardFailure()
      }

      const existingReceipts = existingReceiptsResult.success
      const uniqueEntryIds = Array.from(
        new Set(commands.map((command) => command.entryId)),
      )
      const existingDocsMap = await db.timeEntries
        .findByIds(uniqueEntryIds)
        .exec()

      const stagedById = new Map<string, LocalTimeEntrySnapshot | null>()

      for (const id of uniqueEntryIds) {
        const doc = existingDocsMap.get(id)
        stagedById.set(id, doc ? doc.toMutableJSON(true) : null)
      }

      let hasActiveTimer = false
      const hasTimerStart = commands.some(
        (command) => command.action === 'timerStart',
      )

      if (hasTimerStart) {
        const active = await db.timeEntries
          .find({ selector: { timeStatus: { $in: ['running', 'paused'] } } })
          .exec()
        hasActiveTimer = active.length > 0
      }

      const outcomes: Array<
        | {
            readonly ok: true
            readonly commandId: string
            readonly entryId: string
            readonly receipt: CommandReceipt
            readonly replayed: boolean
          }
        | {
            readonly ok: false
            readonly commandId: string
            readonly entryId: string
            readonly error: AppError
          }
      > = []
      const preparedReceipts: CommandReceipt[] = []
      const rejectedReceipts: CommandReceipt[] = []
      const docsToUpsertById = new Map<string, LocalTimeEntrySnapshot>()
      const now = new Date().toISOString()

      for (const input of commands) {
        const fingerprint = commandFingerprint(input)
        const saved = existingReceipts.get(input.commandId)

        if (saved !== undefined) {
          if (saved.fingerprint !== fingerprint) {
            outcomes.push({
              ok: false,
              commandId: input.commandId,
              entryId: input.entryId,
              error: AppError.Http(409, 'COMMAND_ID_PAYLOAD_MISMATCH'),
            })
            continue
          }

          if (saved.status === 'committed') {
            outcomes.push({
              ok: true,
              commandId: input.commandId,
              entryId: input.entryId,
              receipt: saved,
              replayed: true,
            })
            continue
          }

          if (saved.status === 'rejected') {
            outcomes.push({
              ok: false,
              commandId: input.commandId,
              entryId: input.entryId,
              error: AppError.Http(409, 'COMMAND_STATE_CHANGED'),
            })
            continue
          }

          const stagedForResume = stagedById.get(input.entryId)
          const currentForResume =
            stagedForResume !== undefined ? stagedForResume : null
          const alreadyApplied =
            (currentForResume === null && saved.after._deleted) ||
            (currentForResume !== null &&
              (currentForResume.lastLocalCommandId === saved.id ||
                recordFingerprint(currentForResume) ===
                  recordFingerprint(saved.after)))

          if (alreadyApplied) {
            preparedReceipts.push(saved)
            outcomes.push({
              ok: true,
              commandId: input.commandId,
              entryId: input.entryId,
              receipt: saved,
              replayed: false,
            })
            continue
          }

          const matchesBefore =
            (currentForResume === null && saved.before === null) ||
            (currentForResume !== null &&
              saved.before !== null &&
              recordFingerprint(currentForResume) === saved.before)

          if (!matchesBefore) {
            rejectedReceipts.push({ ...saved, status: 'rejected' })
            outcomes.push({
              ok: false,
              commandId: input.commandId,
              entryId: input.entryId,
              error: AppError.Http(409, 'COMMAND_STATE_CHANGED'),
            })
            continue
          }

          preparedReceipts.push(saved)
          stagedById.set(input.entryId, saved.after)

          if (existingDocsMap.has(input.entryId) || !saved.after._deleted) {
            docsToUpsertById.set(input.entryId, saved.after)
          }

          outcomes.push({
            ok: true,
            commandId: input.commandId,
            entryId: input.entryId,
            receipt: saved,
            replayed: false,
          })
          continue
        }

        const stagedBefore = stagedById.get(input.entryId)
        const before = stagedBefore !== undefined ? stagedBefore : null
        const authorized = await this.authorize(input, before)

        if (authorized.isFailure()) {
          outcomes.push({
            ok: false,
            commandId: input.commandId,
            entryId: input.entryId,
            error: authorized.failure,
          })
          continue
        }

        if (input.action === 'acceptSuggestion' && before !== null) {
          const overlap = await this.detectAcceptanceOverlap(db, before)

          if (overlap.isFailure()) {
            outcomes.push({
              ok: false,
              commandId: input.commandId,
              entryId: input.entryId,
              error: overlap.failure,
            })
            continue
          }

          if (overlap.success.hasOverlap) {
            const token = input.confirmation?.conflictToken

            if (
              token === undefined ||
              token !== overlap.success.conflictToken
            ) {
              outcomes.push({
                ok: false,
                commandId: input.commandId,
                entryId: input.entryId,
                error: AppError.Http(409, 'TIME_ENTRY_OVERLAP_DETECTED'),
              })
              continue
            }
          }
        }

        const planned = planLocalRuntimeCommand(
          authorized.success,
          before,
          now,
          hasActiveTimer,
        )

        if (planned.isFailure()) {
          outcomes.push({
            ok: false,
            commandId: input.commandId,
            entryId: input.entryId,
            error: planned.failure,
          })
          continue
        }

        if (input.action === 'timerStart') {
          hasActiveTimer = true
        }

        let beforeFp: string | null = null

        if (before !== null) {
          beforeFp = recordFingerprint(before)
        }

        const afterSnapshot: LocalTimeEntrySnapshot = {
          ...planned.success,
          lastLocalCommandId: input.commandId,
        }
        const receipt: CommandReceipt = {
          id: input.commandId,
          fingerprint,
          entryId: input.entryId,
          before: beforeFp,
          after: afterSnapshot,
          status: 'prepared',
          result: resultFor(afterSnapshot),
        }

        preparedReceipts.push(receipt)
        stagedById.set(input.entryId, afterSnapshot)

        const existedInitially = existingDocsMap.has(input.entryId)

        if (existedInitially || !afterSnapshot._deleted) {
          docsToUpsertById.set(input.entryId, afterSnapshot)
        }

        outcomes.push({
          ok: true,
          commandId: input.commandId,
          entryId: input.entryId,
          receipt,
          replayed: false,
        })
      }

      if (preparedReceipts.length > 0) {
        const prepared = await this.receipts.saveMany(preparedReceipts)
        if (prepared.isFailure()) return prepared.forwardFailure()

        const docsToUpsert = Array.from(docsToUpsertById.values())

        if (docsToUpsert.length > 0) {
          await db.timeEntries.bulkUpsert(docsToUpsert)
        }

        const confirmedReceipts: CommandReceipt[] = preparedReceipts.map(
          (receipt) => ({
            ...receipt,
            status: 'committed',
          }),
        )
        const confirmed = await this.receipts.saveMany(confirmedReceipts)
        if (confirmed.isFailure()) return confirmed.forwardFailure()
      }

      if (rejectedReceipts.length > 0) {
        const rejected = await this.receipts.saveMany(rejectedReceipts)
        if (rejected.isFailure()) return rejected.forwardFailure()
      }

      return Either.success(outcomes)
    } catch (error) {
      if (error instanceof Error)
        return Either.failure(AppError.Internal(error.message))
      return Either.failure(AppError.Internal('LOCAL_MUTATION_FAILED'))
    }
  }

  private async mutate(
    input: BrowserCommand,
  ): Promise<Either<AppError, CommandReceipt>> {
    try {
      const recovery = await this.recover()
      if (recovery.isFailure()) return recovery.forwardFailure()
      const saved = await this.receipts.get(input.commandId)
      if (saved.isFailure()) return saved.forwardFailure()
      const fingerprint = commandFingerprint(input)
      if (saved.success) {
        if (saved.success.fingerprint !== fingerprint)
          return Either.failure(
            AppError.Http(409, 'COMMAND_ID_PAYLOAD_MISMATCH'),
          )
        if (saved.success.status === 'committed')
          return Either.success({ ...saved.success, replayed: true })
        if (saved.success.status === 'rejected')
          return Either.failure(AppError.Http(409, 'COMMAND_STATE_CHANGED'))
        return this.commitReceipt(saved.success)
      }
      const db = this.store.getState().db
      if (!db)
        return Either.failure(
          AppError.Http(503, 'WORKSPACE_DATABASE_UNAVAILABLE'),
        )
      const document = await db.timeEntries.findOne(input.entryId).exec()
      let before: LocalTimeEntrySnapshot | null = null
      if (document) {
        before = document.toMutableJSON(true)
      }
      let hasActiveTimer = false
      if (input.action === 'timerStart') {
        const active = await db.timeEntries
          .find({ selector: { timeStatus: { $in: ['running', 'paused'] } } })
          .exec()
        hasActiveTimer = active.length > 0
      }
      const authorized = await this.authorize(input, before)
      if (authorized.isFailure()) return authorized.forwardFailure()
      if (input.action === 'acceptSuggestion' && before !== null) {
        const overlap = await this.detectAcceptanceOverlap(db, before)
        if (overlap.isFailure()) return overlap.forwardFailure()
        if (overlap.success.hasOverlap) {
          const token = input.confirmation?.conflictToken
          if (token === undefined || token !== overlap.success.conflictToken)
            return Either.failure(
              AppError.Http(409, 'TIME_ENTRY_OVERLAP_DETECTED'),
            )
        }
      }
      const planned = planLocalRuntimeCommand(
        authorized.success,
        before,
        new Date().toISOString(),
        hasActiveTimer,
      )
      if (planned.isFailure()) return planned.forwardFailure()
      let beforeFp: string | null = null
      if (before !== null) {
        beforeFp = recordFingerprint(before)
      }
      const receipt: CommandReceipt = {
        id: input.commandId,
        fingerprint,
        entryId: input.entryId,
        before: beforeFp,
        after: { ...planned.success, lastLocalCommandId: input.commandId },
        status: 'prepared',
        result: resultFor(planned.success),
      }
      const prepared = await this.receipts.save(receipt)
      if (prepared.isFailure()) return prepared.forwardFailure()
      return this.commitReceipt(receipt)
    } catch (error) {
      if (error instanceof Error)
        return Either.failure(AppError.Internal(error.message))
      return Either.failure(AppError.Internal('LOCAL_MUTATION_FAILED'))
    }
  }

  private async commitReceipt(
    receipt: CommandReceipt,
  ): Promise<Either<AppError, CommandReceipt>> {
    const db = this.store.getState().db
    if (!db)
      return Either.failure(
        AppError.Http(503, 'WORKSPACE_DATABASE_UNAVAILABLE'),
      )
    const document = await db.timeEntries.findOne(receipt.entryId).exec()
    if (!document) {
      if (receipt.after._deleted) return this.confirmReceipt(receipt)
      if (receipt.before !== null) return this.rejectReceipt(receipt)
      await db.timeEntries.insert(receipt.after)
      return this.confirmReceipt(receipt)
    }

    const current = document.toMutableJSON(true)
    if (current.lastLocalCommandId === receipt.id)
      return this.confirmReceipt(receipt)
    if (recordFingerprint(current) === recordFingerprint(receipt.after))
      return this.confirmReceipt(receipt)
    if (
      receipt.before === null ||
      recordFingerprint(current) !== receipt.before
    )
      return this.rejectReceipt(receipt)
    const updated = await document.incrementalModify((latest) => {
      if (recordFingerprint(latest) !== receipt.before) return latest
      return receipt.after
    })
    if (updated.lastLocalCommandId !== receipt.id)
      return this.rejectReceipt(receipt)
    return this.confirmReceipt(receipt)
  }

  private async detectAcceptanceOverlap(
    db: AppDatabase,
    before: LocalTimeEntrySnapshot,
  ): Promise<Either<AppError, TimeOverlapDetectionResult>> {
    const end = before.endDate
    if (end === undefined || end === null)
      return Either.failure(AppError.ValidationError('INVALID_TIME_INTERVAL'))
    const query: MangoQuery<LocalTimeEntrySnapshot> = {
      selector: {
        _deleted: false,
        timeStatus: { $ne: 'suggestion' },
        id: { $ne: before.id },
        startDate: { $lt: end },
        $or: [
          { endDate: { $gt: before.startDate } },
          { endDate: null },
          { endDate: { $exists: false } },
        ],
      },
    }
    const documents = await db.timeEntries.find(query).exec()
    const detected = await detectTimeOverlap(
      {
        workspaceId: this.workspaceId,
        interval: { start: before.startDate, end },
        excludeEntryId: before.id,
      },
      documents.map((document) => document.toMutableJSON(true)),
      () => new Date().toISOString(),
    )
    if (detected.isFailure()) return detected.forwardFailure()
    return Either.success(detected.success)
  }

  private async rejectReceipt(
    receipt: CommandReceipt,
  ): Promise<Either<AppError, CommandReceipt>> {
    const rejected = await this.receipts.save({
      ...receipt,
      status: 'rejected',
    })
    if (rejected.isFailure()) return rejected.forwardFailure()
    return Either.failure(AppError.Http(409, 'COMMAND_STATE_CHANGED'))
  }

  private async confirmReceipt(
    receipt: CommandReceipt,
  ): Promise<Either<AppError, CommandReceipt>> {
    const committed: CommandReceipt = { ...receipt, status: 'committed' }
    const stored = await this.receipts.save(committed)
    if (stored.isFailure()) return stored.forwardFailure()
    return Either.success(committed)
  }
}

function toCoreTask(workspaceId: string, record: SyncTaskRxDBDTO): CoreTask {
  const task: CoreTask = {
    workspaceId,
    connectionInstanceId: record.connectionInstanceId,
    taskId: record.sourceId,
    dataSourceId: record.dataSourceId,
    title: record.title,
    status: { ...record.status },
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  }
  if (record.description !== undefined && record.description !== null)
    task.description = record.description
  if (record.url !== undefined && record.url !== null) task.url = record.url
  if (record.projectName !== undefined && record.projectName !== null)
    task.projectName = record.projectName
  if (record.tracker) task.tracker = record.tracker
  if (record.priority) task.priority = record.priority
  if (record.assignedTo) task.assignedTo = record.assignedTo
  return task
}
