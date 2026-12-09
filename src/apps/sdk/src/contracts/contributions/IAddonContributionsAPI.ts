import type { IAddonAnalyticsAPI } from './analytics'
import type { IAddonCodeReviewAPI } from './code-review'
import type { IAddonCommandsAPI } from './commands'
import type { IAddonConnectionsContributionAPI } from './connections'
import type { IAddonDataSourcesAPI } from './data-sources'
import type { IAddonMenusAPI } from './menus'
import type { IAddonPunchAPI } from './punch'
import type { IAddonSettingsAPI } from './settings'
import type { IAddonThemesAPI } from './themes'
import type { IAddonViewsAPI } from './views'

/** Contributions registered with the host and owned by this addon. */
export interface IAddonContributionsAPI {
  readonly analytics: IAddonAnalyticsAPI
  readonly codeReview: IAddonCodeReviewAPI
  readonly commands: IAddonCommandsAPI
  readonly menus: IAddonMenusAPI
  readonly settings: IAddonSettingsAPI
  readonly dataSources: IAddonDataSourcesAPI
  readonly connections: IAddonConnectionsContributionAPI
  readonly punch: IAddonPunchAPI
  readonly themes: IAddonThemesAPI
  readonly views: IAddonViewsAPI
}
