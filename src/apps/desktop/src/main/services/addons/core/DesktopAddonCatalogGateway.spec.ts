import type {
  AddonManifestDTO,
  IAddonsFacade,
  IImportAddonUseCase,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import {
  DesktopAddonCatalogGateway,
  type DesktopAddonCatalogLifecycleHooks,
} from './DesktopAddonCatalogGateway'

function createSampleManifest(
  overrides?: Partial<AddonManifestDTO>,
): AddonManifestDTO {
  return {
    id: 'rastrokit-sample',
    name: 'Sample Addon',
    version: '1.0.0',
    creator: 'Rastro',
    logo: 'https://example.com/icon.png',
    description: 'Sample description',
    capabilities: ['watcher'],
    downloadUrl: 'https://example.com/sample.tladdon',
    sha256: 'abc123',
    path: '/addons/rastrokit-sample',
    ...overrides,
  } as unknown as AddonManifestDTO
}

describe('DesktopAddonCatalogGateway', () => {
  it('installs an addon from catalog, activates it from disk and notifies renderer', async () => {
    const manifest = createSampleManifest()
    const downloadedBytes = new Uint8Array([1, 2, 3])
    const addonsFacade = {
      listInstalled: vi.fn().mockResolvedValue(Either.success([manifest])),
      listAvailable: vi.fn().mockResolvedValue(Either.success([manifest])),
      downloadFile: vi.fn().mockResolvedValue(Either.success(downloadedBytes)),
      getInstalledById: vi.fn().mockResolvedValue(Either.success(manifest)),
      uninstallAddon: vi.fn().mockResolvedValue(Either.success(undefined)),
    } as unknown as IAddonsFacade
    const importAddonService = {
      execute: vi.fn().mockResolvedValue(Either.success(undefined)),
    } as unknown as IImportAddonUseCase
    const lifecycle: DesktopAddonCatalogLifecycleHooks = {
      activateAddonFromDisk: vi.fn().mockResolvedValue(undefined),
      deactivateAddon: vi.fn().mockResolvedValue(undefined),
      clearLoadFailure: vi.fn(),
      hasActiveAddon: vi.fn().mockReturnValue(false),
      notifyInstalledChanged: vi.fn(),
    }

    const gateway = new DesktopAddonCatalogGateway(
      addonsFacade,
      importAddonService,
      lifecycle,
    )

    const result = await gateway.install(manifest.id)

    expect(result.isSuccess()).toBe(true)
    expect(addonsFacade.downloadFile).toHaveBeenCalledWith(
      manifest.downloadUrl,
      undefined,
      manifest.sha256,
    )
    expect(importAddonService.execute).toHaveBeenCalledWith(downloadedBytes)
    expect(lifecycle.activateAddonFromDisk).toHaveBeenCalledWith(
      manifest.id,
      manifest.path,
    )
    expect(lifecycle.notifyInstalledChanged).toHaveBeenCalledTimes(1)
  })

  it('returns notFound when addon id is absent from catalog', async () => {
    const addonsFacade = {
      listAvailable: vi.fn().mockResolvedValue(Either.success([])),
    } as unknown as IAddonsFacade
    const importAddonService = {
      execute: vi.fn(),
    } as unknown as IImportAddonUseCase
    const lifecycle: DesktopAddonCatalogLifecycleHooks = {
      activateAddonFromDisk: vi.fn().mockResolvedValue(undefined),
      deactivateAddon: vi.fn().mockResolvedValue(undefined),
      clearLoadFailure: vi.fn(),
      hasActiveAddon: vi.fn().mockReturnValue(false),
      notifyInstalledChanged: vi.fn(),
    }

    const gateway = new DesktopAddonCatalogGateway(
      addonsFacade,
      importAddonService,
      lifecycle,
    )

    const result = await gateway.install('missing-addon')

    expect(result.isFailure()).toBe(true)
    if (result.isFailure()) {
      expect(result.failure.messageKey).toBe('ADDON_NOT_FOUND')
    }
  })

  it('deactivates, uninstalls, clears load failure and notifies renderer', async () => {
    const addonsFacade = {
      uninstallAddon: vi.fn().mockResolvedValue(Either.success(undefined)),
    } as unknown as IAddonsFacade
    const importAddonService = {
      execute: vi.fn(),
    } as unknown as IImportAddonUseCase
    const lifecycle: DesktopAddonCatalogLifecycleHooks = {
      activateAddonFromDisk: vi.fn().mockResolvedValue(undefined),
      deactivateAddon: vi.fn().mockResolvedValue(undefined),
      clearLoadFailure: vi.fn(),
      hasActiveAddon: vi.fn().mockReturnValue(true),
      notifyInstalledChanged: vi.fn(),
    }

    const gateway = new DesktopAddonCatalogGateway(
      addonsFacade,
      importAddonService,
      lifecycle,
    )

    const result = await gateway.uninstall('rastrokit-sample')

    expect(result.isSuccess()).toBe(true)
    expect(lifecycle.deactivateAddon).toHaveBeenCalledWith('rastrokit-sample')
    expect(addonsFacade.uninstallAddon).toHaveBeenCalledWith('rastrokit-sample')
    expect(lifecycle.clearLoadFailure).toHaveBeenCalledWith('rastrokit-sample')
    expect(lifecycle.notifyInstalledChanged).toHaveBeenCalledTimes(1)
  })

  it('forwards uninstall failure without clearing failure state or notifying', async () => {
    const addonsFacade = {
      uninstallAddon: vi
        .fn()
        .mockResolvedValue(
          Either.failure(AppError.Internal('UNINSTALL_ERROR')),
        ),
    } as unknown as IAddonsFacade
    const importAddonService = {
      execute: vi.fn(),
    } as unknown as IImportAddonUseCase
    const lifecycle: DesktopAddonCatalogLifecycleHooks = {
      activateAddonFromDisk: vi.fn().mockResolvedValue(undefined),
      deactivateAddon: vi.fn().mockResolvedValue(undefined),
      clearLoadFailure: vi.fn(),
      hasActiveAddon: vi.fn().mockReturnValue(true),
      notifyInstalledChanged: vi.fn(),
    }

    const gateway = new DesktopAddonCatalogGateway(
      addonsFacade,
      importAddonService,
      lifecycle,
    )

    const result = await gateway.uninstall('rastrokit-sample')

    expect(result.isFailure()).toBe(true)
    expect(lifecycle.clearLoadFailure).not.toHaveBeenCalled()
    expect(lifecycle.notifyInstalledChanged).not.toHaveBeenCalled()
  })
})
