import { describe, expect, it } from 'vitest'

import type { PunchDayRxDBDTO } from '@/local-db/schemas/punch-days-schema'

import {
  appendManualMarkToDoc,
  appendPendingRemoteMarkToDoc,
  reconcileRemotePunchDays,
  removeManualMarkFromDoc,
  resolvePendingRemoteMarkInDoc,
} from './punch-reconciler'

describe('punch-reconciler', () => {
  it('appends and removes manual marks while recomputing worked and break seconds', () => {
    const doc1 = appendManualMarkToDoc({
      existing: null,
      date: '2026-12-07',
      kind: 'clock_in',
      timestamp: '2026-12-07T08:00:00.000Z',
      todayKey: '2026-12-07',
      markId: 'm1',
    })
    expect(doc1.dayStatus).toBe('open')
    expect(doc1.workedSeconds).toBe(0)

    const doc2 = appendManualMarkToDoc({
      existing: doc1,
      date: '2026-12-07',
      kind: 'clock_out',
      timestamp: '2026-12-07T12:00:00.000Z',
      todayKey: '2026-12-07',
      markId: 'm2',
    })
    expect(doc2.dayStatus).toBe('normal')
    expect(doc2.workedSeconds).toBe(4 * 3600)

    const doc3 = removeManualMarkFromDoc({
      existing: doc2,
      markId: 'm2',
      todayKey: '2026-12-07',
    })
    expect(doc3).not.toBeNull()
    expect(doc3?.marks).toHaveLength(1)
    expect(doc3?.workedSeconds).toBe(0)
  })

  it('reconciles remote days append-only, preserving unmatched pending marks and deduplicating confirmed ones', () => {
    const existingDoc: PunchDayRxDBDTO = {
      id: 'provider:ahgora:conn-1::2026-12-07',
      sourceKey: 'provider:ahgora:conn-1',
      providerId: 'ahgora',
      connectionId: 'conn-1',
      date: '2026-12-07',
      marks: [
        {
          id: 'local-pending-1',
          clientMarkId: 'client-1',
          kind: 'clock_in',
          timestamp: '2026-12-07T08:00:30.000Z',
          source: 'provider',
          providerId: 'ahgora',
          syncStatus: 'pending',
        },
        {
          id: 'local-pending-2',
          clientMarkId: 'client-2',
          kind: 'break_start',
          timestamp: '2026-12-07T12:15:00.000Z',
          source: 'provider',
          providerId: 'ahgora',
          syncStatus: 'pending',
        },
      ],
      workedSeconds: 0,
      breakSeconds: 0,
      updatedAt: '2026-12-07T12:15:00.000Z',
    }

    const existingMap = new Map<string, PunchDayRxDBDTO>([
      ['2026-12-07', existingDoc],
    ])

    const reconciled = reconcileRemotePunchDays({
      existingByDate: existingMap,
      remoteDays: [
        {
          date: '2026-12-07',
          workedSeconds: 0,
          breakSeconds: 0,
          expectedWorkSeconds: 8 * 3600,
          marks: [
            {
              id: 'ahgora:srv-1',
              externalId: 'srv-1',
              kind: 'clock_in',
              timestamp: '2026-12-07T08:00:00.000Z',
              source: 'provider',
              providerId: 'ahgora',
              origin: 'web',
            },
          ],
        },
      ],
      sourceKey: 'provider:ahgora:conn-1',
      providerId: 'ahgora',
      connectionId: 'conn-1',
      syncedAt: '2026-12-07T12:20:00.000Z',
      todayKey: '2026-12-07',
    })

    expect(reconciled).toHaveLength(1)
    expect(reconciled[0]?.marks).toHaveLength(2)
    expect(reconciled[0]?.marks[0]?.syncStatus).toBe('synced')
    expect(reconciled[0]?.marks[0]?.externalId).toBe('srv-1')
    expect(reconciled[0]?.marks[1]?.syncStatus).toBe('pending')
    expect(reconciled[0]?.marks[1]?.clientMarkId).toBe('client-2')
  })

  it('queues pending offline remote marks and transitions them to synced or error', () => {
    const queued = appendPendingRemoteMarkToDoc({
      existing: null,
      sourceKey: 'provider:ahgora:conn-1',
      providerId: 'ahgora',
      connectionId: 'conn-1',
      date: '2026-12-07',
      timestamp: '2026-12-07T12:00:00.000Z',
      todayKey: '2026-12-07',
      clientMarkId: 'offline-1',
    })

    expect(queued.marks).toHaveLength(1)
    expect(queued.marks[0]?.syncStatus).toBe('pending')
    expect(queued.marks[0]?.clientMarkId).toBe('offline-1')

    const synced = resolvePendingRemoteMarkInDoc({
      existing: queued,
      markId: 'pending:offline-1',
      todayKey: '2026-12-07',
      synced: {
        id: 'ahgora:nsr-1',
        externalId: 'nsr-1',
        timestamp: '2026-12-07T12:00:00.000Z',
      },
    })

    expect(synced.marks[0]?.syncStatus).toBe('synced')
    expect(synced.marks[0]?.externalId).toBe('nsr-1')
  })
})
