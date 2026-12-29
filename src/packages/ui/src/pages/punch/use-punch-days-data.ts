import type { CorePunchKind } from '@rastrokit/application'
import { useCallback, useEffect, useState } from 'react'

import { useHostBridge } from '@/hooks'
import type { PunchBalanceRxDBDTO } from '@/local-db/schemas/punch-balances-schema'
import type { PunchDayRxDBDTO } from '@/local-db/schemas/punch-days-schema'
import { useSyncStore } from '@/stores/syncStore'

import {
  appendManualMarkToDoc,
  appendPendingRemoteMarkToDoc,
  buildPunchBalanceDocId,
  buildPunchDayDocId,
  reconcileRemotePunchDays,
  removeManualMarkFromDoc,
  resolvePendingRemoteMarkInDoc,
} from './punch-reconciler'
import { toLocalDateKey } from './punch-utils'

function isOfflineNetworkFailure(res: {
  readonly statusCode?: number
  readonly error?: string
}): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  if (res.statusCode === 503 || res.statusCode === 0) return true
  if (res.error === 'WEB_SESSION_FETCH_FAILED') return true
  return false
}

export interface UsePunchDaysDataParams {
  readonly workspaceId: string | undefined
  readonly sourceKey: string
  readonly startDate: string
  readonly endDate: string
}

export function usePunchDaysData({
  workspaceId,
  sourceKey,
  startDate,
  endDate,
}: UsePunchDaysDataParams) {
  const db = useSyncStore((state) => state.db)
  const hostBridge = useHostBridge()

  const [days, setDays] = useState<readonly PunchDayRxDBDTO[]>([])
  const [balance, setBalance] = useState<PunchBalanceRxDBDTO | null>(null)
  const [loggedSecondsByDate, setLoggedSecondsByDate] = useState<
    ReadonlyMap<string, number>
  >(new Map())
  const [entryCountByDate, setEntryCountByDate] = useState<
    ReadonlyMap<string, number>
  >(new Map())
  const [isLoading, setIsLoading] = useState<boolean>(true)

  const yearMonth = startDate.slice(0, 7)

  useEffect(() => {
    if (!db || !db.punchBalances) {
      setBalance(null)
      return
    }

    const docId = buildPunchBalanceDocId(sourceKey, yearMonth)
    const subscription = db.punchBalances.findOne(docId).$.subscribe((doc) => {
      setBalance(doc ? doc.toMutableJSON() : null)
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [db, sourceKey, yearMonth])

  useEffect(() => {
    if (!db || !db.punchDays) {
      setDays([])
      setIsLoading(false)
      return
    }

    setIsLoading(true)

    const subscription = db.punchDays
      .find({
        selector: {
          sourceKey,
          date: {
            $gte: startDate,
            $lte: endDate,
          },
        },
      })
      .$.subscribe((docs) => {
        const mapped = docs
          .map((doc) => doc.toMutableJSON())
          .sort((left, right) => left.date.localeCompare(right.date))
        setDays(mapped)
        setIsLoading(false)
      })

    return () => {
      subscription.unsubscribe()
    }
  }, [db, sourceKey, startDate, endDate])

  useEffect(() => {
    if (!db || !db.timeEntries) {
      setLoggedSecondsByDate(new Map())
      setEntryCountByDate(new Map())
      return
    }

    const startBound = `${startDate}T00:00:00.000Z`
    const endBound = `${endDate}T23:59:59.999Z`

    const subscription = db.timeEntries
      .find({
        selector: {
          _deleted: false,
          startDate: {
            $gte: startBound,
            $lte: endBound,
          },
        },
      })
      .$.subscribe((docs) => {
        const secondsMap = new Map<string, number>()
        const countMap = new Map<string, number>()

        for (const doc of docs) {
          const entry = doc.toJSON()
          if (entry._deleted) continue

          const parsedDate = new Date(entry.startDate)
          if (!Number.isFinite(parsedDate.getTime())) continue
          const dateKey = toLocalDateKey(parsedDate)

          const prevSeconds = secondsMap.get(dateKey) ?? 0
          const addSeconds =
            entry.timeSpent > 0 ? Math.round(entry.timeSpent * 3600) : 0
          secondsMap.set(dateKey, prevSeconds + addSeconds)

          const prevCount = countMap.get(dateKey) ?? 0
          countMap.set(dateKey, prevCount + 1)
        }

        setLoggedSecondsByDate(secondsMap)
        setEntryCountByDate(countMap)
      })

    return () => {
      subscription.unsubscribe()
    }
  }, [db, startDate, endDate])

  const recordManualMark = useCallback(
    async (input: {
      readonly date: string
      readonly kind: CorePunchKind
      readonly timestamp: string
    }): Promise<boolean> => {
      if (!db || !db.punchDays) return false

      const docId = buildPunchDayDocId('manual', input.date)
      const existingDoc = await db.punchDays.findOne(docId).exec()
      const existing = existingDoc ? existingDoc.toMutableJSON() : null

      const nextDoc = appendManualMarkToDoc({
        existing,
        date: input.date,
        kind: input.kind,
        timestamp: input.timestamp,
        todayKey: toLocalDateKey(new Date()),
        markId: crypto.randomUUID(),
      })

      await db.punchDays.upsert(nextDoc)
      return true
    },
    [db],
  )

  const deleteManualMark = useCallback(
    async (date: string, markId: string): Promise<boolean> => {
      if (!db || !db.punchDays) return false

      const docId = buildPunchDayDocId('manual', date)
      const existingDoc = await db.punchDays.findOne(docId).exec()
      if (!existingDoc) return false

      const nextDoc = removeManualMarkFromDoc({
        existing: existingDoc.toMutableJSON(),
        markId,
        todayKey: toLocalDateKey(new Date()),
      })

      if (nextDoc === null) return false

      await db.punchDays.upsert(nextDoc)
      return true
    },
    [db],
  )

  const flushPendingRemoteMarks = useCallback(
    async (input: {
      readonly providerId: string
      readonly connectionId: string
    }): Promise<{ readonly flushedCount: number }> => {
      if (
        !db ||
        !db.punchDays ||
        !workspaceId ||
        !hostBridge.core?.punchTriggerRemote
      ) {
        return { flushedCount: 0 }
      }

      const targetSourceKey = `provider:${input.providerId}:${input.connectionId}`
      const docs = await db.punchDays
        .find({ selector: { sourceKey: targetSourceKey } })
        .exec()

      const todayKey = toLocalDateKey(new Date())
      let flushedCount = 0
      const mutatedDocs: PunchDayRxDBDTO[] = []

      for (const rxDoc of docs) {
        let currentDoc = rxDoc.toMutableJSON()
        const pendingMarks = currentDoc.marks.filter(
          (mark) => mark.syncStatus === 'pending',
        )
        if (pendingMarks.length === 0) continue

        let docMutated = false

        for (const pendingMark of pendingMarks) {
          const res = await hostBridge.core.punchTriggerRemote({
            body: {
              workspaceId,
              providerId: input.providerId,
              connectionId: input.connectionId,
              timestamp: pendingMark.timestamp,
              offline: true,
            },
          })

          if (res.isSuccess && res.data) {
            const confirmed = res.data.marks[0]
            currentDoc = resolvePendingRemoteMarkInDoc({
              existing: currentDoc,
              markId: pendingMark.id,
              todayKey,
              synced: {
                id: confirmed?.id ?? pendingMark.id,
                externalId: confirmed?.externalId,
                timestamp: confirmed?.timestamp ?? pendingMark.timestamp,
              },
            })
            docMutated = true
            flushedCount += 1
            continue
          }

          if (isOfflineNetworkFailure(res)) {
            if (docMutated) {
              mutatedDocs.push(currentDoc)
            }

            if (mutatedDocs.length > 0) {
              await db.punchDays.bulkUpsert(mutatedDocs)
            }

            return { flushedCount }
          }

          currentDoc = resolvePendingRemoteMarkInDoc({
            existing: currentDoc,
            markId: pendingMark.id,
            todayKey,
            error: res.error ?? 'REMOTE_PUNCH_FAILED',
          })
          docMutated = true
        }

        if (docMutated) {
          mutatedDocs.push(currentDoc)
        }
      }

      if (mutatedDocs.length > 0) {
        await db.punchDays.bulkUpsert(mutatedDocs)
      }

      return { flushedCount }
    },
    [db, hostBridge.core, workspaceId],
  )

  const syncRemoteMonth = useCallback(
    async (input: {
      readonly providerId: string
      readonly connectionId: string
    }): Promise<
      | { readonly ok: true; readonly count: number }
      | { readonly ok: false; readonly error: string }
    > => {
      if (!db || !db.punchDays || !workspaceId) {
        return { ok: false, error: 'WORKSPACE_NOT_READY' }
      }

      if (!hostBridge.core?.punchSyncRange) {
        return { ok: false, error: 'PUNCH_SYNC_UNAVAILABLE' }
      }

      await flushPendingRemoteMarks(input)

      const res = await hostBridge.core.punchSyncRange({
        body: {
          workspaceId,
          providerId: input.providerId,
          connectionId: input.connectionId,
          startDate,
          endDate,
        },
      })

      if (!res.isSuccess || !res.data) {
        return {
          ok: false,
          error: res.error ?? 'PUNCH_SYNC_FAILED',
        }
      }

      const targetSourceKey = `provider:${input.providerId}:${input.connectionId}`
      const existingDocs = await db.punchDays
        .find({
          selector: {
            sourceKey: targetSourceKey,
            date: {
              $gte: startDate,
              $lte: endDate,
            },
          },
        })
        .exec()

      const existingByDate = new Map<string, PunchDayRxDBDTO>()
      for (const doc of existingDocs) {
        const json = doc.toMutableJSON()
        existingByDate.set(json.date, json)
      }

      const reconciled = reconcileRemotePunchDays({
        existingByDate,
        remoteDays: res.data,
        sourceKey: targetSourceKey,
        providerId: input.providerId,
        connectionId: input.connectionId,
        syncedAt: new Date().toISOString(),
        todayKey: toLocalDateKey(new Date()),
      })

      if (reconciled.length > 0) {
        await db.punchDays.bulkUpsert(reconciled)
      }

      if (db.punchBalances && hostBridge.core.punchGetBalance) {
        const balanceRes = await hostBridge.core.punchGetBalance({
          body: {
            workspaceId,
            providerId: input.providerId,
            connectionId: input.connectionId,
            yearMonth,
          },
        })

        if (balanceRes.isSuccess && balanceRes.data) {
          const remoteBalance = balanceRes.data
          const nowIso = new Date().toISOString()
          const balanceDoc: PunchBalanceRxDBDTO = {
            id: buildPunchBalanceDocId(targetSourceKey, yearMonth),
            sourceKey: targetSourceKey,
            yearMonth,
            providerId: input.providerId,
            connectionId: input.connectionId,
            periodStart: remoteBalance.periodStart,
            periodEnd: remoteBalance.periodEnd,
            currentBalanceSeconds: remoteBalance.currentBalanceSeconds,
            periodBalanceSeconds: remoteBalance.periodBalanceSeconds,
            expectedWorkSeconds: remoteBalance.expectedWorkSeconds,
            workedSeconds: remoteBalance.workedSeconds,
            summaryItems:
              remoteBalance.summaryItems !== undefined
                ? [...remoteBalance.summaryItems]
                : undefined,
            syncedAt: remoteBalance.syncedAt ?? nowIso,
            updatedAt: nowIso,
          }
          await db.punchBalances.upsert(balanceDoc)
        }
      }

      return { ok: true, count: reconciled.length }
    },
    [
      db,
      endDate,
      flushPendingRemoteMarks,
      hostBridge.core,
      startDate,
      workspaceId,
      yearMonth,
    ],
  )

  const triggerRemotePunch = useCallback(
    async (input: {
      readonly providerId: string
      readonly connectionId: string
      readonly supportsOfflinePunch?: boolean
    }): Promise<
      | {
          readonly ok: true
          readonly date: string
          readonly queuedOffline: boolean
          readonly timestamp: string
        }
      | { readonly ok: false; readonly error: string }
    > => {
      if (!db || !db.punchDays || !workspaceId) {
        return { ok: false, error: 'WORKSPACE_NOT_READY' }
      }

      if (!hostBridge.core?.punchTriggerRemote) {
        return { ok: false, error: 'REMOTE_PUNCH_UNAVAILABLE' }
      }

      const now = new Date()
      const nowIso = now.toISOString()
      const todayKey = toLocalDateKey(now)
      const targetSourceKey = `provider:${input.providerId}:${input.connectionId}`

      const queueOffline = async (): Promise<{
        readonly ok: true
        readonly date: string
        readonly queuedOffline: boolean
        readonly timestamp: string
      }> => {
        const docId = buildPunchDayDocId(targetSourceKey, todayKey)
        const existingDoc = await db.punchDays.findOne(docId).exec()
        const nextDoc = appendPendingRemoteMarkToDoc({
          existing: existingDoc ? existingDoc.toMutableJSON() : null,
          sourceKey: targetSourceKey,
          providerId: input.providerId,
          connectionId: input.connectionId,
          date: todayKey,
          timestamp: nowIso,
          todayKey,
          clientMarkId: crypto.randomUUID(),
        })
        await db.punchDays.upsert(nextDoc)
        return {
          ok: true,
          date: todayKey,
          queuedOffline: true,
          timestamp: nowIso,
        }
      }

      if (
        input.supportsOfflinePunch === true &&
        typeof navigator !== 'undefined' &&
        !navigator.onLine
      ) {
        return queueOffline()
      }

      const res = await hostBridge.core.punchTriggerRemote({
        body: {
          workspaceId,
          providerId: input.providerId,
          connectionId: input.connectionId,
          timestamp: nowIso,
          offline: false,
        },
      })

      if (res.isSuccess && res.data) {
        return {
          ok: true,
          date: res.data.date,
          queuedOffline: false,
          timestamp: nowIso,
        }
      }

      if (input.supportsOfflinePunch === true && isOfflineNetworkFailure(res)) {
        return queueOffline()
      }

      return {
        ok: false,
        error: res.error ?? 'REMOTE_PUNCH_FAILED',
      }
    },
    [db, hostBridge.core, workspaceId],
  )

  return {
    days,
    balance,
    loggedSecondsByDate,
    entryCountByDate,
    isLoading,
    recordManualMark,
    deleteManualMark,
    syncRemoteMonth,
    triggerRemotePunch,
    flushPendingRemoteMarks,
  }
}
