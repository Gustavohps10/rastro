import type {
  CorePunchDay,
  CorePunchDayStatus,
  CorePunchKind,
} from '@rastrokit/application'

import type {
  PunchDayRxDBDTO,
  PunchMarkRxDBDTO,
} from '@/local-db/schemas/punch-days-schema'

const PENDING_MATCH_WINDOW_MS = 120_000

export function buildPunchDayDocId(sourceKey: string, date: string): string {
  return `${sourceKey}::${date}`
}

export function buildPunchBalanceDocId(
  sourceKey: string,
  yearMonth: string,
): string {
  return `${sourceKey}::${yearMonth}`
}

function parseEpochMs(timestamp: string): number | null {
  const ms = Date.parse(timestamp)
  if (!Number.isFinite(ms)) return null
  return ms
}

function sortMarks(marks: readonly PunchMarkRxDBDTO[]): PunchMarkRxDBDTO[] {
  return [...marks].sort((left, right) => {
    const leftMs = parseEpochMs(left.timestamp)
    const rightMs = parseEpochMs(right.timestamp)

    if (leftMs !== null && rightMs !== null && leftMs !== rightMs) {
      return leftMs - rightMs
    }

    return left.timestamp.localeCompare(right.timestamp)
  })
}

export function computePunchMetrics(
  marks: readonly PunchMarkRxDBDTO[],
  date: string,
  todayKey: string,
  explicitStatus?: CorePunchDayStatus,
): {
  readonly sortedMarks: PunchMarkRxDBDTO[]
  readonly workedSeconds: number
  readonly breakSeconds: number
  readonly dayStatus: CorePunchDayStatus
} {
  const sortedMarks = sortMarks(marks)
  const validEpochs: number[] = []

  for (const mark of sortedMarks) {
    const ms = parseEpochMs(mark.timestamp)
    if (ms !== null) validEpochs.push(ms)
  }

  let workedMs = 0
  let breakMs = 0

  for (let index = 0; index + 1 < validEpochs.length; index += 2) {
    const startMs = validEpochs[index]
    const endMs = validEpochs[index + 1]

    if (endMs > startMs) {
      workedMs += endMs - startMs
    }

    const nextStartMs = validEpochs[index + 2]
    if (nextStartMs !== undefined && nextStartMs > endMs) {
      breakMs += nextStartMs - endMs
    }
  }

  let dayStatus: CorePunchDayStatus = 'normal'

  if (explicitStatus !== undefined) {
    dayStatus = explicitStatus
  }

  if (explicitStatus === undefined && sortedMarks.length % 2 === 1) {
    dayStatus = date === todayKey ? 'open' : 'incomplete'
  }

  return {
    sortedMarks,
    workedSeconds: Math.floor(workedMs / 1000),
    breakSeconds: Math.floor(breakMs / 1000),
    dayStatus,
  }
}

function isPendingMarkMatchedByRemote(
  pending: PunchMarkRxDBDTO,
  remoteMarks: readonly PunchMarkRxDBDTO[],
): boolean {
  const pendingMs = parseEpochMs(pending.timestamp)

  for (const remote of remoteMarks) {
    if (
      pending.externalId !== undefined &&
      remote.externalId === pending.externalId
    ) {
      return true
    }

    if (pendingMs === null) continue
    const remoteMs = parseEpochMs(remote.timestamp)
    if (remoteMs === null) continue

    if (Math.abs(remoteMs - pendingMs) <= PENDING_MATCH_WINDOW_MS) {
      return true
    }
  }

  return false
}

export function reconcileRemotePunchDays(input: {
  readonly existingByDate: ReadonlyMap<string, PunchDayRxDBDTO>
  readonly remoteDays: readonly CorePunchDay[]
  readonly sourceKey: string
  readonly providerId: string
  readonly connectionId: string
  readonly syncedAt: string
  readonly todayKey: string
}): PunchDayRxDBDTO[] {
  const reconciled: PunchDayRxDBDTO[] = []

  for (const remoteDay of input.remoteDays) {
    const remoteMarks: PunchMarkRxDBDTO[] = remoteDay.marks.map((mark) => ({
      id: mark.id,
      kind: mark.kind,
      timestamp: mark.timestamp,
      source: 'provider',
      providerId: input.providerId,
      externalId: mark.externalId,
      origin: mark.origin,
      syncStatus: 'synced',
    }))

    const existing = input.existingByDate.get(remoteDay.date)
    const unmatchedPending: PunchMarkRxDBDTO[] = []

    if (existing !== undefined) {
      for (const localMark of existing.marks) {
        if (
          localMark.syncStatus !== 'pending' &&
          localMark.syncStatus !== 'error'
        ) {
          continue
        }

        if (!isPendingMarkMatchedByRemote(localMark, remoteMarks)) {
          unmatchedPending.push(localMark)
        }
      }
    }

    const mergedMarks = [...remoteMarks, ...unmatchedPending]
    const metrics = computePunchMetrics(
      mergedMarks,
      remoteDay.date,
      input.todayKey,
      unmatchedPending.length > 0 ? undefined : remoteDay.dayStatus,
    )

    reconciled.push({
      id: buildPunchDayDocId(input.sourceKey, remoteDay.date),
      sourceKey: input.sourceKey,
      providerId: input.providerId,
      connectionId: input.connectionId,
      date: remoteDay.date,
      marks: metrics.sortedMarks,
      predictedMarks:
        remoteDay.predictedMarks !== undefined
          ? [...remoteDay.predictedMarks]
          : undefined,
      workedSeconds: metrics.workedSeconds,
      breakSeconds: metrics.breakSeconds,
      expectedWorkSeconds: remoteDay.expectedWorkSeconds,
      reportedWorkedSeconds: remoteDay.reportedWorkedSeconds,
      dailyBalanceSeconds: remoteDay.dailyBalanceSeconds,
      dayStatus: metrics.dayStatus,
      dayLabel: remoteDay.dayLabel,
      syncedAt: input.syncedAt,
      updatedAt: input.syncedAt,
    })
  }

  return reconciled
}

export function appendManualMarkToDoc(input: {
  readonly existing: PunchDayRxDBDTO | null
  readonly date: string
  readonly kind: CorePunchKind
  readonly timestamp: string
  readonly todayKey: string
  readonly markId: string
}): PunchDayRxDBDTO {
  const newMark: PunchMarkRxDBDTO = {
    id: input.markId,
    kind: input.kind,
    timestamp: input.timestamp,
    source: 'manual',
    origin: 'manual',
    syncStatus: 'local',
  }

  const prevMarks = input.existing !== null ? input.existing.marks : []
  const metrics = computePunchMetrics(
    [...prevMarks, newMark],
    input.date,
    input.todayKey,
  )

  return {
    id: buildPunchDayDocId('manual', input.date),
    sourceKey: 'manual',
    date: input.date,
    marks: metrics.sortedMarks,
    workedSeconds: metrics.workedSeconds,
    breakSeconds: metrics.breakSeconds,
    expectedWorkSeconds: input.existing?.expectedWorkSeconds,
    reportedWorkedSeconds: undefined,
    dayStatus: metrics.dayStatus,
    updatedAt: new Date().toISOString(),
  }
}

export function removeManualMarkFromDoc(input: {
  readonly existing: PunchDayRxDBDTO
  readonly markId: string
  readonly todayKey: string
}): PunchDayRxDBDTO | null {
  const target = input.existing.marks.find((mark) => mark.id === input.markId)
  if (target === undefined || target.source !== 'manual') return null

  const remaining = input.existing.marks.filter(
    (mark) => mark.id !== input.markId,
  )
  const metrics = computePunchMetrics(
    remaining,
    input.existing.date,
    input.todayKey,
  )

  return {
    ...input.existing,
    marks: metrics.sortedMarks,
    workedSeconds: metrics.workedSeconds,
    breakSeconds: metrics.breakSeconds,
    dayStatus: metrics.dayStatus,
    updatedAt: new Date().toISOString(),
  }
}

export function appendPendingRemoteMarkToDoc(input: {
  readonly existing: PunchDayRxDBDTO | null
  readonly sourceKey: string
  readonly providerId: string
  readonly connectionId: string
  readonly date: string
  readonly timestamp: string
  readonly todayKey: string
  readonly clientMarkId: string
}): PunchDayRxDBDTO {
  const pendingMark: PunchMarkRxDBDTO = {
    id: `pending:${input.clientMarkId}`,
    clientMarkId: input.clientMarkId,
    kind: 'unclassified',
    timestamp: input.timestamp,
    source: 'provider',
    providerId: input.providerId,
    origin: 'web',
    syncStatus: 'pending',
  }

  const prevMarks = input.existing !== null ? input.existing.marks : []
  const metrics = computePunchMetrics(
    [...prevMarks, pendingMark],
    input.date,
    input.todayKey,
  )

  return {
    id: buildPunchDayDocId(input.sourceKey, input.date),
    sourceKey: input.sourceKey,
    providerId: input.providerId,
    connectionId: input.connectionId,
    date: input.date,
    marks: metrics.sortedMarks,
    predictedMarks: input.existing?.predictedMarks,
    workedSeconds: metrics.workedSeconds,
    breakSeconds: metrics.breakSeconds,
    expectedWorkSeconds: input.existing?.expectedWorkSeconds,
    reportedWorkedSeconds: input.existing?.reportedWorkedSeconds,
    dailyBalanceSeconds: input.existing?.dailyBalanceSeconds,
    dayStatus: metrics.dayStatus,
    dayLabel: input.existing?.dayLabel,
    syncedAt: input.existing?.syncedAt,
    updatedAt: new Date().toISOString(),
  }
}

export function resolvePendingRemoteMarkInDoc(input: {
  readonly existing: PunchDayRxDBDTO
  readonly markId: string
  readonly todayKey: string
  readonly synced?: {
    readonly id: string
    readonly externalId?: string
    readonly timestamp: string
  }
  readonly error?: string
}): PunchDayRxDBDTO {
  const nextMarks: PunchMarkRxDBDTO[] = input.existing.marks.map((mark) => {
    if (mark.id !== input.markId) return mark

    if (input.synced !== undefined) {
      return {
        ...mark,
        id: input.synced.id,
        externalId: input.synced.externalId,
        timestamp: input.synced.timestamp,
        syncStatus: 'synced',
        syncError: undefined,
      }
    }

    return {
      ...mark,
      syncStatus: 'error',
      syncError: input.error,
    }
  })

  const metrics = computePunchMetrics(
    nextMarks,
    input.existing.date,
    input.todayKey,
  )

  return {
    ...input.existing,
    marks: metrics.sortedMarks,
    workedSeconds: metrics.workedSeconds,
    breakSeconds: metrics.breakSeconds,
    dayStatus: metrics.dayStatus,
    updatedAt: new Date().toISOString(),
  }
}
