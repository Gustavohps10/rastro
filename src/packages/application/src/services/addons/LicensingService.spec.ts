import { OfflineAuthorizationClaims } from '@rastrokit/domain'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ILicensingApiClient,
  ILicensingStateRepository,
  IOfflineAuthorizationVerifier,
} from '@/contracts'
import {
  LicensingApiEnvelopeDTO,
  StoredLicensingStateDTO,
} from '@/dtos/LicensingDTO'

import { LicensingService } from './LicensingService'

function createInMemoryStateRepository(): ILicensingStateRepository {
  let seed: string | null = null
  let state: StoredLicensingStateDTO | null = null
  return {
    getInstallationSeed: vi.fn(async () => Either.success(seed)),
    saveInstallationSeed: vi.fn(async (nextSeed: string) => {
      seed = nextSeed
      return Either.success()
    }),
    readState: vi.fn(async () => Either.success(state)),
    saveState: vi.fn(async (nextState: StoredLicensingStateDTO) => {
      state = nextState
      return Either.success()
    }),
    clearState: vi.fn(async () => {
      state = null
      return Either.success()
    }),
  }
}

describe('LicensingService', () => {
  it('ativa licença, verifica assinatura offline e libera download de addon Plus', async () => {
    const stateRepository = createInMemoryStateRepository()
    let capturedInstallationId = ''

    const apiClient: ILicensingApiClient = {
      activate: vi.fn(async (input) => {
        capturedInstallationId = input.installationId
        return Either.success({
          signedAuthorization: 'payload.signature',
        })
      }),
      refresh: vi.fn(async () => Either.failure(AppError.Internal('NOT_USED'))),
      deactivate: vi.fn(async () => Either.success()),
      downloadPlusAddonPackage: vi.fn(async () =>
        Either.success({
          bytes: new Uint8Array([80, 75, 3, 4]),
          sha256:
            'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        }),
      ),
    }

    const verifier: IOfflineAuthorizationVerifier = {
      verify: vi.fn(async () => {
        const now = Date.now()
        const claims: OfflineAuthorizationClaims = {
          formatVersion: 1,
          keyId: 'lic-2026-01',
          licenseId: 'lic-1',
          installationId: capturedInstallationId,
          plan: 'plus',
          status: 'active',
          issuedAt: now - 1000,
          paidThrough: now + 30 * 86400000,
          offlineThrough: now + 7 * 86400000,
        }
        return Either.success(claims)
      }),
    }

    const service = new LicensingService(stateRepository, apiClient, verifier)

    const initial = await service.getStatus()
    expect(initial.isSuccess()).toBe(true)
    expect(initial.success.isPlusActive).toBe(false)

    const activated = await service.activateLicense(
      'RASTRO-ABCD-EFGH-IJKL-MNOP',
    )
    expect(activated.isSuccess()).toBe(true)
    expect(activated.success.isPlusActive).toBe(true)
    expect(activated.success.tier).toBe('plus')
    expect(activated.success.licenseKeyMasked).toBe('RASTRO--****-****-MNOP')

    const download = await service.downloadPlusPackage(
      'rastro-discord',
      '0.1.0',
    )
    expect(download.isSuccess()).toBe(true)
    expect(download.success.bytes.byteLength).toBe(4)

    const deactivated = await service.deactivateLicense()
    expect(deactivated.isSuccess()).toBe(true)
    expect(deactivated.success.isPlusActive).toBe(false)
  })
})

const LICENSE_KEY = 'rastro_live_chaveOriginal1234'
const OTHER_LICENSE_KEY = 'rastro_live_chaveNova56789'
const DAY_MS = 86_400_000

interface Deferred<Value> {
  promise: Promise<Value>
  resolve: (value: Value) => void
}

function createDeferred<Value>(): Deferred<Value> {
  let resolvePromise: (value: Value) => void = () => {}
  const promise = new Promise<Value>((resolve) => {
    resolvePromise = resolve
  })
  return { promise, resolve: (value) => resolvePromise(value) }
}

/** Deixa terminar tudo o que não depende da resposta ainda em aberto. */
function flushPendingPromises(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve))
}

async function createActivatedService(
  claimsOverride: Partial<OfflineAuthorizationClaims> = {},
) {
  const stateRepository = createInMemoryStateRepository()
  let installationId = ''
  const apiClient = {
    activate: vi.fn<ILicensingApiClient['activate']>(async (input) => {
      installationId = input.installationId
      return Either.success({ signedAuthorization: 'payload.signature' })
    }),
    refresh: vi.fn<ILicensingApiClient['refresh']>(async () =>
      Either.success({ signedAuthorization: 'payload.signature' }),
    ),
    deactivate: vi.fn<ILicensingApiClient['deactivate']>(async () =>
      Either.success(),
    ),
    downloadPlusAddonPackage: vi.fn<
      ILicensingApiClient['downloadPlusAddonPackage']
    >(async () => Either.failure(AppError.Internal('NOT_USED'))),
  }
  const verifier: IOfflineAuthorizationVerifier = {
    verify: async () => {
      const now = Date.now()
      return Either.success({
        formatVersion: 1,
        keyId: 'lic-2026-01',
        licenseId: 'lic-1',
        installationId,
        plan: 'plus',
        status: 'active',
        issuedAt: now - 1000,
        paidThrough: now + 30 * DAY_MS,
        offlineThrough: now + 7 * DAY_MS,
        ...claimsOverride,
      })
    },
  }
  const service = new LicensingService(stateRepository, apiClient, verifier)
  await service.activateLicense(LICENSE_KEY)
  return { service, apiClient, stateRepository }
}

async function readStoredKey(
  stateRepository: ILicensingStateRepository,
): Promise<string | undefined> {
  const stored = await stateRepository.readState()
  return stored.success?.licenseKey
}

describe('LicensingService renovação', () => {
  it.each([
    [403, 'PLUS_EXPIRED', 'expired'],
    [403, 'INVALID_ENTITLEMENT', 'unavailable'],
    [403, 'FALHA_RENOVACAO_LICENCA', 'unavailable'],
    [404, 'FALHA_RENOVACAO_LICENCA', 'unavailable'],
    [401, 'FALHA_RENOVACAO_LICENCA', 'unavailable'],
    [409, 'LICENSE_CHANGED', 'unavailable'],
    [503, 'DATABASE_UNAVAILABLE', 'unavailable'],
    [0, 'Network Error', 'offline'],
  ])(
    'mantém a chave quando a API responde %i %s',
    async (statusCode, code, outcome) => {
      const { service, apiClient, stateRepository } =
        await createActivatedService()
      apiClient.refresh.mockResolvedValue(
        Either.failure(AppError.Http(statusCode, code)),
      )

      const refreshed = await service.refreshLicense()

      expect(await readStoredKey(stateRepository)).toBe(LICENSE_KEY)
      expect(refreshed.success.licenseKeyMasked).toBeDefined()
      expect(refreshed.success.lastRefreshOutcome).toBe(outcome)
    },
  )

  it.each([
    ['PLUS_REVOKED', 'revoked'],
    ['PLUS_REQUIRED', 'key_not_recognized'],
    ['DEVICE_DEACTIVATED', 'device_removed'],
  ])('apaga a chave e informa o motivo em %s', async (code, outcome) => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, code)),
    )

    const refreshed = await service.refreshLicense()

    expect(await readStoredKey(stateRepository)).toBeUndefined()
    expect(refreshed.success.state).toBe('inactive')
    expect(refreshed.success.lastRefreshOutcome).toBe(outcome)
    const status = await service.getStatus()
    expect(status.success.lastRefreshOutcome).toBe(outcome)
  })

  it('repassa a falha do cofre ao apagar uma licença revogada', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, 'PLUS_REVOKED')),
    )
    vi.mocked(stateRepository.clearState).mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_LIMPEZA_CACHE_FALHOU')),
    )

    const refreshed = await service.refreshLicense()

    expect(refreshed.isFailure()).toBe(true)
    expect(refreshed.failure.messageKey).toBe(
      'LICENCA_COFRE_LIMPEZA_CACHE_FALHOU',
    )
  })

  it('não mantém o resultado renovado quando o cofre recusa a gravação', async () => {
    const { service, stateRepository } = await createActivatedService()
    await service.refreshLicense()
    vi.mocked(stateRepository.saveState).mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_GRAVACAO_CACHE_FALHOU')),
    )

    const refreshed = await service.refreshLicense()

    expect(refreshed.failure.messageKey).toBe(
      'LICENCA_COFRE_GRAVACAO_CACHE_FALHOU',
    )
    const status = await service.getStatus()
    expect(status.success.lastRefreshOutcome).toBe('unavailable')
  })

  it('informa a renovação concluída', async () => {
    const { service } = await createActivatedService()

    const refreshed = await service.refreshLicense()

    expect(refreshed.success.lastRefreshOutcome).toBe('renewed')
  })
})

describe('LicensingService falha de ativação', () => {
  it.each([
    [0, 'Network Error', 'offline'],
    [403, 'PLUS_EXPIRED', 'expired'],
    [403, 'PLUS_REVOKED', 'revoked'],
    [403, 'PLUS_REQUIRED', 'key_not_recognized'],
    [403, 'DEVICE_DEACTIVATED', 'device_removed'],
    [400, 'INVALID_LICENSING_REQUEST', 'invalid_key'],
    [503, 'DATABASE_UNAVAILABLE', 'unavailable'],
    [429, 'TOO_MANY_REQUESTS', 'unavailable'],
  ])(
    'classifica a resposta %i %s e preserva o código',
    async (statusCode, code, reason) => {
      const { service, apiClient } = await createActivatedService()
      apiClient.activate.mockResolvedValue(
        Either.failure(AppError.Http(statusCode, code)),
      )

      const activated = await service.activateLicense(OTHER_LICENSE_KEY)

      expect(activated.failure.reason).toBe(reason)
      expect(activated.failure.messageKey).toBe(code)
      expect(activated.failure.statusCode).toBe(statusCode)
    },
  )

  it('separa chave curta, autorização de outro computador e falha do cofre', async () => {
    const { service, stateRepository } = await createActivatedService()
    const short = await service.activateLicense('curta')
    expect(short.failure.reason).toBe('invalid_key')

    vi.mocked(stateRepository.saveState).mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_GRAVACAO_CACHE_FALHOU')),
    )
    const notSaved = await service.activateLicense(OTHER_LICENSE_KEY)
    expect(notSaved.failure.reason).toBe('local_storage')

    const other = await createActivatedService({ installationId: 'outra' })
    const divergent = await other.service.activateLicense(OTHER_LICENSE_KEY)
    expect(divergent.failure.reason).toBe('invalid_authorization')
    expect(divergent.failure.messageKey).toBe('LICENCA_INSTALACAO_DIVERGENTE')
  })
})

describe('LicensingService concorrência', () => {
  it('a renovação recusada da chave antiga não apaga a chave recém-ativada', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    const pendingRefresh =
      createDeferred<Either<AppError, LicensingApiEnvelopeDTO>>()
    apiClient.refresh.mockReturnValue(pendingRefresh.promise)

    const refreshing = service.refreshLicense()
    await vi.waitFor(() => expect(apiClient.refresh).toHaveBeenCalled())
    const activating = service.activateLicense(OTHER_LICENSE_KEY)
    await flushPendingPromises()
    pendingRefresh.resolve(Either.failure(AppError.Http(403, 'PLUS_REVOKED')))
    await Promise.all([refreshing, activating])

    expect(await readStoredKey(stateRepository)).toBe(OTHER_LICENSE_KEY)
  })

  it('a renovação em andamento não traz de volta a chave desativada', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    const pendingRefresh =
      createDeferred<Either<AppError, LicensingApiEnvelopeDTO>>()
    apiClient.refresh.mockReturnValue(pendingRefresh.promise)

    const refreshing = service.refreshLicense()
    await vi.waitFor(() => expect(apiClient.refresh).toHaveBeenCalled())
    const deactivating = service.deactivateLicense()
    await flushPendingPromises()
    pendingRefresh.resolve(
      Either.success({ signedAuthorization: 'payload.signature' }),
    )
    await Promise.all([refreshing, deactivating])

    expect(await readStoredKey(stateRepository)).toBeUndefined()
  })

  it('uma operação rejeitada não trava as seguintes', async () => {
    const { service, apiClient } = await createActivatedService()
    apiClient.refresh.mockRejectedValueOnce(new Error('inesperado'))

    await expect(service.refreshLicense()).rejects.toThrow('inesperado')

    const refreshed = await service.refreshLicense()
    expect(refreshed.success.lastRefreshOutcome).toBe('renewed')
  })
})

describe('LicensingService dados e estados', () => {
  afterEach(() => vi.useRealTimers())

  it('mede o prazo desde o recebimento e aponta a data alterada depois dele', async () => {
    const serverNow = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: serverNow + 10 * DAY_MS })
    const { service } = await createActivatedService({
      issuedAt: serverNow,
      paidThrough: serverNow + 30 * DAY_MS,
      offlineThrough: serverNow + 7 * DAY_MS,
    })

    const refreshed = await service.refreshLicense()
    expect(refreshed.success.state).toBe('active')
    expect(refreshed.success.offlineVerifyUntil).toBe(
      new Date(serverNow + 17 * DAY_MS).toISOString(),
    )
    vi.setSystemTime(serverNow + 17 * DAY_MS)
    const ended = await service.getStatus()
    expect(ended.success.state).toBe('expired')

    vi.setSystemTime(serverNow + 9 * DAY_MS)
    const changed = await service.getStatus()
    expect(changed.success.state).toBe('clock_invalid')
    expect(changed.success.isPlusActive).toBe(false)

    vi.setSystemTime(serverNow + DAY_MS)
    const corrected = await service.getStatus()
    expect(corrected.success.state).toBe('active')
  })

  it('informa o vencimento quando o servidor confirma o fim do prazo', async () => {
    const paidThrough = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: paidThrough - DAY_MS })
    const { service, apiClient } = await createActivatedService({
      issuedAt: paidThrough - DAY_MS,
      paidThrough,
      offlineThrough: paidThrough,
    })
    vi.setSystemTime(paidThrough + 90_000)
    const accepted = await service.refreshLicense()
    expect(accepted.success.state).toBe('active')

    vi.setSystemTime(paidThrough + 6 * 60_000)
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, 'PLUS_EXPIRED')),
    )
    const refused = await service.refreshLicense()
    expect(refused.success.state).toBe('expired')
    expect(refused.success.lastRefreshOutcome).toBe('expired')
    const status = await service.getStatus()
    expect(status.success.state).toBe('expired')

    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(0, 'Network Error')),
    )
    const offline = await service.refreshLicense()
    expect(offline.success.state).toBe('expired')

    apiClient.refresh.mockResolvedValue(
      Either.success({ signedAuthorization: 'payload.signature' }),
    )
    const acceptedAgain = await service.refreshLicense()
    expect(acceptedAgain.success.state).toBe('active')
  })

  it('o vencimento confirmado vale mais que o relógio e sobrevive à reabertura', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, 'PLUS_EXPIRED')),
    )

    const refused = await service.refreshLicense()

    expect(refused.success).toMatchObject({
      state: 'expired',
      tier: 'free',
      isPlusActive: false,
      entitlements: [],
    })
    const download = await service.downloadPlusPackage('rastro-discord', '1')
    expect(download.failure.messageKey).toBe('LICENCA_PLUS_INATIVA_OU_EXPIRADA')
    const stored = await stateRepository.readState()
    expect(stored.success?.expiryConfirmedAt).toBeDefined()

    const activated = await service.activateLicense(LICENSE_KEY)
    expect(activated.success.state).toBe('active')
    const replaced = await stateRepository.readState()
    expect(replaced.success?.expiryConfirmedAt).toBeUndefined()
  })

  it('encerra o acesso mesmo quando o cofre não grava o vencimento', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, 'PLUS_EXPIRED')),
    )
    vi.mocked(stateRepository.saveState).mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_GRAVACAO_CACHE_FALHOU')),
    )

    const refused = await service.refreshLicense()

    expect(refused.failure.messageKey).toBe(
      'LICENCA_COFRE_GRAVACAO_CACHE_FALHOU',
    )
    const status = await service.getStatus()
    expect(status.success.state).toBe('expired')
  })

  it('o vencimento confirmado vale mais que a correção do relógio atrasado', async () => {
    const issuedAt = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: issuedAt - DAY_MS })
    const { service, apiClient } = await createActivatedService({
      issuedAt,
      paidThrough: issuedAt + DAY_MS,
      offlineThrough: issuedAt + DAY_MS,
    })
    apiClient.refresh.mockResolvedValue(
      Either.failure(AppError.Http(403, 'PLUS_EXPIRED')),
    )

    const refused = await service.refreshLicense()

    expect(refused.success.state).toBe('expired')
  })

  it('mantém como vencida a autorização que foi salva dentro do prazo', async () => {
    const serverNow = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: serverNow })
    const { service } = await createActivatedService({
      issuedAt: serverNow,
      paidThrough: serverNow + 30 * DAY_MS,
      offlineThrough: serverNow + 7 * DAY_MS,
    })

    vi.setSystemTime(serverNow + 8 * DAY_MS)

    const status = await service.getStatus()
    expect(status.success.state).toBe('expired')
  })

  it('não culpa o relógio quando o prazo termina enquanto a resposta chega', async () => {
    const serverNow = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: serverNow + 2_000 })
    const { service } = await createActivatedService({
      issuedAt: serverNow,
      paidThrough: serverNow + 1_000,
      offlineThrough: serverNow + 1_000,
    })

    const status = await service.getStatus()
    expect(status.success.state).toBe('expired')
  })

  it('informa o prazo em que o acesso realmente termina', async () => {
    const issuedAt = Date.now()
    const { service } = await createActivatedService({
      issuedAt,
      paidThrough: issuedAt + 2 * DAY_MS,
      offlineThrough: issuedAt + 7 * DAY_MS,
    })

    const status = await service.getStatus()

    expect(status.success.offlineVerifyUntil).toBe(
      new Date(issuedAt + 2 * DAY_MS).toISOString(),
    )
  })

  it('não envia o nome do computador na ativação', async () => {
    const { apiClient } = await createActivatedService()

    expect(apiClient.activate).toHaveBeenCalledWith({
      activationKey: LICENSE_KEY,
      installationId: expect.any(String),
    })
  })

  it('separa relógio atrasado de licença revogada', async () => {
    const issuedAt = Date.parse('2027-01-01T12:00:00.000Z')
    vi.useFakeTimers({ toFake: ['Date'], now: issuedAt })
    const { service } = await createActivatedService({ issuedAt })
    vi.setSystemTime(issuedAt - 180_000)

    const status = await service.getStatus()

    expect(status.success.state).toBe('clock_invalid')
    expect(status.success.isPlusActive).toBe(false)
  })

  it('informa quando o servidor não confirmou a liberação do dispositivo', async () => {
    const { service, apiClient, stateRepository } =
      await createActivatedService()
    apiClient.deactivate.mockResolvedValue(
      Either.failure(AppError.Http(0, 'Network Error')),
    )

    const deactivated = await service.deactivateLicense()

    expect(await readStoredKey(stateRepository)).toBeUndefined()
    expect(deactivated.success.deviceReleaseConfirmed).toBe(false)
  })

  it('descreve a troca antes de ativar uma chave recebida', async () => {
    const { service } = await createActivatedService()

    const same = await service.previewActivation(`  ${LICENSE_KEY} `)
    expect(same.success.kind).toBe('same_license')

    const other = await service.previewActivation(OTHER_LICENSE_KEY)
    expect(other.success).toEqual({
      kind: 'replaces_license',
      licenseKeyMasked: 'rastro_-****-****-6789',
      currentLicenseKeyMasked: 'rastro_-****-****-1234',
    })

    await service.deactivateLicense()
    const first = await service.previewActivation(OTHER_LICENSE_KEY)
    expect(first.success.kind).toBe('new_license')
  })
})
