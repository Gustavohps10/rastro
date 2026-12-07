import type {
  CorePunchBalance,
  CorePunchDay,
  CorePunchDayStatus,
  CorePunchDeleteMarkRequest,
  CorePunchGetBalanceRequest,
  CorePunchGetDayRequest,
  CorePunchListDaysRequest,
  CorePunchMark,
  CorePunchProviderSummary,
  CorePunchRecordMarkRequest,
  CorePunchSyncRangeRequest,
  CorePunchTriggerRemoteRequest,
  ICorePunchAPI,
} from '@rastrokit/application'
import { AppError, Either, isNonEmptyString } from '@rastrokit/shared/helpers'

import type { IGeolocationProvider } from './OsGeolocationProvider'
import type { IPunchProviderRegistry } from './PunchProviderRegistry'

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const YEAR_MONTH_PATTERN = /^\d{4}-\d{2}$/

function isValidDateKey(value: string): boolean {
  return DATE_KEY_PATTERN.test(value)
}

function isValidYearMonth(value: string): boolean {
  return YEAR_MONTH_PATTERN.test(value)
}

function getLocalTodayDateKey(now: Date): string {
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseEpochMs(timestamp: string): number | null {
  const ms = Date.parse(timestamp)
  if (!Number.isFinite(ms)) return null
  return ms
}

function sortMarksChronologically(
  marks: readonly CorePunchMark[],
): CorePunchMark[] {
  return [...marks].sort((left, right) => {
    const leftMs = parseEpochMs(left.timestamp)
    const rightMs = parseEpochMs(right.timestamp)

    if (leftMs !== null && rightMs !== null && leftMs !== rightMs) {
      return leftMs - rightMs
    }

    return left.timestamp.localeCompare(right.timestamp)
  })
}

export function computePunchDay(
  input: {
    readonly date: string
    readonly marks: readonly CorePunchMark[]
    readonly predictedMarks?: readonly string[]
    readonly expectedWorkSeconds?: number
    readonly reportedWorkedSeconds?: number
    readonly dailyBalanceSeconds?: number
    readonly dayStatus?: CorePunchDayStatus
    readonly dayLabel?: string
    readonly syncedAt?: string
    readonly providerId?: string
  },
  todayDateKey: string,
): CorePunchDay {
  const sortedMarks = sortMarksChronologically(input.marks)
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

  let dayStatus: CorePunchDayStatus | undefined = input.dayStatus

  if (dayStatus === undefined) {
    if (sortedMarks.length === 0) {
      dayStatus = 'normal'
    }

    if (sortedMarks.length > 0 && sortedMarks.length % 2 === 1) {
      dayStatus = input.date === todayDateKey ? 'open' : 'incomplete'
    }

    if (sortedMarks.length > 0 && sortedMarks.length % 2 === 0) {
      dayStatus = 'normal'
    }
  }

  return {
    date: input.date,
    marks: sortedMarks,
    predictedMarks: input.predictedMarks,
    workedSeconds: Math.floor(workedMs / 1000),
    breakSeconds: Math.floor(breakMs / 1000),
    expectedWorkSeconds: input.expectedWorkSeconds,
    reportedWorkedSeconds: input.reportedWorkedSeconds,
    dailyBalanceSeconds: input.dailyBalanceSeconds,
    dayStatus,
    dayLabel: input.dayLabel,
    syncedAt: input.syncedAt,
    providerId: input.providerId,
  }
}

export class CorePunchService implements ICorePunchAPI {
  constructor(
    private readonly providerRegistry: IPunchProviderRegistry,
    private readonly geolocationProvider: IGeolocationProvider,
  ) {}

  public async getDay(
    request: CorePunchGetDayRequest,
  ): Promise<Either<AppError, CorePunchDay>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isValidDateKey(request.date)) {
      return Either.failure(AppError.ValidationError('PUNCH_DATE_INVALID'))
    }

    return Either.success(
      computePunchDay(
        { date: request.date, marks: [] },
        getLocalTodayDateKey(new Date()),
      ),
    )
  }

  public async listDays(
    request: CorePunchListDaysRequest,
  ): Promise<Either<AppError, readonly CorePunchDay[]>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (
      !isValidDateKey(request.startDate) ||
      !isValidDateKey(request.endDate) ||
      request.startDate > request.endDate
    ) {
      return Either.failure(
        AppError.ValidationError('PUNCH_DATE_RANGE_INVALID'),
      )
    }

    return Either.success([])
  }

  public async recordMark(
    request: CorePunchRecordMarkRequest,
  ): Promise<Either<AppError, CorePunchDay>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isValidDateKey(request.date)) {
      return Either.failure(AppError.ValidationError('PUNCH_DATE_INVALID'))
    }

    return Either.failure(AppError.Http(501, 'PUNCH_LOCAL_STORE_IN_RXDB'))
  }

  public async deleteMark(
    request: CorePunchDeleteMarkRequest,
  ): Promise<Either<AppError, CorePunchDay>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isValidDateKey(request.date)) {
      return Either.failure(AppError.ValidationError('PUNCH_DATE_INVALID'))
    }

    return Either.failure(AppError.Http(501, 'PUNCH_LOCAL_STORE_IN_RXDB'))
  }

  public async listProviders(): Promise<
    Either<AppError, readonly CorePunchProviderSummary[]>
  > {
    const summaries: CorePunchProviderSummary[] = this.providerRegistry
      .list()
      .map((entry) => ({
        providerId: entry.provider.id,
        addonId: entry.addonId,
        name: entry.provider.name,
        capabilities: entry.provider.capabilities,
      }))

    return Either.success(summaries)
  }

  public async syncRange(
    request: CorePunchSyncRangeRequest,
  ): Promise<Either<AppError, readonly CorePunchDay[]>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isNonEmptyString(request.providerId)) {
      return Either.failure(AppError.ValidationError('PUNCH_PROVIDER_REQUIRED'))
    }

    if (!isNonEmptyString(request.connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    if (
      !isValidDateKey(request.startDate) ||
      !isValidDateKey(request.endDate) ||
      request.startDate > request.endDate
    ) {
      return Either.failure(
        AppError.ValidationError('PUNCH_DATE_RANGE_INVALID'),
      )
    }

    const registered = this.providerRegistry.get(request.providerId)
    if (registered === undefined) {
      return Either.failure(AppError.NotFound('PUNCH_PROVIDER_NOT_FOUND'))
    }

    const remoteResult = await registered.provider.listDays({
      connectionId: request.connectionId,
      startDate: request.startDate,
      endDate: request.endDate,
    })

    if (remoteResult.isFailure()) return Either.failure(remoteResult.failure)

    const syncedAt = new Date().toISOString()
    const todayKey = getLocalTodayDateKey(new Date())
    const normalized: CorePunchDay[] = []

    for (const remoteDay of remoteResult.success) {
      if (!isValidDateKey(remoteDay.date)) continue

      const providerMarks: CorePunchMark[] = remoteDay.marks.map((mark) => ({
        id: `${request.providerId}:${mark.externalId}`,
        kind: mark.kind,
        timestamp: mark.timestamp,
        source: 'provider',
        providerId: request.providerId,
        externalId: mark.externalId,
        origin: mark.origin,
        syncStatus: 'synced',
      }))

      normalized.push(
        computePunchDay(
          {
            date: remoteDay.date,
            marks: providerMarks,
            predictedMarks: remoteDay.predictedMarks,
            expectedWorkSeconds: remoteDay.expectedWorkSeconds,
            reportedWorkedSeconds: remoteDay.reportedWorkedSeconds,
            dailyBalanceSeconds: remoteDay.dailyBalanceSeconds,
            dayStatus: remoteDay.dayStatus,
            dayLabel: remoteDay.dayLabel,
            syncedAt,
            providerId: request.providerId,
          },
          todayKey,
        ),
      )
    }

    return Either.success(normalized)
  }

  public async getBalance(
    request: CorePunchGetBalanceRequest,
  ): Promise<Either<AppError, CorePunchBalance | null>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isNonEmptyString(request.providerId)) {
      return Either.failure(AppError.ValidationError('PUNCH_PROVIDER_REQUIRED'))
    }

    if (!isNonEmptyString(request.connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    if (!isValidYearMonth(request.yearMonth)) {
      return Either.failure(
        AppError.ValidationError('PUNCH_YEAR_MONTH_INVALID'),
      )
    }

    const registered = this.providerRegistry.get(request.providerId)
    if (registered === undefined) {
      return Either.failure(AppError.NotFound('PUNCH_PROVIDER_NOT_FOUND'))
    }

    if (registered.provider.getBalance === undefined) {
      return Either.success(null)
    }

    const remoteResult = await registered.provider.getBalance({
      connectionId: request.connectionId,
      yearMonth: request.yearMonth,
    })

    if (remoteResult.isFailure()) return Either.failure(remoteResult.failure)
    if (remoteResult.success === null) return Either.success(null)

    return Either.success({
      ...remoteResult.success,
      providerId: request.providerId,
      syncedAt: new Date().toISOString(),
    })
  }

  public async triggerRemotePunch(
    request: CorePunchTriggerRemoteRequest,
  ): Promise<Either<AppError, CorePunchDay>> {
    if (!isNonEmptyString(request.workspaceId)) {
      return Either.failure(AppError.ValidationError('WORKSPACE_REQUIRED'))
    }

    if (!isNonEmptyString(request.providerId)) {
      return Either.failure(AppError.ValidationError('PUNCH_PROVIDER_REQUIRED'))
    }

    if (!isNonEmptyString(request.connectionId)) {
      return Either.failure(AppError.ValidationError('CONNECTION_ID_REQUIRED'))
    }

    const registered = this.providerRegistry.get(request.providerId)
    if (registered === undefined) {
      return Either.failure(AppError.NotFound('PUNCH_PROVIDER_NOT_FOUND'))
    }

    const { capabilities } = registered.provider

    if (
      capabilities.remotePunchMode === 'unsupported' ||
      registered.provider.recordRemotePunch === undefined
    ) {
      return Either.failure(AppError.Http(403, 'REMOTE_PUNCH_NOT_SUPPORTED'))
    }

    if (
      capabilities.remotePunchMode === 'action_specific' &&
      request.action === undefined
    ) {
      return Either.failure(
        AppError.ValidationError('REMOTE_PUNCH_ACTION_REQUIRED'),
      )
    }

    const now = new Date()
    let timestamp = now.toISOString()

    if (isNonEmptyString(request.timestamp)) {
      if (parseEpochMs(request.timestamp) === null) {
        return Either.failure(
          AppError.ValidationError('PUNCH_TIMESTAMP_INVALID'),
        )
      }

      timestamp = request.timestamp
    }

    const geolocation = await this.geolocationProvider.getCurrentLocation()

    const remoteMarkResult = await registered.provider.recordRemotePunch({
      workspaceId: request.workspaceId,
      connectionId: request.connectionId,
      action: request.action,
      ephemeralInputs: request.ephemeralInputs,
      timestamp,
      offline: request.offline,
      geolocation,
    })

    if (remoteMarkResult.isFailure()) {
      return Either.failure(remoteMarkResult.failure)
    }

    const mark = remoteMarkResult.success
    const markDateKey = getLocalTodayDateKey(new Date(mark.timestamp))

    const storedMark: CorePunchMark = {
      id: `${request.providerId}:${mark.externalId}`,
      kind: mark.kind,
      timestamp: mark.timestamp,
      source: 'provider',
      providerId: request.providerId,
      externalId: mark.externalId,
      origin: mark.origin,
      syncStatus: 'synced',
    }

    return Either.success(
      computePunchDay(
        {
          date: markDateKey,
          marks: [storedMark],
          syncedAt: new Date().toISOString(),
          providerId: request.providerId,
        },
        getLocalTodayDateKey(now),
      ),
    )
  }
}
