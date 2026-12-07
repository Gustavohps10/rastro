import type { AddonTier } from '@rastrokit/domain'
import type { AddonCapability } from '@rastrokit/shared/helpers'
export { type AddonTier, VALID_ADDON_TIERS } from '@rastrokit/domain'
export {
  type AddonCapability,
  hasCapability,
  isAddonCapability,
  isAnalytics,
  isDataSource,
  isObserver,
  isTheme,
  VALID_ADDON_CAPABILITIES,
} from '@rastrokit/shared/helpers'

export interface AddonScreenshot {
  url: string
  caption?: string
}

export interface AddonPackage {
  version: string
  requiredApiVersion?: string
  releaseDate?: string
  downloadUrl: string
  sha256?: string
  size?: number
  changelog?: string[]
}

export interface IAddonManifest {
  id: string
  name: string
  version: string
  tier?: AddonTier
  capabilities: readonly AddonCapability[]
  author: string
  shortDescription: string
  description: string
  iconUrl?: string
  sourceUrl?: string
  homepage?: string
  allowedDomains?: readonly string[]
  tags?: string[]
  screenshots?: AddonScreenshot[]
  downloadUrl?: string
  sha256?: string
  size?: number
  requiredApiVersion?: string
  releaseDate?: string
  changelog?: string[]
  packages?: AddonPackage[]
}
