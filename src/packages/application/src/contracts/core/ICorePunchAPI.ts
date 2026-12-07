import type { AppError, Either } from '@rastrokit/shared/helpers'

import type { AddonSettingsSchema } from '../addons/settings/AddonSettingsSchema'

export type CorePunchActionKind =
  'clock_in' | 'break_start' | 'break_end' | 'clock_out'

export type CorePunchKind = CorePunchActionKind | 'unclassified'

export type CorePunchMarkOrigin =
  'web' | 'mobile' | 'repp' | 'manual' | 'adjustment'

export type CorePunchDayStatus =
  'normal' | 'open' | 'incomplete' | 'off_day' | 'holiday' | 'leave'

export type RemotePunchMode = 'unsupported' | 'one_click' | 'action_specific'

export type PunchMarkSyncStatus = 'local' | 'pending' | 'synced' | 'error'

export interface PunchProviderCapabilities {
  readonly remotePunchMode: RemotePunchMode
  readonly supportedActions?: readonly CorePunchActionKind[]
  readonly remotePunchPromptSchema?: AddonSettingsSchema
  readonly supportsSavedRemotePunchCredentials?: boolean
  readonly supportsOfflinePunch?: boolean
  readonly portalUrl?: string
}

export interface PunchProviderMark {
  readonly externalId: string
  readonly timestamp: string
  readonly kind: CorePunchKind
  readonly origin?: CorePunchMarkOrigin
}

export interface PunchProviderDay {
  readonly date: string
  readonly marks: readonly PunchProviderMark[]
  readonly predictedMarks?: readonly string[]
  readonly expectedWorkSeconds?: number
  readonly reportedWorkedSeconds?: number
  readonly dailyBalanceSeconds?: number
  readonly dayStatus?: CorePunchDayStatus
  readonly dayLabel?: string
}

export interface PunchSummaryItem {
  readonly label: string
  readonly value: string
}

export interface PunchProviderBalance {
  readonly yearMonth: string
  readonly periodStart?: string
  readonly periodEnd?: string
  readonly currentBalanceSeconds?: number
  readonly periodBalanceSeconds?: number
  readonly expectedWorkSeconds?: number
  readonly workedSeconds?: number
  readonly summaryItems?: readonly PunchSummaryItem[]
}

export interface CorePunchBalance extends PunchProviderBalance {
  readonly providerId?: string
  readonly syncedAt?: string
}

export interface CorePunchGeolocation {
  readonly latitude: number
  readonly longitude: number
  readonly accuracy: number
  readonly timestamp: number
  readonly provider?: string
}

export interface RemotePunchRequest {
  readonly workspaceId: string
  readonly connectionId: string
  readonly action?: CorePunchActionKind
  readonly ephemeralInputs?: Readonly<Record<string, string>>
  readonly timestamp: string
  readonly offline?: boolean
  readonly geolocation?: CorePunchGeolocation
}

export interface IPunchProvider {
  readonly id: string
  readonly name: string
  readonly capabilities: PunchProviderCapabilities

  listDays(input: {
    readonly connectionId: string
    readonly startDate: string
    readonly endDate: string
  }): Promise<Either<AppError, readonly PunchProviderDay[]>>

  getBalance?(input: {
    readonly connectionId: string
    readonly yearMonth: string
  }): Promise<Either<AppError, PunchProviderBalance | null>>

  recordRemotePunch?(
    request: RemotePunchRequest,
  ): Promise<Either<AppError, PunchProviderMark>>
}

export interface IAddonPunchAPI {
  register(provider: IPunchProvider): Either<AppError, void>
  unregister(providerId: string): void
}

export interface CorePunchMark {
  readonly id: string
  readonly kind: CorePunchKind
  readonly timestamp: string
  readonly source: 'manual' | 'provider'
  readonly providerId?: string
  readonly externalId?: string
  readonly origin?: CorePunchMarkOrigin
  readonly clientMarkId?: string
  readonly syncStatus?: PunchMarkSyncStatus
  readonly syncError?: string
}

export interface CorePunchDay {
  readonly date: string
  readonly marks: readonly CorePunchMark[]
  readonly predictedMarks?: readonly string[]
  readonly workedSeconds: number
  readonly breakSeconds: number
  readonly expectedWorkSeconds?: number
  readonly reportedWorkedSeconds?: number
  readonly dailyBalanceSeconds?: number
  readonly dayStatus?: CorePunchDayStatus
  readonly dayLabel?: string
  readonly syncedAt?: string
  readonly providerId?: string
}

export interface CorePunchProviderSummary {
  readonly providerId: string
  readonly addonId: string
  readonly name: string
  readonly capabilities: PunchProviderCapabilities
}

export interface CorePunchGetDayRequest {
  readonly workspaceId: string
  readonly date: string
  readonly sourceKey?: string
}

export interface CorePunchListDaysRequest {
  readonly workspaceId: string
  readonly startDate: string
  readonly endDate: string
  readonly sourceKey?: string
}

export interface CorePunchRecordMarkRequest {
  readonly workspaceId: string
  readonly date: string
  readonly kind: CorePunchKind
  readonly timestamp: string
}

export interface CorePunchDeleteMarkRequest {
  readonly workspaceId: string
  readonly date: string
  readonly markId: string
}

export interface CorePunchSyncRangeRequest {
  readonly workspaceId: string
  readonly providerId: string
  readonly connectionId: string
  readonly startDate: string
  readonly endDate: string
}

export interface CorePunchGetBalanceRequest {
  readonly workspaceId: string
  readonly providerId: string
  readonly connectionId: string
  readonly yearMonth: string
}

export interface CorePunchTriggerRemoteRequest {
  readonly workspaceId: string
  readonly providerId: string
  readonly connectionId: string
  readonly action?: CorePunchActionKind
  readonly ephemeralInputs?: Readonly<Record<string, string>>
  readonly timestamp?: string
  readonly offline?: boolean
}

export interface ICorePunchAPI {
  getDay(
    request: CorePunchGetDayRequest,
  ): Promise<Either<AppError, CorePunchDay>>
  listDays(
    request: CorePunchListDaysRequest,
  ): Promise<Either<AppError, readonly CorePunchDay[]>>
  recordMark(
    request: CorePunchRecordMarkRequest,
  ): Promise<Either<AppError, CorePunchDay>>
  deleteMark(
    request: CorePunchDeleteMarkRequest,
  ): Promise<Either<AppError, CorePunchDay>>
  listProviders(): Promise<
    Either<AppError, readonly CorePunchProviderSummary[]>
  >
  syncRange(
    request: CorePunchSyncRangeRequest,
  ): Promise<Either<AppError, readonly CorePunchDay[]>>
  getBalance(
    request: CorePunchGetBalanceRequest,
  ): Promise<Either<AppError, CorePunchBalance | null>>
  triggerRemotePunch(
    request: CorePunchTriggerRemoteRequest,
  ): Promise<Either<AppError, CorePunchDay>>
}
