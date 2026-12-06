import type {
  AddonManifestDTO,
  IAddonsFacade,
  IImportAddonUseCase,
} from '@rastrokit/application'
import { AppError, Either, isNonEmptyString } from '@rastrokit/shared/helpers'

import type { IAddonCatalogGateway } from './IAddonCatalogGateway'

export interface DesktopAddonCatalogLifecycleHooks {
  readonly activateAddonFromDisk: (
    addonId: string,
    addonPath: string,
  ) => Promise<void>
  readonly deactivateAddon: (addonId: string) => Promise<void>
  readonly clearLoadFailure: (addonId: string) => void
  readonly hasActiveAddon: (addonId: string) => boolean
  readonly notifyInstalledChanged: () => void
}

export class DesktopAddonCatalogGateway implements IAddonCatalogGateway {
  constructor(
    private readonly addonsFacade: IAddonsFacade,
    private readonly importAddonService: IImportAddonUseCase,
    private readonly lifecycle: DesktopAddonCatalogLifecycleHooks,
  ) {}

  public async listInstalled(): Promise<Either<AppError, AddonManifestDTO[]>> {
    return this.addonsFacade.listInstalled()
  }

  public async listCatalog(): Promise<Either<AppError, AddonManifestDTO[]>> {
    return this.addonsFacade.listAvailable()
  }

  public async install(
    addonId: string,
  ): Promise<Either<AppError, AddonManifestDTO>> {
    if (!isNonEmptyString(addonId)) {
      return Either.failure(AppError.ValidationError('ADDON_ID_REQUIRED'))
    }

    const catalogResult = await this.addonsFacade.listAvailable()
    if (catalogResult.isFailure()) return catalogResult.forwardFailure()

    const target = catalogResult.success.find((item) => item.id === addonId)
    if (!target) {
      return Either.failure(
        AppError.NotFound('ADDON_NOT_FOUND', { addonId: [addonId] }),
      )
    }

    if (!isNonEmptyString(target.downloadUrl)) {
      return Either.failure(
        AppError.ValidationError('ADDON_DOWNLOAD_URL_MISSING', {
          addonId: [addonId],
        }),
      )
    }

    const downloadResult = await this.addonsFacade.downloadFile(
      target.downloadUrl,
      undefined,
      target.sha256,
    )
    if (downloadResult.isFailure()) return downloadResult.forwardFailure()

    const importResult = await this.importAddonService.execute(
      downloadResult.success,
    )
    if (importResult.isFailure()) return importResult.forwardFailure()

    const installedResult = await this.addonsFacade.getInstalledById(addonId)
    if (installedResult.isFailure()) return installedResult.forwardFailure()

    const installed = installedResult.success

    if (
      !this.lifecycle.hasActiveAddon(installed.id) &&
      isNonEmptyString(installed.path)
    ) {
      await this.lifecycle.activateAddonFromDisk(installed.id, installed.path)
    }

    this.lifecycle.notifyInstalledChanged()
    return Either.success(installed)
  }

  public async uninstall(addonId: string): Promise<Either<AppError, void>> {
    if (!isNonEmptyString(addonId)) {
      return Either.failure(AppError.ValidationError('ADDON_ID_REQUIRED'))
    }

    await this.lifecycle.deactivateAddon(addonId)

    const result = await this.addonsFacade.uninstallAddon(addonId)
    if (result.isFailure()) return result.forwardFailure()

    this.lifecycle.clearLoadFailure(addonId)
    this.lifecycle.notifyInstalledChanged()
    return Either.success(undefined)
  }
}
