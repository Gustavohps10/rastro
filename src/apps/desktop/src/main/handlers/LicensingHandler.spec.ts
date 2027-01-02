import type {
  ILicensingFacade,
  LicensingStatusDTO,
} from '@rastrokit/application'
import {
  AppError,
  Either,
  LicenseActivationError,
} from '@rastrokit/shared/helpers'
import type { IpcMainInvokeEvent } from 'electron'
import { describe, expect, it, vi } from 'vitest'

import { LicenseRenewalGrace } from '@/main/services/licensing/LicenseRenewalGrace'
import { LicenseStatusPublisher } from '@/main/services/licensing/LicenseStatusPublisher'

import { LicensingHandler } from './LicensingHandler'

const active: LicensingStatusDTO = {
  state: 'active',
  tier: 'plus',
  isPlusActive: true,
  entitlements: ['plus_addons'],
}

const renewalGrace = new LicenseRenewalGrace(() => Date.now(), {
  expiredRetryDelaysMs: [],
})
const noBlockedAddons = {
  hasAddonBlockedByLicense: () => false,
  hasLoadedLicensedAddon: () => false,
}

describe('LicensingHandler', () => {
  it('publica a sincronização manual uma vez, sem repetir o aviso na próxima renovação', async () => {
    const broadcast = { sendStatus: vi.fn(), notifyAccessChanged: vi.fn() }
    const publisher = new LicenseStatusPublisher(
      broadcast,
      noBlockedAddons,
      renewalGrace,
    )
    const refreshLicense = vi.fn<ILicensingFacade['refreshLicense']>(async () =>
      Either.success(active),
    )
    const handler = new LicensingHandler(
      { refreshLicense } as unknown as ILicensingFacade,
      publisher,
    )

    const response = await handler.refresh()
    publisher.publish(active)

    expect(response.data).toEqual(active)
    expect(broadcast.sendStatus).toHaveBeenCalledTimes(1)
    expect(broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('leva à tela o motivo e o código original da ativação recusada', async () => {
    const activateLicense = vi.fn<ILicensingFacade['activateLicense']>(
      async () =>
        Either.failure(
          new LicenseActivationError(
            'expired',
            AppError.Http(403, 'PLUS_EXPIRED'),
          ),
        ),
    )
    const handler = new LicensingHandler(
      { activateLicense } as unknown as ILicensingFacade,
      new LicenseStatusPublisher(
        { sendStatus: vi.fn(), notifyAccessChanged: vi.fn() },
        noBlockedAddons,
        renewalGrace,
      ),
    )

    const response = await handler.activate(
      {} as unknown as IpcMainInvokeEvent,
      { body: { licenseKey: 'rastro_live_chave' } },
    )

    expect(response).toMatchObject({
      isSuccess: false,
      statusCode: 403,
      error: 'PLUS_EXPIRED',
      activationFailureReason: 'expired',
    })
  })

  it('não registra estado quando a operação falha', async () => {
    const publisher = new LicenseStatusPublisher(
      { sendStatus: vi.fn(), notifyAccessChanged: vi.fn() },
      noBlockedAddons,
      renewalGrace,
    )
    const vaultFailure = AppError.Internal('LICENCA_COFRE_LEITURA_CACHE_FALHOU')
    const refreshLicense = vi.fn<ILicensingFacade['refreshLicense']>(async () =>
      Either.failure(vaultFailure),
    )
    const getStatus = vi.fn<ILicensingFacade['getStatus']>(async () =>
      Either.failure(vaultFailure),
    )
    const handler = new LicensingHandler(
      { refreshLicense, getStatus } as unknown as ILicensingFacade,
      publisher,
    )

    const response = await handler.refresh()

    expect(response.isSuccess).toBe(false)
    expect(publisher.getObservedStatus()).toBeNull()
  })
})
