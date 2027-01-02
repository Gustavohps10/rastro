import { AppError, Either } from '@rastrokit/shared/helpers'
import { describe, expect, it } from 'vitest'

import { ILicensingFacade } from '@/contracts/facades/ILicensingFacade'
import { VerifiedAddonPackage } from '@/contracts/infra/IAddonPackageVerifier'

import {
  AddonAccessService,
  isAddonBlockedByLicense,
} from './AddonAccessService'

function createService(classification: VerifiedAddonPackage['classification']) {
  const verified = Either.success({
    classification,
    fingerprint: 'a'.repeat(64),
    addonId: 'addon',
    version: '1.0.0',
  })
  const licensingFacade = {
    getStatus: async () =>
      Either.failure(AppError.Internal('LICENCA_COFRE_LEITURA_CACHE_FALHOU')),
  } as unknown as ILicensingFacade
  return new AddonAccessService(
    { verify: async () => verified, verifyDirectory: async () => verified },
    licensingFacade,
    {
      approve: async () => Either.success(),
      isApproved: async () => Either.success(true),
    },
  )
}

describe('AddonAccessService com a licença ilegível', () => {
  it('recusa por causa da licença e preserva o código do cofre', async () => {
    const result = await createService('plus').authorizeDirectory(
      'addon',
      '',
      'load',
    )

    expect(isAddonBlockedByLicense(result.failure.messageKey)).toBe(true)
    expect(result.failure.details).toEqual({
      license: ['LICENCA_COFRE_LEITURA_CACHE_FALHOU'],
    })
  })

  it('carrega o addon gratuito sem consultar a licença', async () => {
    const result = await createService('free').authorizeDirectory(
      'addon',
      '',
      'load',
    )

    expect(result.isSuccess()).toBe(true)
  })

  it('não trata um problema do pacote como falta de licença', () => {
    expect(
      isAddonBlockedByLicense('ADDON_DESCONHECIDO_REQUER_CONFIRMACAO'),
    ).toBe(false)
  })
})
