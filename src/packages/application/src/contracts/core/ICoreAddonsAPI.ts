import type { AppError, Either } from '@rastrokit/shared/helpers'

import type { AddonManifestDTO } from '../../dtos/AddonManifestDTO'
import type { AddonSettingsView } from '../addons/settings/IAddonSettingsRepository'
import type {
  AddonSettingsValues,
  AddonVaultScope,
} from '../addons/vault/IAddonVaultAPI'

export interface CoreAddonUpdateSettingsRequest {
  readonly addonId: string
  readonly scope: AddonVaultScope
  readonly expectedRevision: number
  readonly values: AddonSettingsValues
}

export interface ICoreAddonsAPI {
  listInstalled(): Promise<Either<AppError, AddonManifestDTO[]>>
  listCatalog(): Promise<Either<AppError, AddonManifestDTO[]>>
  install(addonId: string): Promise<Either<AppError, AddonManifestDTO>>
  uninstall(addonId: string): Promise<Either<AppError, void>>
  getSettings(
    addonId: string,
    scope: AddonVaultScope,
  ): Promise<Either<AppError, AddonSettingsView>>
  updateSettings(
    request: CoreAddonUpdateSettingsRequest,
  ): Promise<Either<AppError, AddonSettingsView>>
}
