import {
  AddonAccessService,
  type ILicensingApiClient,
  type ILicensingStateRepository,
  type IOfflineAuthorizationVerifier,
  isAddonBlockedByLicense,
  type LicensingApiEnvelopeDTO,
  LicensingService,
  type StoredLicensingStateDTO,
} from '@rastrokit/application'
import type { OfflineAuthorizationClaims } from '@rastrokit/domain'
import { AppError, Either } from '@rastrokit/shared/helpers'
import type { IpcMainInvokeEvent } from 'electron'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LicensingHandler } from '@/main/handlers/LicensingHandler'

import { LicenseRefreshScheduler } from './LicenseRefreshScheduler'
import { LicenseRenewalGrace } from './LicenseRenewalGrace'
import { LicenseStatusPublisher } from './LicenseStatusPublisher'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS
const START_MS = Date.parse('2027-01-10T12:00:00.000Z')
const LICENSE_KEY = 'rastro_live_chaveOriginal1234'
const RETRY_DELAYS_MS = [1, 5, 15, 30].map((minutes) => minutes * MINUTE_MS)

type ServerAnswer = Either<AppError, LicensingApiEnvelopeDTO>

const refuse = (code: string): ServerAnswer =>
  Either.failure(AppError.Http(403, code))
const offline = (): ServerAnswer =>
  Either.failure(AppError.Http(0, 'Network Error'))

/** Servidor, cofre e addons falsos em volta das classes reais da licença. */
class LicenseWorld {
  storedState: StoredLicensingStateDTO | null = null
  /** Quanto o relógio do servidor está à frente do relógio do computador. */
  serverAheadMs = 0
  paidThroughMs = START_MS + 20 * DAY_MS
  isPlusAddonLoaded = false
  isPlusAddonBlocked = false
  reloads = 0
  isVaultReadable = true
  isVaultErasable = true
  answer: () => ServerAnswer = () => this.accept()

  private installationId = ''
  private seed: string | null = null

  readonly refresh = vi.fn<ILicensingApiClient['refresh']>(async () =>
    this.answer(),
  )

  private readonly repository: ILicensingStateRepository = {
    getInstallationSeed: async () => Either.success(this.seed),
    saveInstallationSeed: async (seed) => {
      this.seed = seed
      return Either.success()
    },
    readState: async () => {
      if (!this.isVaultReadable)
        return Either.failure(
          AppError.Internal('LICENCA_COFRE_LEITURA_CACHE_FALHOU'),
        )
      return Either.success(this.storedState)
    },
    saveState: async (state) => {
      this.storedState = state
      return Either.success()
    },
    clearState: async () => {
      if (!this.isVaultErasable)
        return Either.failure(
          AppError.Internal('LICENCA_COFRE_LIMPEZA_CACHE_FALHOU'),
        )
      this.storedState = null
      return Either.success()
    },
  }

  private readonly verifier: IOfflineAuthorizationVerifier = {
    verify: async (signed) =>
      Either.success(JSON.parse(signed) as OfflineAuthorizationClaims),
  }

  accept(): ServerAnswer {
    const issuedAt = Date.now() + this.serverAheadMs
    const claims: OfflineAuthorizationClaims = {
      formatVersion: 1,
      keyId: 'lic-2026-01',
      licenseId: 'lic-1',
      installationId: this.installationId,
      plan: 'plus',
      status: 'active',
      issuedAt,
      paidThrough: this.paidThroughMs,
      offlineThrough: Math.min(this.paidThroughMs, issuedAt + 7 * DAY_MS),
    }
    return Either.success({ signedAuthorization: JSON.stringify(claims) })
  }

  /** Abre o app: lê o cofre, carrega os addons e liga a renovação. */
  async open() {
    const service = new LicensingService(
      this.repository,
      {
        activate: async (input) => {
          this.installationId = input.installationId
          return this.accept()
        },
        refresh: this.refresh,
        deactivate: async () => Either.success(),
        downloadPlusAddonPackage: async () =>
          Either.failure(AppError.Internal('NOT_USED')),
      },
      this.verifier,
    )
    if (this.installationId === '') await service.activateLicense(LICENSE_KEY)

    const verified = Either.success({
      classification: 'plus' as const,
      fingerprint: 'a'.repeat(64),
      addonId: 'plus-addon',
      version: '1.0.0',
    })
    const access = new AddonAccessService(
      { verify: async () => verified, verifyDirectory: async () => verified },
      service,
      {
        approve: async () => Either.success(),
        isApproved: async () => Either.success(true),
      },
    )
    const loadAddon = async () => {
      const authorized = await access.authorizeDirectory(
        'plus-addon',
        '',
        'load',
      )
      this.isPlusAddonLoaded = authorized.isSuccess()
      this.isPlusAddonBlocked =
        authorized.isFailure() &&
        isAddonBlockedByLicense(authorized.failure.messageKey)
    }
    const sendStatus = vi.fn()
    const renewalGrace = new LicenseRenewalGrace(() => Date.now(), {
      expiredRetryDelaysMs: RETRY_DELAYS_MS,
    })
    const publisher = new LicenseStatusPublisher(
      {
        sendStatus,
        notifyAccessChanged: () => {
          this.reloads += 1
          void loadAddon()
        },
      },
      {
        hasAddonBlockedByLicense: () => this.isPlusAddonBlocked,
        hasLoadedLicensedAddon: () => this.isPlusAddonLoaded,
      },
      renewalGrace,
    )
    let notifyNetworkAvailable: () => void = () => {}
    const scheduler = new LicenseRefreshScheduler(
      service,
      publisher,
      renewalGrace,
      {
        subscribeSystemActive: () => () => {},
        subscribeNetworkAvailable: (handler) => {
          notifyNetworkAvailable = handler
          return () => {}
        },
      },
      { showToast: vi.fn() },
      () => Date.now(),
      {
        refreshIntervalMs: 4 * HOUR_MS,
        minReturnRefreshGapMs: 30 * MINUTE_MS,
        localCheckIntervalMs: MINUTE_MS,
      },
    )
    const handler = new LicensingHandler(service, publisher)

    await loadAddon()
    scheduler.start()
    await scheduler.evaluate()
    return {
      service,
      scheduler,
      sendStatus,
      loadAddon,
      restoreNetwork: () => notifyNetworkAvailable(),
      sync: () => handler.refresh(),
      activate: () =>
        handler.activate({} as unknown as IpcMainInvokeEvent, {
          body: { licenseKey: LICENSE_KEY },
        }),
    }
  }
}

const run = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('Licença do Plus com o app aberto', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START_MS)
  })
  afterEach(() => vi.useRealTimers())

  describe('relógio atrasado de propósito e servidor que responde PLUS_EXPIRED', () => {
    it('encerra o Plus depois das repetições curtas e descarrega os addons uma vez', async () => {
      const world = new LicenseWorld()
      world.answer = () => refuse('PLUS_EXPIRED')
      const app = await world.open()

      const refused = await app.service.getStatus()
      expect(refused.success).toMatchObject({
        state: 'expired',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      })
      expect(world.isPlusAddonLoaded).toBe(true)

      await run(50 * MINUTE_MS)
      expect(world.reloads).toBe(0)
      expect(world.refresh).toHaveBeenCalledTimes(5)

      await run(DAY_MS)
      expect(world.reloads).toBe(1)
      expect(world.isPlusAddonLoaded).toBe(false)
      app.scheduler.dispose()
    })

    it('mantém os addons quando o pagamento é processado durante as repetições', async () => {
      const world = new LicenseWorld()
      world.answer = () => refuse('PLUS_EXPIRED')
      const app = await world.open()
      await run(3 * MINUTE_MS)

      world.answer = () => world.accept()
      await run(5 * MINUTE_MS)

      const status = await app.service.getStatus()
      expect(status.success.state).toBe('active')
      expect(app.sendStatus.mock.lastCall?.at(0)?.state).toBe('active')
      expect(world.reloads).toBe(0)
      expect(world.isPlusAddonLoaded).toBe(true)
      app.scheduler.dispose()
    })

    it('não devolve o acesso quando o app reabre sem rede', async () => {
      const world = new LicenseWorld()
      world.answer = () => refuse('PLUS_EXPIRED')
      const before = await world.open()
      before.scheduler.dispose()

      world.answer = offline
      const reopened = await world.open()

      const status = await reopened.service.getStatus()
      expect(status.success.state).toBe('expired')
      expect(world.isPlusAddonLoaded).toBe(false)

      world.answer = () => world.accept()
      await run(2 * MINUTE_MS)
      const renewed = await reopened.service.getStatus()
      expect(renewed.success.state).toBe('active')
      expect(world.isPlusAddonLoaded).toBe(true)
      reopened.scheduler.dispose()
    })
  })

  describe('relógio incorreto de quem está em dia', () => {
    it.each([
      ['2 minutos atrasado', 2 * MINUTE_MS],
      ['61 minutos atrasado', 61 * MINUTE_MS],
      ['5 horas atrasado', 5 * HOUR_MS],
      ['10 dias atrasado', 10 * DAY_MS],
      ['3 horas adiantado', -3 * HOUR_MS],
      ['10 dias adiantado', -10 * DAY_MS],
    ])(
      'mantém os addons durante dois dias com o relógio %s',
      async (label, serverAheadMs) => {
        const world = new LicenseWorld()
        world.serverAheadMs = serverAheadMs
        const app = await world.open()

        for (let hour = 0; hour < 48; hour += 1) {
          await run(HOUR_MS)
          const status = await app.service.getStatus()
          expect(status.success.state, label).toBe('active')
        }

        expect(world.isPlusAddonLoaded).toBe(true)
        expect(world.reloads).toBe(0)
        app.scheduler.dispose()
      },
    )

    it.each([
      ['5 horas atrasado', 5 * HOUR_MS],
      ['3 horas adiantado', -3 * HOUR_MS],
    ])(
      'renova logo depois da virada real do período com o relógio %s',
      async (label, serverAheadMs) => {
        const world = new LicenseWorld()
        world.serverAheadMs = serverAheadMs
        const turnoverMs = START_MS + serverAheadMs + 90 * MINUTE_MS
        world.paidThroughMs = turnoverMs
        world.answer = () => {
          if (Date.now() + serverAheadMs >= turnoverMs)
            world.paidThroughMs = turnoverMs + 30 * DAY_MS
          return world.accept()
        }
        const app = await world.open()

        await run(89 * MINUTE_MS)
        expect(world.refresh, label).toHaveBeenCalledTimes(1)
        await run(2 * MINUTE_MS)
        expect(world.refresh).toHaveBeenCalledTimes(2)

        await run(DAY_MS)
        expect(world.reloads).toBe(0)
        expect(world.isPlusAddonLoaded).toBe(true)
        app.scheduler.dispose()
      },
    )

    it('não estende o prazo de quem ficou sem rede com o relógio atrasado', async () => {
      const world = new LicenseWorld()
      world.serverAheadMs = 5 * HOUR_MS
      world.paidThroughMs = START_MS + 6 * HOUR_MS
      const app = await world.open()
      world.answer = offline

      await run(HOUR_MS + 52 * MINUTE_MS)

      expect(world.reloads).toBe(1)
      expect(world.isPlusAddonLoaded).toBe(false)
      app.scheduler.dispose()
    })

    it('ativar de novo com o relógio atrasado não descarrega os addons', async () => {
      const world = new LicenseWorld()
      const app = await world.open()
      world.serverAheadMs = 2 * MINUTE_MS

      const response = await app.activate()
      await run(5 * MINUTE_MS)

      expect(response.data?.state).toBe('active')
      expect(world.reloads).toBe(0)
      expect(world.isPlusAddonLoaded).toBe(true)
      app.scheduler.dispose()
    })
  })

  describe('conexão instável logo depois do vencimento', () => {
    it('os avisos de rede não gastam as repetições curtas', async () => {
      const world = new LicenseWorld()
      world.paidThroughMs = START_MS + 50 * MINUTE_MS
      const app = await world.open()
      world.answer = offline
      await run(50 * MINUTE_MS)

      for (let signal = 0; signal < 6; signal += 1) {
        await run(5_000)
        app.restoreNetwork()
      }

      await run(50 * MINUTE_MS)
      expect(world.reloads).toBe(0)
      expect(world.isPlusAddonLoaded).toBe(true)

      await run(3 * MINUTE_MS)
      expect(world.reloads).toBe(1)
      expect(world.isPlusAddonLoaded).toBe(false)
      app.scheduler.dispose()
    })

    it('o aviso de rede ainda renova sem esperar a próxima repetição', async () => {
      const world = new LicenseWorld()
      world.paidThroughMs = START_MS + 50 * MINUTE_MS
      const app = await world.open()
      world.answer = offline
      await run(60 * MINUTE_MS)

      world.paidThroughMs = START_MS + 20 * DAY_MS
      world.answer = () => world.accept()
      app.restoreNetwork()
      await run(0)

      const status = await app.service.getStatus()
      expect(status.success.state).toBe('active')
      expect(world.reloads).toBe(0)
      app.scheduler.dispose()
    })
  })

  describe('addon carregado depois de voltar o relógio sem rede', () => {
    it.each(['PLUS_EXPIRED', 'PLUS_REVOKED'])(
      'descarrega uma vez quando o servidor responde %s',
      async (code) => {
        const world = new LicenseWorld()
        world.paidThroughMs = START_MS + HOUR_MS
        const app = await world.open()
        world.answer = offline
        await run(3 * HOUR_MS)
        expect(world.isPlusAddonLoaded).toBe(false)
        world.reloads = 0

        vi.setSystemTime(START_MS + MINUTE_MS)
        await app.loadAddon()
        expect(world.isPlusAddonLoaded).toBe(true)

        world.answer = () => refuse(code)
        app.restoreNetwork()
        await run(DAY_MS)

        expect(world.reloads).toBe(1)
        expect(world.isPlusAddonLoaded).toBe(false)
        app.scheduler.dispose()
      },
    )
  })

  describe('falha do cofre', () => {
    it('recarrega o addon recusado quando o cofre volta e a pessoa sincroniza', async () => {
      const world = new LicenseWorld()
      const first = await world.open()
      first.scheduler.dispose()
      world.isVaultReadable = false
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const app = await world.open()
      expect(world.isPlusAddonLoaded).toBe(false)

      world.isVaultReadable = true
      await app.sync()
      await run(0)

      expect(world.reloads).toBe(1)
      expect(world.isPlusAddonLoaded).toBe(true)
      warn.mockRestore()
      app.scheduler.dispose()
    })

    it.each(['PLUS_REVOKED', 'PLUS_REQUIRED', 'DEVICE_DEACTIVATED'])(
      'encerra o Plus em %s mesmo quando o cofre não apaga a chave',
      async (code) => {
        const world = new LicenseWorld()
        const app = await world.open()
        world.isVaultErasable = false
        world.answer = () => refuse(code)
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

        await app.scheduler.evaluate()
        await run(DAY_MS)

        const status = await app.service.getStatus()
        expect(status.success.isPlusActive).toBe(false)
        expect(world.reloads).toBe(1)
        expect(world.isPlusAddonLoaded).toBe(false)
        warn.mockRestore()
        app.scheduler.dispose()
      },
    )

    it.each(['PLUS_REVOKED', 'PLUS_REQUIRED', 'DEVICE_DEACTIVATED'])(
      'encerra o Plus ao sincronizar em %s mesmo quando o cofre não apaga a chave',
      async (code) => {
        const world = new LicenseWorld()
        const app = await world.open()
        world.isVaultErasable = false
        world.answer = () => refuse(code)

        await app.sync()
        await run(0)

        const status = await app.service.getStatus()
        expect(status.success.isPlusActive).toBe(false)
        expect(world.reloads).toBe(1)
        expect(world.isPlusAddonLoaded).toBe(false)
        app.scheduler.dispose()
      },
    )
  })

  describe('Sincronizar', () => {
    it('mantém os addons durante as repetições curtas', async () => {
      const world = new LicenseWorld()
      world.paidThroughMs = START_MS + 10 * MINUTE_MS
      const app = await world.open()
      world.answer = () => refuse('PLUS_EXPIRED')
      await run(12 * MINUTE_MS)

      const response = await app.sync()

      expect(response.data?.state).toBe('expired')
      expect(world.reloads).toBe(0)
      expect(world.isPlusAddonLoaded).toBe(true)
      app.scheduler.dispose()
    })

    it.each(['PLUS_REVOKED', 'PLUS_REQUIRED', 'DEVICE_DEACTIVATED'])(
      'descarrega na hora quando o servidor responde %s',
      async (code) => {
        const world = new LicenseWorld()
        const app = await world.open()
        world.answer = () => refuse(code)

        await app.sync()
        await run(0)

        expect(world.reloads).toBe(1)
        expect(world.isPlusAddonLoaded).toBe(false)
        app.scheduler.dispose()
      },
    )

    it('recarrega só quando a renovação libera um addon recusado', async () => {
      const world = new LicenseWorld()
      const app = await world.open()
      await app.sync()
      expect(world.reloads).toBe(0)

      world.isPlusAddonBlocked = true
      await app.sync()
      expect(world.reloads).toBe(1)
      app.scheduler.dispose()
    })
  })

  it('não recarrega addons quando o Plus volta e nenhum tinha sido recusado', async () => {
    const world = new LicenseWorld()
    world.paidThroughMs = START_MS + MINUTE_MS
    world.answer = offline
    const first = await world.open()
    first.scheduler.dispose()
    vi.setSystemTime(START_MS + HOUR_MS)
    const app = await world.open()
    world.isPlusAddonBlocked = false

    world.paidThroughMs = START_MS + 20 * DAY_MS
    world.answer = () => world.accept()
    await run(MINUTE_MS)

    expect(app.sendStatus.mock.lastCall?.at(0)?.state).toBe('active')
    expect(world.reloads).toBe(0)
    app.scheduler.dispose()
  })
})
