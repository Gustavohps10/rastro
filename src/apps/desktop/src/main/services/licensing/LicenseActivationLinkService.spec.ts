import type {
  ILicensingFacade,
  LicenseActivationPreviewDTO,
  LicensingStatusDTO,
} from '@rastrokit/application'
import {
  AppError,
  Either,
  LicenseActivationError,
} from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import { LicenseActivationLinkService } from './LicenseActivationLinkService'
import { LicenseRenewalGrace } from './LicenseRenewalGrace'
import { LicenseStatusPublisher } from './LicenseStatusPublisher'

const KEY = 'rastro_live_chaveDoLink'
const active: LicensingStatusDTO = {
  state: 'active',
  tier: 'plus',
  isPlusActive: true,
  entitlements: ['plus_addons'],
}
const expired: LicensingStatusDTO = {
  state: 'expired',
  tier: 'free',
  isPlusActive: false,
  entitlements: [],
}
const newLicense: LicenseActivationPreviewDTO = {
  kind: 'new_license',
  licenseKeyMasked: 'rastro_-****-****-Link',
}
const replacement: LicenseActivationPreviewDTO = {
  kind: 'replaces_license',
  licenseKeyMasked: 'rastro_-****-****-Link',
  currentLicenseKeyMasked: 'rastro_-****-****-1234',
}

function createService(preview: LicenseActivationPreviewDTO) {
  const previewActivation = vi.fn<ILicensingFacade['previewActivation']>(
    async () => Either.success(preview),
  )
  const activateLicense = vi.fn<ILicensingFacade['activateLicense']>(async () =>
    Either.success(active),
  )
  const getStatus = vi.fn<ILicensingFacade['getStatus']>(async () =>
    Either.success(expired),
  )
  const confirm = vi.fn(async () => true)
  const showToast = vi.fn()
  const broadcast = { sendStatus: vi.fn(), notifyAccessChanged: vi.fn() }
  const hasAddonBlockedByLicense = vi.fn(() => false)
  const publisher = new LicenseStatusPublisher(
    broadcast,
    { hasAddonBlockedByLicense, hasLoadedLicensedAddon: () => false },
    new LicenseRenewalGrace(() => Date.now(), {
      expiredRetryDelaysMs: [],
    }),
  )
  const service = new LicenseActivationLinkService(
    {
      previewActivation,
      activateLicense,
      getStatus,
    } as unknown as ILicensingFacade,
    { confirm },
    publisher,
    { showToast },
  )
  return {
    service,
    publisher,
    previewActivation,
    activateLicense,
    confirm,
    showToast,
    broadcast,
    hasAddonBlockedByLicense,
  }
}

describe('LicenseActivationLinkService', () => {
  it.each([newLicense, replacement])(
    'não chama a API sem confirmação ($kind)',
    async (preview) => {
      const context = createService(preview)
      context.confirm.mockResolvedValue(false)

      await context.service.handle(KEY)

      expect(context.confirm).toHaveBeenCalledWith(preview)
      expect(context.activateLicense).not.toHaveBeenCalled()
      expect(context.showToast).not.toHaveBeenCalled()
    },
  )

  it('ativa e avisa o app depois da confirmação', async () => {
    const context = createService(replacement)
    context.hasAddonBlockedByLicense.mockReturnValue(true)

    await context.service.handle(KEY)

    expect(context.activateLicense).toHaveBeenCalledWith(KEY)
    expect(context.broadcast.sendStatus).toHaveBeenCalledWith(active)
    expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
    expect(context.showToast).toHaveBeenCalledWith(
      'success',
      expect.any(String),
      expect.any(String),
    )
  })

  it('recarrega os addons quando um deles foi bloqueado antes de abrir o link', async () => {
    const context = createService({
      kind: 'same_license',
      licenseKeyMasked: 'rastro_-****-****-Link',
    })
    context.publisher.recordInitial(active)
    context.hasAddonBlockedByLicense.mockReturnValue(true)

    await context.service.handle(KEY)

    expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
  })

  it('renova sem perguntar quando a chave do link já está salva', async () => {
    const context = createService({
      kind: 'same_license',
      licenseKeyMasked: 'rastro_-****-****-Link',
    })

    await context.service.handle(KEY)

    expect(context.confirm).not.toHaveBeenCalled()
    expect(context.activateLicense).toHaveBeenCalledTimes(1)
  })

  it('não empilha pedidos enquanto um aguarda resposta', async () => {
    const context = createService(newLicense)

    await Promise.all([
      context.service.handle(KEY),
      context.service.handle(KEY),
    ])

    expect(context.confirm).toHaveBeenCalledTimes(1)
    expect(context.activateLicense).toHaveBeenCalledTimes(1)
  })

  it('não comemora quando a chave foi aceita mas o relógio impede o uso', async () => {
    const context = createService(newLicense)
    context.activateLicense.mockResolvedValue(
      Either.success({
        state: 'clock_invalid',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }),
    )

    await context.service.handle(KEY)

    expect(context.showToast).toHaveBeenCalledTimes(1)
    expect(context.showToast).toHaveBeenCalledWith(
      'warning',
      expect.stringContaining('Confira a data e a hora do computador'),
      expect.any(String),
    )
  })

  it('explica a recusa da API e a falha do cofre', async () => {
    const context = createService(newLicense)
    context.activateLicense.mockResolvedValue(
      Either.failure(
        new LicenseActivationError(
          'expired',
          AppError.Http(403, 'PLUS_EXPIRED'),
        ),
      ),
    )
    await context.service.handle(KEY)
    expect(context.showToast).toHaveBeenLastCalledWith(
      'error',
      expect.stringContaining('período da assinatura'),
      expect.any(String),
    )

    context.previewActivation.mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_LEITURA_CACHE_FALHOU')),
    )
    await context.service.handle(KEY)
    expect(context.activateLicense).toHaveBeenCalledTimes(1)
    expect(context.showToast).toHaveBeenLastCalledWith(
      'error',
      expect.stringContaining('LICENCA_COFRE_LEITURA_CACHE_FALHOU'),
      expect.any(String),
    )
  })
})
