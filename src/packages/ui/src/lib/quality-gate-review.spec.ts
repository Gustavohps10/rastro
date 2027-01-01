import {
  type BillingBlueprint,
  getBlueprintPresetById,
} from '@rastrokit/application'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { reviewEntriesQuality } from '@/lib/quality-gate-review'
import {
  evaluatePushEntryWithQualityGate,
  saveQualityGateOverrideReceipt,
  saveQualityGatePolicy,
} from '@/lib/quality-gate-storage'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import {
  ensurePlugins,
  getOrCreateDatabase,
  removeDatabaseFromCache,
} from '@/stores/sync-store/storage'
import type { AppDatabase } from '@/stores/sync-store/types'

const DECEMBER = {
  startDate: new Date(2026, 11, 1).toISOString(),
  endDate: new Date(2027, 0, 1, 0, 0, 0, -1).toISOString(),
}

function at(day: number, hour: number): string {
  return new Date(2026, 11, day, hour).toISOString()
}

function makeEntry(
  id: string,
  overrides: Partial<SyncTimeEntryRxDBDTO> = {},
): SyncTimeEntryRxDBDTO {
  return {
    id,
    connectionInstanceId: 'conn-1',
    dataSourceId: 'redmine',
    _deleted: false,
    syncStatus: 'pending_push',
    remoteId: null,
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: '70' },
    activity: { id: '9' },
    user: { id: '1', name: 'Dev' },
    startDate: at(16, 9),
    endDate: at(16, 13),
    timeSpent: 4,
    comments: 'Ajuste do relatório de horas do cliente',
    timeStatus: 'finished',
    createdAt: at(16, 9),
    updatedAt: at(16, 9),
    ...overrides,
  }
}

function makeBlueprint(
  rules: Partial<BillingBlueprint['rules']>,
): BillingBlueprint {
  const base = getBlueprintPresetById('disabled')
  return { ...base, enabled: true, rules: { ...base.rules, ...rules } }
}

describe('reviewEntriesQuality', () => {
  let db: AppDatabase
  let workspaceId: string

  beforeEach(async () => {
    workspaceId = `ws-review-${crypto.randomUUID()}`
    await ensurePlugins(false)
    db = await getOrCreateDatabase(workspaceId, false, true)
  })

  afterEach(async () => {
    await db.close()
    removeDatabaseFromCache(workspaceId, true)
  })

  async function saveRules(
    rules: Partial<BillingBlueprint['rules']>,
    connectionInstanceId: string | null = null,
  ): Promise<void> {
    let scope: 'workspace' | 'connection' = 'workspace'
    if (connectionInstanceId !== null) scope = 'connection'
    const saved = await saveQualityGatePolicy(db, {
      scope,
      connectionInstanceId,
      blueprint: makeBlueprint(rules),
    })
    expect(saved.isSuccess()).toBe(true)
  }

  it('diz que nada foi avaliado quando o espaço não tem regras', async () => {
    await db.timeEntries.insert(makeEntry('a'))

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      { entryId: 'a', isReviewed: false, isSendBlocked: false, notices: [] },
    ])
  })

  it('usa o limite do espaço e as regras próprias da conexão', async () => {
    await saveRules({
      'max-entry-duration': {
        severity: 'error',
        maxMinutes: 180,
        exemptActivities: [],
      },
    })
    await saveRules(
      {
        'max-entry-duration': {
          severity: 'error',
          maxMinutes: 300,
          exemptActivities: [],
        },
      },
      'conn-2',
    )
    await db.timeEntries.bulkInsert([
      makeEntry('a'),
      makeEntry('b', { connectionInstanceId: 'conn-2' }),
    ])

    const reviews = await reviewEntriesQuality(db, DECEMBER)

    expect(reviews.find(({ entryId }) => entryId === 'a')).toMatchObject({
      isReviewed: true,
      isSendBlocked: true,
      notices: [{ ruleId: 'max-entry-duration', severity: 'error' }],
    })
    expect(reviews.find(({ entryId }) => entryId === 'b')).toMatchObject({
      isReviewed: true,
      isSendBlocked: false,
      notices: [],
    })
  })

  it('dá o mesmo resultado que o bloqueio de envio', async () => {
    await saveRules({
      'require-comment': { severity: 'error', exemptActivities: [] },
    })
    const entry = makeEntry('a', { comments: '' })
    await db.timeEntries.insert(entry)

    const push = await evaluatePushEntryWithQualityGate(db, entry)

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      {
        isSendBlocked: push.isPushBlocked,
        contentFingerprint: push.contentFingerprint,
        notices: push.activeErrorRuleIds.map((ruleId) => ({ ruleId })),
      },
    ])
    expect(push.isPushBlocked).toBe(true)
  })

  it('não diz que o envio está bloqueado para a entrada já enviada', async () => {
    await saveRules({
      'require-comment': { severity: 'error', exemptActivities: [] },
    })
    await db.timeEntries.insert(
      makeEntry('a', {
        comments: '',
        syncStatus: 'synced',
        remoteId: '15',
        lastPushedAt: at(16, 13),
      }),
    )

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      {
        isSent: true,
        isSendBlocked: false,
        notices: [{ ruleId: 'require-comment' }],
      },
    ])
  })

  it('avisa na entrada só do Rastro, sem dizer que o envio está bloqueado', async () => {
    await saveRules({
      'max-entry-duration': {
        severity: 'error',
        maxMinutes: 180,
        exemptActivities: [],
      },
    })
    await db.timeEntries.insert(
      makeEntry('local', {
        connectionInstanceId: '',
        syncStatus: 'local_only',
      }),
    )

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      {
        entryId: 'local',
        isSendBlocked: false,
        notices: [{ ruleId: 'max-entry-duration' }],
      },
    ])
  })

  it('omite o aviso que a pessoa liberou com justificativa', async () => {
    await saveRules({
      'require-comment': { severity: 'error', exemptActivities: [] },
    })
    await db.timeEntries.insert(makeEntry('a', { comments: '' }))
    const [review] = await reviewEntriesQuality(db, DECEMBER)
    await saveQualityGateOverrideReceipt(db, {
      entryId: 'a',
      ruleIds: ['require-comment'],
      reason: 'Combinado com o cliente',
      contentFingerprint: review.contentFingerprint,
      approvedAt: at(17, 9),
    })

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      { isReviewed: true, isSendBlocked: false, notices: [] },
    ])
  })

  it('reconhece a atividade pelo nome que veio da conexão', async () => {
    await saveRules({
      'require-comment': { severity: 'error', exemptActivities: ['Reunião'] },
    })
    await db.metadata.insert({
      id: 'conn-1::metadata',
      sourceId: 'metadata',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      _deleted: false,
      syncStatus: 'synced',
      lastPulledAt: null,
      taskStatuses: [],
      taskPriorities: [],
      activities: [
        {
          id: '9',
          name: 'Reunião',
          icon: '',
          colors: { badge: '', background: '', text: '' },
        },
      ],
      trackStatuses: [],
      participantRoles: [],
      estimationTypes: [],
    })
    await db.timeEntries.insert(makeEntry('a', { comments: '' }))

    expect(await reviewEntriesQuality(db, DECEMBER)).toMatchObject([
      { notices: [] },
    ])
  })

  it('soma o dia inteiro, mas devolve só o período pedido', async () => {
    await saveRules({
      'max-daily-hours': { severity: 'warn', maxHours: 7, scope: 'workspace' },
    })
    await db.timeEntries.bulkInsert([
      makeEntry('manha'),
      makeEntry('tarde', { startDate: at(16, 14), endDate: at(16, 18) }),
    ])

    const reviews = await reviewEntriesQuality(db, {
      startDate: at(16, 14),
      endDate: at(16, 20),
    })

    expect(reviews.map(({ entryId }) => entryId)).toEqual(['tarde'])
    expect(reviews.at(0)?.notices).toMatchObject([
      { ruleId: 'max-daily-hours' },
    ])
  })
})
