import type { AppError, Either } from '@rastrokit/shared/helpers'

import type { AddonObserverTimelineSnapshot } from '../addons/settings/IAddonSettingsAPI'

export interface CoreObserverTimelineRequest {
  readonly workspaceId: string
  readonly date: string
  readonly addonId?: string
}

export interface ICoreObserverAPI {
  getTimeline(
    request: CoreObserverTimelineRequest,
  ): Promise<Either<AppError, AddonObserverTimelineSnapshot>>
}
