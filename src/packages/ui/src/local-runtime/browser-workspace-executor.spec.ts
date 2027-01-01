import 'fake-indexeddb/auto'

import type {
  LocalPersistenceCommand,
  LocalTimeEntrySnapshot,
} from '@rastrokit/application'
import {
  getBlueprintPresetById,
  QUALITY_GATE_BLOCKED_ERROR_KEY,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from 'zustand'

import { saveQualityGatePolicy } from '@/lib/quality-gate-storage'
import {
  ensurePlugins,
  getOrCreateDatabase,
  removeDatabaseFromCache,
} from '@/stores/sync-store/storage'
import type { AppDatabase, SyncStore } from '@/stores/sync-store/types'

import { BrowserWorkspaceExecutor } from './browser-workspace-executor'
import { BrowserCommandReceipts } from './command-receipts'

function entry(id: string): LocalTimeEntrySnapshot {
  return {
    id,
    connectionInstanceId: 'connection',
    dataSourceId: 'source',
    _deleted: false,
    syncStatus: 'pending_push',
    task: { id: 'task' },
    activity: { id: 'activity' },
    user: { id: 'member' },
    startDate: '2026-10-08T10:00:00.000Z',
    endDate: '2026-10-08T11:00:00.000Z',
    timeSpent: 1,
    timeStatus: 'finished',
    source: 'manual',
    createdAt: '2026-10-08T10:00:00.000Z',
    updatedAt: '2026-10-08T11:00:00.000Z',
  }
}

function makeStore(database: AppDatabase) {
  return createStore<SyncStore>(() => ({
    db: database,
    statuses: {},
    isInitialized: true,
    init: async () => undefined,
    destroy: async () => undefined,
    drop: async () => undefined,
    resetDatabase: async () => undefined,
    forceSync: async () => undefined,
    reconcile: async () => undefined,
    connectDataSource: async () => undefined,
    disconnectDataSource: async () => undefined,
  }))
}

describe('Durable local command receipts with a real RxDB collection', () => {
  let database: AppDatabase
  let workspaceId: string
  let receipts: BrowserCommandReceipts
  let executor: BrowserWorkspaceExecutor

  beforeEach(async () => {
    workspaceId = crypto.randomUUID()
    await ensurePlugins(false)
    database = await getOrCreateDatabase(workspaceId, false, true)
    receipts = new BrowserCommandReceipts(workspaceId)
    executor = new BrowserWorkspaceExecutor(
      workspaceId,
      makeStore(database),
      receipts,
      async (input) => Either.success(input),
    )
  })
  afterEach(async () => {
    vi.restoreAllMocks()
    await receipts.delete()
    await database.close()
    removeDatabaseFromCache(workspaceId, true)
  })

  it('drops the stored data of the previous task when the entry moves to another task', async () => {
    const taskData = {
      id: 'connection::task',
      sourceId: 'task',
      title: 'Tarefa anterior',
    }
    await database.timeEntries.insert({ ...entry('moved'), taskData })

    async function update(commandId: string, taskId: string) {
      const updated = await executor.execute({
        action: 'update',
        workspaceId,
        commandId,
        entryId: 'moved',
        payload: { taskId, comments: commandId },
      })
      expect(updated.isSuccess()).toBe(true)
      const stored = await database.timeEntries.findOne('moved').exec()
      return stored?.toMutableJSON()
    }

    expect((await update('same', 'task'))?.taskData?.title).toBe(
      'Tarefa anterior',
    )

    const moved = await update('other', 'other-task')
    expect(moved?.task.id).toBe('other-task')
    expect(moved?.taskData).toBeUndefined()
  })

  it('applies the same rule to direct record edits, unless they bring the data of the new task', async () => {
    const taskData = {
      id: 'connection::task',
      sourceId: 'task',
      title: 'Tarefa anterior',
    }
    await database.timeEntries.bulkInsert([
      { ...entry('typed'), taskData },
      { ...entry('picked'), taskData },
    ])

    async function editTask(
      entryId: string,
      changes: Partial<LocalTimeEntrySnapshot>,
    ) {
      const response = await executor.requestInternal({
        action: 'editRecord',
        workspaceId,
        commandId: `edit-${entryId}`,
        entryId,
        changes,
      })
      expect(response.ok).toBe(true)
      const stored = await database.timeEntries.findOne(entryId).exec()
      return stored?.toMutableJSON().taskData
    }

    expect(
      await editTask('typed', { task: { id: 'other-task' } }),
    ).toBeUndefined()

    const picked = {
      id: 'connection::other-task',
      sourceId: 'other-task',
      title: 'Tarefa nova',
    }
    expect(
      await editTask('picked', {
        task: { id: 'other-task' },
        taskData: picked,
      }),
    ).toMatchObject({ title: 'Tarefa nova' })
  })

  it('sends again the entry held by the day limit after another entry of the day gets shorter', async () => {
    const base = getBlueprintPresetById('disabled')
    const saved = await saveQualityGatePolicy(database, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: {
        ...base,
        enabled: true,
        rules: {
          ...base.rules,
          'max-daily-hours': {
            severity: 'error',
            maxHours: 8,
            scope: 'workspace',
          },
        },
      },
    })
    expect(saved.isSuccess()).toBe(true)
    const held = {
      syncStatus: 'error',
      timeSpent: 5,
      syncFailure: {
        messageKey: QUALITY_GATE_BLOCKED_ERROR_KEY,
        statusCode: 422,
      },
    } as const
    await database.timeEntries.bulkInsert([
      { ...entry('shortened'), ...held },
      { ...entry('peer'), ...held },
    ])

    async function update(commandId: string, timeSpentSeconds: number) {
      const updated = await executor.execute({
        action: 'update',
        workspaceId,
        commandId,
        entryId: 'shortened',
        payload: { timeSpentSeconds },
      })
      expect(updated.isSuccess()).toBe(true)
      const peer = await database.timeEntries.findOne('peer').exec()
      return peer?.syncStatus
    }

    expect(await update('still-long', 4 * 3600)).toBe('error')
    expect(await update('short', 3 * 3600)).toBe('pending_push')
  })

  it('persists local metadata without a remote connection and rejects stale writes and deletion in use', async () => {
    const initial = await executor.queryCore(
      { action: 'localMetadata', workspaceId, connectionInstanceId: '' },
      '',
    )
    expect(initial.isSuccess()).toBe(true)
    const initialValue = initial.success
    if (initialValue.kind !== 'localMetadata')
      throw new Error('Expected local metadata')
    const activity = {
      id: 'local-development',
      name: 'Desenvolvimento local',
      icon: 'Code2',
      colors: { badge: '#123456', background: 'transparent', text: '#123456' },
    }
    const values = { ...initialValue.values, activities: [activity] }
    const saved = await executor.queryCore(
      {
        action: 'saveLocalMetadata',
        workspaceId,
        connectionInstanceId: '',
        values,
        revision: initialValue.revision,
      },
      '',
    )
    expect(saved.isSuccess()).toBe(true)
    const reloaded = await executor.queryCore(
      { action: 'localMetadata', workspaceId, connectionInstanceId: '' },
      '',
    )
    expect(reloaded.success).toMatchObject({
      kind: 'localMetadata',
      values: { activities: [activity] },
    })
    const stale = await executor.queryCore(
      {
        action: 'saveLocalMetadata',
        workspaceId,
        connectionInstanceId: '',
        values,
        revision: initialValue.revision,
      },
      '',
    )
    expect(stale.failure.statusCode).toBe(409)

    await database.timeEntries.insert({
      ...entry('local-entry'),
      connectionInstanceId: '',
      dataSourceId: '',
      syncStatus: 'local_only',
      activity: { id: activity.id },
    })
    const savedValue = saved.success
    if (savedValue.kind !== 'localMetadata')
      throw new Error('Expected local metadata')
    const remove = await executor.queryCore(
      {
        action: 'saveLocalMetadata',
        workspaceId,
        connectionInstanceId: '',
        values: initialValue.values,
        revision: savedValue.revision,
      },
      '',
    )
    expect(remove.failure.statusCode).toBe(422)
    expect(
      (await database.metadata.findOne('::metadata').exec())?.activities,
    ).toHaveLength(1)
  })

  it('enriches tasks through the owner without overwriting a pending local edit', async () => {
    const task = {
      id: 'OPAQUE-123',
      title: 'Original',
      status: { id: 'open', name: 'Open' },
      createdAt: new Date('2026-11-03T10:00:00Z'),
      updatedAt: new Date('2026-11-03T10:00:00Z'),
    }
    const first = await executor.queryCore(
      {
        action: 'cacheTasks',
        workspaceId,
        connectionInstanceId: 'connection',
        tasks: [task],
      },
      'source',
    )
    expect(first.isSuccess()).toBe(true)
    const document = await database.tasks
      .findOne('connection::OPAQUE-123')
      .exec()
    expect(document).not.toBeNull()
    if (!document) throw new Error('Missing task')
    await document.incrementalPatch({
      syncStatus: 'pending_push',
      title: 'Edição local',
    })
    await executor.queryCore(
      {
        action: 'cacheTasks',
        workspaceId,
        connectionInstanceId: 'connection',
        tasks: [
          {
            ...task,
            title: 'Atualização remota',
            updatedAt: new Date('2026-11-03T11:00:00Z'),
          },
        ],
      },
      'source',
    )
    expect((await database.tasks.findOne(document.id).exec())?.title).toBe(
      'Edição local',
    )
  })

  it('reads bounded local tasks with pure source IDs, deterministic ordering and literal search', async () => {
    const common = {
      dataSourceId: 'source',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      lastPushedAt: null,
      lastReconciledAt: null,
      status: { id: 'open', name: 'Open' },
      createdAt: '2026-10-08T10:00:00.000Z',
      updatedAt: '2026-10-08T10:00:00.000Z',
      timeEntryIds: [],
    }
    const tasks: import('@/local-db/schemas/tasks-sync-schema').SyncTaskRxDBDTO[] =
      [
        {
          ...common,
          id: 'connection::b',
          sourceId: 'b',
          connectionInstanceId: 'connection',
          title: 'Document [SDK].',
        },
        {
          ...common,
          id: 'connection::a',
          sourceId: 'a',
          connectionInstanceId: 'connection',
          title: 'Another task',
        },
        {
          ...common,
          id: 'other::a',
          sourceId: 'a',
          connectionInstanceId: 'other',
          title: 'Other connection',
        },
      ]
    await database.tasks.bulkInsert(tasks)
    const result = await executor.queryCore(
      {
        action: 'tasks',
        workspaceId,
        connectionInstanceId: 'connection',
        limit: 1,
      },
      'source',
    )
    expect(result.isSuccess()).toBe(true)
    if (result.isFailure() || result.success.kind !== 'tasks')
      return expect.fail('Expected task page')
    expect(result.success.tasks.map((task) => task.taskId)).toEqual(['a'])
    expect(result.success.hasMore).toBe(true)
    expect(result.success.tasks).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'connection::a' }),
      ]),
    )
    const searched = await executor.queryCore(
      {
        action: 'tasks',
        workspaceId,
        connectionInstanceId: 'connection',
        limit: 10,
        search: '[sdk].',
      },
      'source',
    )
    expect(searched.isSuccess()).toBe(true)
    if (searched.isFailure() || searched.success.kind !== 'tasks')
      return expect.fail('Expected searched page')
    expect(searched.success.tasks.map((task) => task.taskId)).toEqual(['b'])
    const one = await executor.queryCore(
      {
        action: 'task',
        workspaceId,
        connectionInstanceId: 'other',
        taskId: 'a',
      },
      'source',
    )
    expect(one.isSuccess()).toBe(true)
    if (one.isFailure() || one.success.kind !== 'task')
      return expect.fail('Expected task')
    expect(one.success.task.title).toBe('Other connection')
    const removed = await database.tasks.findOne('connection::a').exec()
    if (removed === null) return expect.fail('Expected seeded record')
    await removed.remove()
    const missing = await executor.queryCore(
      {
        action: 'task',
        workspaceId,
        connectionInstanceId: 'connection',
        taskId: 'a',
      },
      'source',
    )
    expect(missing.isFailure()).toBe(true)
    if (missing.isSuccess()) return expect.fail('Expected missing task')
    expect(missing.failure.messageKey).toBe('TASK_NOT_FOUND')
  })

  it('distinguishes absent metadata from an available empty snapshot and hides storage fields', async () => {
    const input: import('@rastrokit/application').CoreCacheQuery = {
      action: 'metadata',
      workspaceId,
      connectionInstanceId: 'connection',
    }
    const missing = await executor.queryCore(input, 'source')
    expect(missing.isFailure()).toBe(true)
    if (missing.isSuccess()) return expect.fail('Expected metadata unavailable')
    expect(missing.failure.messageKey).toBe('CORE_METADATA_UNAVAILABLE')
    await database.metadata.insert({
      id: 'connection::metadata',
      sourceId: 'metadata',
      connectionInstanceId: 'connection',
      dataSourceId: 'source',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: '2026-10-08T10:00:00.000Z',
      activities: [],
      taskStatuses: [],
      taskPriorities: [],
      trackStatuses: [],
      participantRoles: [],
      estimationTypes: [],
    })
    const result = await executor.queryCore(input, 'source')
    expect(result.isSuccess()).toBe(true)
    if (result.isFailure() || result.success.kind !== 'metadata')
      return expect.fail('Expected metadata')
    expect(result.success.metadata.values.activities).toEqual([])
    expect(result.success.metadata).not.toHaveProperty('id')
    expect(result.success.metadata).not.toHaveProperty('syncStatus')
  })

  it('does not acknowledge deletion when the document changes before the compare-and-set', async () => {
    const record = entry(crypto.randomUUID())
    const document = await database.timeEntries.insert(record)
    const modify = document.incrementalModify.bind(document)
    vi.spyOn(document, 'incrementalModify').mockImplementationOnce(
      async (mutation) => {
        await modify((latest) => ({
          ...latest,
          comments: 'Concurrent edit',
          updatedAt: '2026-10-08T11:01:00.000Z',
        }))
        return modify(mutation)
      },
    )
    const result = await executor.requestInternal({
      action: 'deleteRecord',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: record.id,
    })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.statusCode).toBe(409)
    expect(await database.timeEntries.findOne(record.id).exec()).not.toBeNull()
    expect((await executor.recover()).isSuccess()).toBe(true)
  })

  it('recovers a committed local effect after the remote acknowledgement changes sync metadata', async () => {
    const record = entry(crypto.randomUUID())
    const command: LocalPersistenceCommand = {
      action: 'insertRecord',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: record.id,
      record,
    }
    const save = receipts.save.bind(receipts)
    vi.spyOn(receipts, 'save').mockImplementation(async (receipt) => {
      if (receipt.status === 'committed')
        return Either.failure(
          AppError.Internal('SIMULATED_RECEIPT_COMMIT_FAILURE'),
        )
      return save(receipt)
    })
    const initial = await executor.requestInternal(command)
    expect(initial.ok).toBe(false)
    const document = await database.timeEntries.findOne(record.id).exec()
    expect(document).not.toBeNull()
    if (!document) return
    await document.incrementalPatch({
      remoteId: 'confirmed-remote-id',
      syncStatus: 'synced',
      lastPushedAt: '2026-10-08T11:02:00.000Z',
    })
    vi.restoreAllMocks()
    const recovery = await executor.recover()
    expect(recovery.isSuccess()).toBe(true)
    const replay = await executor.requestInternal(command)
    expect(replay.ok).toBe(true)
    expect(await database.timeEntries.count().exec()).toBe(1)
    const persisted = await database.timeEntries.findOne(record.id).exec()
    expect(persisted?.remoteId).toBe('confirmed-remote-id')
  })

  it('rejects a pre-commit divergence without leaving a prepared command blocking the workspace', async () => {
    const record = entry(crypto.randomUUID())
    const document = await database.timeEntries.insert(record)
    const save = receipts.save.bind(receipts)
    vi.spyOn(receipts, 'save').mockImplementationOnce(async (receipt) => {
      const saved = await save(receipt)
      await document.incrementalPatch({
        remoteId: 'remote-acknowledgement',
        syncStatus: 'synced',
      })
      return saved
    })
    const rejected = await executor.requestInternal({
      action: 'editRecord',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: record.id,
      changes: { comments: 'Requested local change' },
    })
    expect(rejected.ok).toBe(false)
    vi.restoreAllMocks()
    expect((await executor.recover()).isSuccess()).toBe(true)
    const next = await executor.requestInternal({
      action: 'editRecord',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: record.id,
      changes: { comments: 'Another operation' },
    })
    expect(next.ok).toBe(true)
  })

  it('detects only native interval candidates and preserves the conflict token', async () => {
    const conflict = entry(crypto.randomUUID())
    const outside = {
      ...entry(crypto.randomUUID()),
      startDate: '2026-10-08T12:00:00.000Z',
      endDate: '2026-10-08T13:00:00.000Z',
    }
    const deleted = {
      ...entry(crypto.randomUUID()),
      _deleted: true,
    }
    await database.timeEntries.bulkInsert([conflict, outside, deleted])

    const result = await executor.query({
      action: 'detectOverlaps',
      workspaceId,
      start: '2026-10-08T10:30:00.000Z',
      end: '2026-10-08T10:45:00.000Z',
    })

    expect(result.isSuccess()).toBe(true)
    if (result.isFailure()) return expect.fail('Expected overlap result')
    expect(result.success.overlap?.hasOverlap).toBe(true)
    expect(result.success.overlap?.conflicts.map((item) => item.id)).toEqual([
      conflict.id,
    ])
    expect(result.success.overlap?.conflictToken).toMatch(/^[a-f0-9]{64}$/)
  })

  it('requires the current conflict token before accepting a suggestion', async () => {
    const suggestion = {
      ...entry(crypto.randomUUID()),
      timeStatus: 'suggestion' as const,
      source: 'addon' as const,
      syncStatus: 'local_only' as const,
    }
    const conflict = entry(crypto.randomUUID())
    const suggestionEnd = suggestion.endDate
    if (suggestionEnd === undefined || suggestionEnd === null)
      return expect.fail('Expected suggestion end')
    await database.timeEntries.bulkInsert([suggestion, conflict])

    const rejected = await executor.execute({
      action: 'acceptSuggestion',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: suggestion.id,
    })
    expect(rejected.isFailure()).toBe(true)
    if (rejected.isSuccess()) return expect.fail('Expected overlap rejection')
    expect(rejected.failure.messageKey).toBe('TIME_ENTRY_OVERLAP_DETECTED')
    expect(rejected.failure.statusCode).toBe(409)

    const detected = await executor.query({
      action: 'detectOverlaps',
      workspaceId,
      start: suggestion.startDate,
      end: suggestionEnd,
      excludeEntryId: suggestion.id,
    })
    expect(detected.isSuccess()).toBe(true)
    if (detected.isFailure() || detected.success.overlap === undefined)
      return expect.fail('Expected conflict token')
    const token = detected.success.overlap.conflictToken
    if (token === undefined) return expect.fail('Expected conflict token')

    const accepted = await executor.execute({
      action: 'acceptSuggestion',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: suggestion.id,
      confirmation: { conflictToken: token },
    })
    expect(accepted.isSuccess()).toBe(true)
  })

  it('rejects a stale conflict token after the persisted candidate changes', async () => {
    const suggestion = {
      ...entry(crypto.randomUUID()),
      timeStatus: 'suggestion' as const,
      source: 'addon' as const,
      syncStatus: 'local_only' as const,
    }
    const conflict = entry(crypto.randomUUID())
    const suggestionEnd = suggestion.endDate
    if (suggestionEnd === undefined || suggestionEnd === null)
      return expect.fail('Expected suggestion end')
    await database.timeEntries.bulkInsert([suggestion, conflict])
    const detected = await executor.query({
      action: 'detectOverlaps',
      workspaceId,
      start: suggestion.startDate,
      end: suggestionEnd,
      excludeEntryId: suggestion.id,
    })
    if (detected.isFailure() || detected.success.overlap === undefined)
      return expect.fail('Expected conflict token')
    const token = detected.success.overlap.conflictToken
    if (token === undefined) return expect.fail('Expected conflict token')

    const document = await database.timeEntries.findOne(conflict.id).exec()
    if (document === null) return expect.fail('Expected conflict document')
    await document.incrementalPatch({
      updatedAt: '2026-10-08T11:01:00.000Z',
    })

    const accepted = await executor.execute({
      action: 'acceptSuggestion',
      workspaceId,
      commandId: crypto.randomUUID(),
      entryId: suggestion.id,
      confirmation: { conflictToken: token },
    })
    expect(accepted.isFailure()).toBe(true)
    if (accepted.isSuccess())
      return expect.fail('Expected stale token rejection')
    expect(accepted.failure.messageKey).toBe('TIME_ENTRY_OVERLAP_DETECTED')
    expect(accepted.failure.statusCode).toBe(409)
  })

  it('repairs orphaned deleted local tombstones stuck in pending_push during recover()', async () => {
    const orphanDeleted: LocalTimeEntrySnapshot = {
      ...entry(crypto.randomUUID()),
      connectionInstanceId: '',
      dataSourceId: '',
      _deleted: true,
      syncStatus: 'pending_push',
      remoteId: null,
    }
    const connectedPendingDelete: LocalTimeEntrySnapshot = {
      ...entry(crypto.randomUUID()),
      connectionInstanceId: 'connection-1',
      _deleted: true,
      syncStatus: 'pending_push',
      remoteId: 'remote-99',
    }
    await database.timeEntries.bulkInsert([
      orphanDeleted,
      connectedPendingDelete,
    ])

    const recovered = await executor.recover()
    expect(recovered.isSuccess()).toBe(true)

    const docs = await database.timeEntries.storageInstance.findDocumentsById(
      [orphanDeleted.id, connectedPendingDelete.id],
      true,
    )
    const repaired = docs.find((item) => item.id === orphanDeleted.id)
    const untouchedRemote = docs.find(
      (item) => item.id === connectedPendingDelete.id,
    )
    expect(repaired?.syncStatus).toBe('local_only')
    expect(untouchedRemote?.syncStatus).toBe('pending_push')
  })

  it('uses targeted selector queries instead of unqualified find() for timerState and filtered list queries', async () => {
    const runningTimer: LocalTimeEntrySnapshot = {
      ...entry(crypto.randomUUID()),
      timeStatus: 'running',
      source: 'timer',
      endDate: null,
      startDate: '2026-10-08T10:00:00.000Z',
    }
    const finishedEntry: LocalTimeEntrySnapshot = {
      ...entry(crypto.randomUUID()),
      connectionInstanceId: 'conn-A',
      task: { id: 'task-42' },
      source: 'manual',
      startDate: '2026-10-08T11:00:00.000Z',
    }
    await database.timeEntries.bulkInsert([runningTimer, finishedEntry])

    const findSpy = vi.spyOn(database.timeEntries, 'find')

    const timerRes = await executor.query({
      action: 'timerState',
      workspaceId,
    })
    expect(timerRes.isSuccess()).toBe(true)
    expect(timerRes.success?.timer?.status).toBe('running')

    const listRes = await executor.query({
      action: 'list',
      workspaceId,
      filter: {
        connectionInstanceId: 'conn-A',
        taskId: 'task-42',
        source: 'manual',
        startDate: '2026-10-08T00:00:00.000Z',
        endDate: '2026-10-08T23:59:59.999Z',
      },
    })
    expect(listRes.isSuccess()).toBe(true)
    expect(listRes.success?.entries.map((item) => item.id)).toEqual([
      finishedEntry.id,
    ])

    expect(findSpy).toHaveBeenCalledTimes(2)
    for (const call of findSpy.mock.calls) {
      expect(call[0]?.selector).toBeDefined()
    }

    const partialDateRes = await executor.query({
      action: 'list',
      workspaceId,
      filter: {
        startDate: '2026-10-08T10:30:00.000Z',
      },
    })
    expect(partialDateRes.isSuccess()).toBe(true)
    expect(partialDateRes.success?.entries.map((item) => item.id)).toEqual([
      finishedEntry.id,
    ])
  })

  it('commits mixed LocalRuntime batch commands in one RxDB bulkUpsert with per-item idempotency', async () => {
    await database.timeEntries.insert({
      ...entry('sug-old'),
      syncStatus: 'local_only',
      timeStatus: 'suggestion',
      startDate: '2026-10-08T08:00:00.000Z',
      endDate: '2026-10-08T08:30:00.000Z',
      timeSpent: 0.5,
    })
    await database.timeEntries.insert({
      ...entry('existing-1'),
      syncStatus: 'synced',
      timeStatus: 'finished',
      startDate: '2026-10-08T09:00:00.000Z',
      endDate: '2026-10-08T10:00:00.000Z',
      timeSpent: 1,
    })

    const bulkUpsertSpy = vi.spyOn(database.timeEntries, 'bulkUpsert')
    const insertSpy = vi.spyOn(database.timeEntries, 'insert')

    const batchCommand = {
      action: 'batch' as const,
      workspaceId,
      commandId: 'batch-day-close-1',
      commands: [
        {
          action: 'dismissSuggestion' as const,
          workspaceId,
          commandId: 'batch-day-close-1:dismiss',
          entryId: 'sug-old',
        },
        {
          action: 'update' as const,
          workspaceId,
          commandId: 'batch-day-close-1:extend',
          entryId: 'existing-1',
          payload: {
            endDate: '2026-10-08T10:30:00.000Z',
            timeSpentSeconds: 5400,
          },
        },
        {
          action: 'create' as const,
          workspaceId,
          commandId: 'batch-day-close-1:create-1',
          entryId: 'new-1',
          payload: {
            taskId: 'task-1',
            userId: 'member',
            connectionInstanceId: 'connection',
            dataSourceId: 'source',
            startDate: '2026-10-08T10:30:00.000Z',
            endDate: '2026-10-08T12:00:00.000Z',
            timeSpentSeconds: 5400,
            comments: 'Desenvolvimento em lote',
          },
        },
      ],
    }

    const first = await executor.execute(batchCommand)
    expect(first.isSuccess()).toBe(true)
    expect(first.success.batchResults).toHaveLength(3)
    expect(first.success.batchResults?.every((item) => item.ok)).toBe(true)
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(1)
    expect(insertSpy).not.toHaveBeenCalled()

    const replay = await executor.execute(batchCommand)
    expect(replay.isSuccess()).toBe(true)
    expect(replay.success.replayed).toBe(true)
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(1)

    const docs = await database.timeEntries.find().exec()
    const ids = docs.map((doc) => doc.id).sort()
    expect(ids).toEqual(['existing-1', 'new-1'])
  })

  it('commits mixed LocalPersistence batch commands in one RxDB bulkUpsert', async () => {
    await database.timeEntries.insert({
      ...entry('edit-target'),
      comments: 'Antes',
    })
    await database.timeEntries.insert({
      ...entry('delete-target'),
      syncStatus: 'local_only',
      timeStatus: 'suggestion',
    })

    const bulkUpsertSpy = vi.spyOn(database.timeEntries, 'bulkUpsert')
    const insertSpy = vi.spyOn(database.timeEntries, 'insert')

    const response = await executor.requestInternal({
      action: 'batch',
      workspaceId,
      commandId: 'persist-batch-1',
      commands: [
        {
          action: 'insertRecord',
          workspaceId,
          commandId: 'persist-batch-1:insert',
          entryId: 'inserted-1',
          record: entry('inserted-1'),
        },
        {
          action: 'editRecord',
          workspaceId,
          commandId: 'persist-batch-1:edit',
          entryId: 'edit-target',
          changes: { comments: 'Depois' },
        },
        {
          action: 'deleteRecord',
          workspaceId,
          commandId: 'persist-batch-1:delete',
          entryId: 'delete-target',
        },
      ],
    })

    expect(response.ok).toBe(true)
    if (response.ok) {
      expect(response.batchResults).toHaveLength(3)
      expect(response.batchResults?.every((item) => item.ok)).toBe(true)
    }
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(1)
    expect(insertSpy).not.toHaveBeenCalled()

    const edited = await database.timeEntries.findOne('edit-target').exec()
    const inserted = await database.timeEntries.findOne('inserted-1').exec()
    const deleted = await database.timeEntries.findOne('delete-target').exec()
    expect(edited?.comments).toBe('Depois')
    expect(inserted?.id).toBe('inserted-1')
    expect(deleted).toBeNull()
  })

  it('handles worst-case 50-item create, update, and delete batches in 1 bulkUpsert each without degradation', async () => {
    const bulkUpsertSpy = vi.spyOn(database.timeEntries, 'bulkUpsert')
    const insertSpy = vi.spyOn(database.timeEntries, 'insert')
    const count = 50

    const creates = Array.from({ length: count }, (_, index) => ({
      action: 'create' as const,
      workspaceId,
      commandId: `stress-batch:create:${index}`,
      entryId: `stress-entry-${index}`,
      payload: {
        taskId: 'task-1',
        userId: 'member',
        connectionInstanceId: 'connection',
        dataSourceId: 'source',
        startDate: new Date(Date.UTC(2026, 9, 8, 8, index * 5)).toISOString(),
        endDate: new Date(Date.UTC(2026, 9, 8, 8, index * 5 + 4)).toISOString(),
        timeSpentSeconds: 240,
        comments: `Stress batch entry #${index}`,
      },
    }))

    const t0 = performance.now()
    const created = await executor.execute({
      action: 'batch',
      workspaceId,
      commandId: 'stress-batch:create',
      commands: creates,
    })
    const createMs = performance.now() - t0

    expect(created.isSuccess()).toBe(true)
    expect(created.success.batchResults).toHaveLength(count)
    expect(created.success.batchResults?.every((item) => item.ok)).toBe(true)
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(1)
    expect(insertSpy).not.toHaveBeenCalled()
    expect(createMs).toBeLessThan(1500)

    const updates = creates.map((cmd, index) => ({
      action: 'update' as const,
      workspaceId,
      commandId: `stress-batch:update:${index}`,
      entryId: cmd.entryId,
      payload: {
        comments: `Updated batch entry #${index}`,
      },
    }))

    const t1 = performance.now()
    const updated = await executor.execute({
      action: 'batch',
      workspaceId,
      commandId: 'stress-batch:update',
      commands: updates,
    })
    const updateMs = performance.now() - t1

    expect(updated.isSuccess()).toBe(true)
    expect(updated.success.batchResults?.every((item) => item.ok)).toBe(true)
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(2)
    expect(updateMs).toBeLessThan(1500)

    const deletes = creates.map((cmd, index) => ({
      action: 'delete' as const,
      workspaceId,
      commandId: `stress-batch:delete:${index}`,
      entryId: cmd.entryId,
    }))

    const t2 = performance.now()
    const deleted = await executor.execute({
      action: 'batch',
      workspaceId,
      commandId: 'stress-batch:delete',
      commands: deletes,
    })
    const deleteMs = performance.now() - t2

    expect(deleted.isSuccess()).toBe(true)
    expect(
      deleted.success.batchResults?.every((item) => item.ok && item.deleted),
    ).toBe(true)
    expect(bulkUpsertSpy).toHaveBeenCalledTimes(3)
    expect(deleteMs).toBeLessThan(1500)

    const remaining = await database.timeEntries.find().exec()
    expect(remaining).toHaveLength(0)
  })
})
