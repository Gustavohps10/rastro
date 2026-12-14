import type { AppError, Either } from '@rastrokit/shared/helpers'

import type {
  AddonObserverTimelineItem,
  AddonObserverTimelineSnapshot,
} from '../addons/settings/IAddonSettingsAPI'

export interface CoreObserverTimelineRequest {
  readonly workspaceId: string
  readonly date: string
  readonly addonId?: string
  readonly localOnly?: boolean
}

export interface CoreObserverAppendTimelineRequest {
  readonly workspaceId: string
  readonly date: string
  readonly items: readonly AddonObserverTimelineItem[]
}

export interface ICoreObserverAPI {
  getTimeline(
    request: CoreObserverTimelineRequest,
  ): Promise<Either<AppError, AddonObserverTimelineSnapshot>>
  appendTimeline(
    request: CoreObserverAppendTimelineRequest,
  ): Promise<Either<AppError, void>>
}
