import type { ICoreAddonCapabilities } from './ICoreAddonCapabilities'
import type { ICoreAddonsAPI } from './ICoreAddonsAPI'
import type { ICoreObserverAPI } from './ICoreObserverAPI'
import type { ICoreTimeEntriesAPI } from './ICoreTimeEntriesAPI'
import type { ICoreTimerAPI } from './ICoreTimerAPI'

/** Core product operations exposed to addon consumers. */
export interface ICoreAPI extends ICoreAddonCapabilities {
  readonly timer: ICoreTimerAPI
  readonly timeEntries: ICoreTimeEntriesAPI
  readonly observer: ICoreObserverAPI
  readonly addons: ICoreAddonsAPI
}
