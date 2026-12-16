import type { IAddonPeerSignalingAPI } from '@rastrokit/application'

import type { IAddonEventsAPI } from './events'
import type { IHttpClient } from './http'
import type { IAddonNotificationsAPI } from './notifications'
import type { IAddonOAuthAPI } from './oauth'
import type { IAddonStorageAPI } from './storage'
import type { IAddonVaultAPI } from './vault'
import type { IAddonWebSessionAPI } from './web-session'

/** Host facilities scoped to the current addon. */
export interface IAddonHostAPI {
  readonly events: IAddonEventsAPI
  readonly notifications: IAddonNotificationsAPI
  readonly vault: IAddonVaultAPI
  readonly storage: IAddonStorageAPI
  readonly oauth: IAddonOAuthAPI
  readonly webSession: IAddonWebSessionAPI
  readonly http: IHttpClient
  readonly peerSignaling?: IAddonPeerSignalingAPI
}
