import {
  computeEntryQualityFingerprint,
  getBlueprintPresetById,
  type IHostBridge,
  QUALITY_GATE_BLOCKED_ERROR_KEY,
} from '@rastrokit/application'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  evaluatePushEntryWithQualityGate,
  readQualityGatePolicies,
  removeConnectionQualityGatePolicy,
  saveQualityGateOverrideReceipt,
  saveQualityGatePolicy,
  toQualityGateEntryInput,
} from '@/lib/quality-gate-storage'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { TimeEntriesReplication } from '@/stores/sync-store/replication-strategies/TimeEntriesReplication'
import {
  ensurePlugins,
  getOrCreateDatabase,
  removeDatabaseFromCache,
} from '@/stores/sync-store/storage'
import type { AppDatabase } from '@/stores/sync-store/types'

function makeEntryDoc(
  overrides: Partial<SyncTimeEntryRxDBDTO> = {},
): SyncTimeEntryRxDBDTO {
  const now = '2026-12-23T12:00:00.000Z'

  return {
    id: 'entry-qg-1',
    connectionInstanceId: 'conn-1',
    dataSourceId: 'redmine',
    _deleted: false,
    syncStatus: 'pending_push',
    remoteId: null,
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: '81249' },
    activity: { id: '9', name: 'Desenvolvimento' },
    user: { id: '1', name: 'Dev' },
    startDate: '2026-12-23T09:00:00.000Z',
    endDate: '2026-12-23T10:07:00.000Z',
    timeSpent: 1.1167,
    comments: 'Ajustes',
    timeStatus: 'finished',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

describe('Quality Gate Storage & Non-Destructive Push Gate', () => {
  let db: AppDatabase
  let workspaceId: string

  beforeEach(async () => {
    workspaceId = `ws-qg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    await ensurePlugins(false)
    db = await getOrCreateDatabase(workspaceId, false, true)
  })

  afterEach(async () => {
    await db.close()
    removeDatabaseFromCache(workspaceId, true)
  })

  it('persiste Blueprints de workspace e override de conexão em RxDB', async () => {
    const moderate = getBlueprintPresetById('consulting-tm-moderate')
    const strict = getBlueprintPresetById('consulting-tm-strict')

    const savedWs = await saveQualityGatePolicy(db, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: moderate,
    })
    expect(savedWs.isSuccess()).toBe(true)

    const savedConn = await saveQualityGatePolicy(db, {
      scope: 'connection',
      connectionInstanceId: 'conn-1',
      blueprint: strict,
    })
    expect(savedConn.isSuccess()).toBe(true)

    const loaded = await readQualityGatePolicies(db)
    expect(loaded.workspaceBlueprint?.id).toBe('consulting-tm-moderate')
    expect(loaded.connectionBlueprints['conn-1']?.id).toBe(
      'consulting-tm-strict',
    )

    await removeConnectionQualityGatePolicy(db, 'conn-1')
    const afterRemove = await readQualityGatePolicies(db)
    expect(afterRemove.connectionBlueprints['conn-1']).toBeUndefined()
  })

  it('retém entrada violando erro no Push Gate sem disparar HTTP e libera após override justificado', async () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    await saveQualityGatePolicy(db, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: strict,
    })

    const badEntry = makeEntryDoc({
      comments: 'Ajustes',
      timeSpent: 1.1167,
    })
    await db.timeEntries.insert(badEntry)

    const pushMock = vi.fn<IHostBridge['timeEntries']['push']>()
    const client: Pick<IHostBridge, 'timeEntries'> = {
      timeEntries: {
        pull: vi.fn(),
        push: pushMock,
        listTimeEntries: vi.fn(),
      },
    }

    const replication = new TimeEntriesReplication(
      client,
      workspaceId,
      'conn-1',
      'redmine',
      db.timeEntries,
      (entry) => evaluatePushEntryWithQualityGate(db, entry),
    )

    await replication.push([{ newDocumentState: badEntry }])

    expect(pushMock).not.toHaveBeenCalled()

    const storedAfterBlock = await db.timeEntries.findOne(badEntry.id).exec()
    expect(storedAfterBlock?.syncStatus).toBe('error')
    expect(storedAfterBlock?.syncFailure?.messageKey).toBe(
      QUALITY_GATE_BLOCKED_ERROR_KEY,
    )

    const evaluation = await evaluatePushEntryWithQualityGate(db, badEntry)
    expect(evaluation.isPushBlocked).toBe(true)

    const fingerprint = computeEntryQualityFingerprint(
      toQualityGateEntryInput(badEntry),
    )
    await saveQualityGateOverrideReceipt(db, {
      entryId: badEntry.id,
      ruleIds: evaluation.activeErrorRuleIds,
      reason: 'Justificativa validada junto ao Tech Lead da squad',
      contentFingerprint: fingerprint,
      approvedAt: '2026-12-23T18:00:00.000Z',
    })

    const requeuedDoc = await db.timeEntries.findOne(badEntry.id).exec()
    expect(requeuedDoc?.syncStatus).toBe('pending_push')

    pushMock.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: [
        {
          id: 'remote-501',
          originalId: badEntry.id,
          correlationId: badEntry.id,
          task: badEntry.task,
          activity: badEntry.activity,
          user: badEntry.user,
          timeSpent: badEntry.timeSpent,
          comments: badEntry.comments,
          startDate: new Date(badEntry.startDate),
          endDate: new Date(
            badEntry.endDate ? badEntry.endDate : badEntry.startDate,
          ),
          createdAt: new Date(badEntry.createdAt),
          updatedAt: new Date('2026-12-23T18:05:00.000Z'),
        },
      ],
    })

    const freshSnapshot = requeuedDoc?.toMutableJSON(true)
    expect(freshSnapshot).toBeDefined()

    if (freshSnapshot) {
      await replication.push([{ newDocumentState: freshSnapshot }])
    }

    expect(pushMock).toHaveBeenCalledTimes(1)
    const syncedDoc = await db.timeEntries.findOne(badEntry.id).exec()
    expect(syncedDoc?.syncStatus).toBe('synced')
    expect(syncedDoc?.remoteId).toBe('remote-501')
  })

  it('re-enfileira automaticamente entradas retidas quando o Blueprint é relaxado ou desativado', async () => {
    const strict = getBlueprintPresetById('consulting-tm-strict')
    await saveQualityGatePolicy(db, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: strict,
    })

    const badEntry = makeEntryDoc({ comments: 'Ajustes' })
    await db.timeEntries.insert(badEntry)

    const pushMock = vi.fn<IHostBridge['timeEntries']['push']>()
    const replication = new TimeEntriesReplication(
      {
        timeEntries: {
          pull: vi.fn(),
          push: pushMock,
          listTimeEntries: vi.fn(),
        },
      },
      workspaceId,
      'conn-1',
      'redmine',
      db.timeEntries,
      (entry) => evaluatePushEntryWithQualityGate(db, entry),
    )

    await replication.push([{ newDocumentState: badEntry }])
    expect(pushMock).not.toHaveBeenCalled()

    const disabled = getBlueprintPresetById('disabled')
    const saved = await saveQualityGatePolicy(db, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: disabled,
    })
    expect(saved.isSuccess()).toBe(true)

    if (saved.isSuccess()) {
      expect(saved.success.releasedConnectionIds).toContain('conn-1')
    }

    const releasedDoc = await db.timeEntries.findOne(badEntry.id).exec()
    expect(releasedDoc?.syncStatus).toBe('pending_push')
  })

  it('prioriza status atualizado em db.tasks sobre taskData obsoleto e resolve activityName via db.metadata no Push Gate', async () => {
    const baseStrict = getBlueprintPresetById('consulting-tm-strict')
    await saveQualityGatePolicy(db, {
      scope: 'workspace',
      connectionInstanceId: null,
      blueprint: {
        ...baseStrict,
        rules: {
          ...baseStrict.rules,
          'disallow-task-statuses': {
            severity: 'error',
            blockedStatuses: ['Fechada'],
          },
        },
        overrides: [
          {
            id: 'short-meetings-exemption',
            name: 'Rituais curtos (<= 30 min)',
            match: {
              activityNames: ['Reunião'],
              maxDurationMinutes: 30,
            },
            rules: {
              'min-comment-length': { severity: 'off' },
              'forbidden-vague-terms': { severity: 'off' },
            },
          },
        ],
      },
    })

    await db.tasks.insert({
      id: 'conn-1::81249',
      sourceId: '81249',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: '2026-12-23T12:00:00.000Z',
      lastPushedAt: null,
      lastReconciledAt: null,
      title: 'Tarefa já encerrada',
      status: { id: '5', name: 'Fechada' },
      createdAt: '2026-12-20T09:00:00.000Z',
      updatedAt: '2026-12-23T12:00:00.000Z',
      timeEntryIds: [],
    })

    await db.metadata.insert({
      id: 'conn-1::metadata',
      sourceId: 'metadata',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: '2026-12-23T12:00:00.000Z',
      taskStatuses: [],
      taskPriorities: [],
      activities: [
        {
          id: '15',
          name: 'Reunião',
          icon: 'Clock',
          colors: { badge: '#000', background: '#fff', text: '#000' },
        },
      ],
      trackStatuses: [],
      participantRoles: [],
      estimationTypes: [],
    })

    const entryWithStaleTaskData = makeEntryDoc({
      id: 'entry-stale-task',
      timeSpent: 1,
      comments: 'Implementação completa da validação tributária no módulo',
      taskData: {
        id: 'conn-1::81249',
        sourceId: '81249',
        connectionInstanceId: 'conn-1',
        dataSourceId: 'redmine',
        _deleted: false,
        syncStatus: 'synced',
        lastPulledAt: null,
        lastPushedAt: null,
        lastReconciledAt: null,
        title: 'Tarefa antiga aberta',
        status: { id: '2', name: 'Em andamento' },
        createdAt: '2026-12-20T09:00:00.000Z',
        updatedAt: '2026-12-20T09:00:00.000Z',
        timeEntryIds: [],
      },
    })

    const taskEval = await evaluatePushEntryWithQualityGate(
      db,
      entryWithStaleTaskData,
    )
    expect(taskEval.isPushBlocked).toBe(true)
    expect(taskEval.activeErrorRuleIds).toContain('disallow-task-statuses')

    const dailyWithoutActivityName = makeEntryDoc({
      id: 'entry-daily-meta',
      task: { id: '99999' },
      activity: { id: '15' },
      timeSpent: 0.25,
      comments: 'Reunião',
    })

    const dailyEval = await evaluatePushEntryWithQualityGate(
      db,
      dailyWithoutActivityName,
    )
    expect(dailyEval.isPushBlocked).toBe(false)
    expect(dailyEval.activeErrorRuleIds).not.toContain('forbidden-vague-terms')
    expect(dailyEval.activeErrorRuleIds).not.toContain('min-comment-length')
  })

  it('executa evaluatePushEntryWithQualityGate sob RxDBDevModePlugin sem lançar erro de query', async () => {
    await db.close()
    removeDatabaseFromCache(workspaceId, true)

    const devWs = `ws-qg-dev-${Date.now()}`
    await ensurePlugins(true)
    const devDb = await getOrCreateDatabase(devWs, true, true)

    try {
      const hygiene = getBlueprintPresetById('personal-hygiene')
      await saveQualityGatePolicy(devDb, {
        scope: 'workspace',
        connectionInstanceId: null,
        blueprint: hygiene,
      })

      const dirty = makeEntryDoc({
        id: 'dev-entry-1',
        comments: 'Correção fiscal https://interno.local/segredo',
      })
      await devDb.timeEntries.insert(dirty)

      const evaluation = await evaluatePushEntryWithQualityGate(devDb, dirty)
      expect(evaluation.isPushBlocked).toBe(true)
    } finally {
      await devDb.close()
      removeDatabaseFromCache(devWs, true)
    }
  })
})
