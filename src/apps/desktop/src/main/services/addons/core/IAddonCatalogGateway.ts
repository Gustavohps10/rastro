import type { AddonManifestDTO } from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'

export interface IAddonCatalogGateway {
  listInstalled(): Promise<Either<AppError, AddonManifestDTO[]>>
  listCatalog(): Promise<Either<AppError, AddonManifestDTO[]>>
  install(addonId: string): Promise<Either<AppError, AddonManifestDTO>>
  uninstall(addonId: string): Promise<Either<AppError, void>>
}

export class NoOpAddonCatalogGateway implements IAddonCatalogGateway {
  public async listInstalled(): Promise<Either<AppError, AddonManifestDTO[]>> {
    return Either.success([])
  }

  public async listCatalog(): Promise<Either<AppError, AddonManifestDTO[]>> {
    return Either.success([])
  }

  public async install(
    addonId: string,
  ): Promise<Either<AppError, AddonManifestDTO>> {
    return Either.failure(
      AppError.NotFound('ADDON_CATALOG_UNAVAILABLE', { addonId: [addonId] }),
    )
  }

  public async uninstall(addonId: string): Promise<Either<AppError, void>> {
    return Either.failure(
      AppError.NotFound('ADDON_CATALOG_UNAVAILABLE', { addonId: [addonId] }),
    )
  }
}
