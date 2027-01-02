import type {
  ILicensingFacade,
  LicensingStatusDTO,
} from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { LicenseRefreshScheduler } from './LicenseRefreshScheduler'
import { LicenseRenewalGrace } from './LicenseRenewalGrace'
import { LicenseStatusPublisher } from './LicenseStatusPublisher'

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const active: LicensingStatusDTO = {
  state: 'active',
  tier: 'plus',
  isPlusActive: true,
  licenseKeyMasked: 'rastro_-****-****-1234',
  entitlements: ['plus_addons'],
}
const expired: LicensingStatusDTO = {
  state: 'expired',
  tier: 'free',
  isPlusActive: false,
  licenseKeyMasked: 'rastro_-****-****-1234',
  entitlements: [],
}
const inactive: LicensingStatusDTO = {
  state: 'inactive',
  tier: 'free',
  isPlusActive: false,
  entitlements: [],
}

function createScheduler(initial: LicensingStatusDTO) {
  let currentMs = 1_000_000
  let notifyReturn: () => void = () => {}
  let notifyNetworkAvailable: () => void = () => {}
  const unsubscribe = vi.fn()
  const getStatus = vi.fn<ILicensingFacade['getStatus']>(async () =>
    Either.success(initial),
  )
  const refreshLicense = vi.fn<ILicensingFacade['refreshLicense']>(async () =>
    Either.success(initial),
  )
  const facade = {
    getStatus,
    refreshLicense,
  } as unknown as ILicensingFacade
  let isAddonLoaded = true
  const broadcast = {
    sendStatus: vi.fn(),
    notifyAccessChanged: vi.fn(() => {
      isAddonLoaded = false
    }),
  }
  const hasAddonBlockedByLicense = vi.fn(() => false)
  const renewalGrace = new LicenseRenewalGrace(() => currentMs, {
    expiredRetryDelaysMs: [
      MINUTE_MS,
      5 * MINUTE_MS,
      15 * MINUTE_MS,
      30 * MINUTE_MS,
    ],
  })
  const publisher = new LicenseStatusPublisher(
    broadcast,
    { hasAddonBlockedByLicense, hasLoadedLicensedAddon: () => isAddonLoaded },
    renewalGrace,
  )
  const showToast = vi.fn()
  const scheduler = new LicenseRefreshScheduler(
    facade,
    publisher,
    renewalGrace,
    {
      subscribeSystemActive: (handler) => {
        notifyReturn = handler
        return unsubscribe
      },
      subscribeNetworkAvailable: (handler) => {
        notifyNetworkAvailable = handler
        return unsubscribe
      },
    },
    { showToast },
    () => currentMs,
    {
      refreshIntervalMs: 4 * HOUR_MS,
      minReturnRefreshGapMs: HOUR_MS,
      localCheckIntervalMs: MINUTE_MS,
    },
  )
  return {
    scheduler,
    publisher,
    broadcast,
    hasAddonBlockedByLicense,
    getStatus,
    refreshLicense,
    showToast,
    unsubscribe,
    returnToComputer: () => notifyReturn(),
    restoreNetwork: () => notifyNetworkAvailable(),
    advanceClock: (ms: number) => {
      currentMs += ms
    },
    /** Anda com o relógio e com os intervalos, um minuto por vez. */
    runMinutes: async (minutes: number) => {
      for (let minute = 0; minute < minutes; minute += 1) {
        currentMs += MINUTE_MS
        await vi.advanceTimersByTimeAsync(MINUTE_MS)
      }
    },
    deadlineIn: (ms: number) => new Date(currentMs + ms).toISOString(),
  }
}

describe('LicenseRefreshScheduler', () => {
  afterEach(() => vi.useRealTimers())

  it('avisa a tela e recarrega os addons quando a renovação da abertura libera o Plus', async () => {
    const context = createScheduler(expired)
    context.hasAddonBlockedByLicense.mockReturnValue(true)
    context.refreshLicense.mockResolvedValue(Either.success(active))

    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledWith(active)
    expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
  })

  it('não emite eventos enquanto o estado continua igual', async () => {
    const context = createScheduler(active)

    await context.scheduler.evaluate()
    await context.scheduler.evaluate()

    expect(context.refreshLicense).toHaveBeenCalledTimes(2)
    expect(context.broadcast.sendStatus).not.toHaveBeenCalled()
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('mostra uma vez o prazo que venceu sem conexão e espera as repetições', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    const expiredOffline: LicensingStatusDTO = {
      ...expired,
      lastRefreshOutcome: 'offline',
    }
    context.getStatus.mockResolvedValue(Either.success(expiredOffline))
    context.refreshLicense.mockResolvedValue(Either.success(expiredOffline))

    await context.scheduler.evaluate()
    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledTimes(1)
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('não recarrega os addons quando muda só a validade', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.refreshLicense.mockResolvedValue(
      Either.success({
        ...active,
        currentPeriodEnd: '2027-02-01T00:00:00.000Z',
      }),
    )

    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledTimes(1)
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('não repete o aviso de um estado que a tela já aplicou', async () => {
    const context = createScheduler(expired)
    await context.scheduler.evaluate()
    context.publisher.publish(active)
    context.getStatus.mockResolvedValue(Either.success(active))
    context.refreshLicense.mockResolvedValue(Either.success(active))

    await context.scheduler.evaluate()

    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('mantém o último estado quando o cofre falha', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.refreshLicense.mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_LEITURA_CACHE_FALHOU')),
    )

    const result = await context.scheduler.evaluate()

    expect(result.isFailure()).toBe(true)
    expect(context.broadcast.sendStatus).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('recarrega os addons quando um deles foi bloqueado entre duas renovações', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.getStatus.mockResolvedValue(Either.success(expired))
    context.hasAddonBlockedByLicense.mockReturnValue(true)

    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledWith(active)
    expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
  })

  it('mostra uma vez o prazo salvo que venceu e o servidor confirma', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.getStatus.mockResolvedValue(Either.success(expired))
    context.refreshLicense.mockResolvedValue(
      Either.success({ ...expired, lastRefreshOutcome: 'expired' }),
    )

    await context.scheduler.evaluate()
    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledTimes(1)
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  it('renova em até um minuto depois do vencimento, sem consultar o servidor antes', async () => {
    vi.useFakeTimers()
    const context = createScheduler(active)
    const current: LicensingStatusDTO = {
      ...active,
      offlineVerifyUntil: context.deadlineIn(HOUR_MS),
    }
    context.getStatus.mockResolvedValue(Either.success(current))
    context.refreshLicense.mockResolvedValue(Either.success(current))
    context.scheduler.start()
    await context.scheduler.evaluate()
    context.getStatus.mockClear()

    await context.runMinutes(59)
    expect(context.refreshLicense).toHaveBeenCalledTimes(1)
    expect(context.getStatus).not.toHaveBeenCalled()

    context.refreshLicense.mockResolvedValue(
      Either.success({
        ...active,
        offlineVerifyUntil: context.deadlineIn(168 * HOUR_MS),
      }),
    )
    await context.runMinutes(1)
    expect(context.refreshLicense).toHaveBeenCalledTimes(2)

    await context.runMinutes(60)
    expect(context.refreshLicense).toHaveBeenCalledTimes(2)
    context.scheduler.dispose()
  })

  it('atualiza a tela sem recarregar os addons quando a renovação chega no prazo', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.getStatus.mockResolvedValue(Either.success(expired))
    const renewed: LicensingStatusDTO = {
      ...active,
      offlineVerifyUntil: context.deadlineIn(168 * HOUR_MS),
    }
    context.refreshLicense.mockResolvedValue(Either.success(renewed))

    await context.scheduler.evaluate()

    expect(context.broadcast.sendStatus).toHaveBeenCalledWith(renewed)
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
  })

  describe('logo depois do vencimento', () => {
    /** O app está aberto com o Plus ativo, e o prazo vence em um minuto. */
    async function createOverdueScheduler() {
      vi.useFakeTimers()
      const context = createScheduler(active)
      const offlineVerifyUntil = context.deadlineIn(MINUTE_MS)
      context.refreshLicense.mockResolvedValue(
        Either.success({ ...active, offlineVerifyUntil }),
      )
      context.scheduler.start()
      await context.scheduler.evaluate()
      const overdue: LicensingStatusDTO = {
        ...expired,
        offlineVerifyUntil,
        lastRefreshOutcome: 'expired',
      }
      const respondWith = (status: LicensingStatusDTO) => {
        context.getStatus.mockResolvedValue(Either.success(status))
        context.refreshLicense.mockResolvedValue(Either.success(status))
      }
      context.broadcast.sendStatus.mockClear()
      context.broadcast.notifyAccessChanged.mockClear()
      return {
        ...context,
        overdue,
        respondWith,
        renewed: (): LicensingStatusDTO => ({
          ...active,
          offlineVerifyUntil: context.deadlineIn(168 * HOUR_MS),
          lastRefreshOutcome: 'renewed',
        }),
      }
    }

    it.each([
      ['expired', 'expired'],
      ['expired', 'offline'],
      ['expired', 'unavailable'],
      ['clock_invalid', 'renewed'],
    ] as const)(
      'mantém os addons carregados quando %s (%s) volta a ativo na repetição',
      async (state, lastRefreshOutcome) => {
        const context = await createOverdueScheduler()
        const pending = { ...context.overdue, state, lastRefreshOutcome }
        context.respondWith(pending)
        await context.runMinutes(1)
        expect(context.broadcast.sendStatus).toHaveBeenLastCalledWith(pending)

        const renewed = context.renewed()
        context.refreshLicense.mockResolvedValue(Either.success(renewed))
        await context.runMinutes(1)

        expect(context.broadcast.sendStatus).toHaveBeenLastCalledWith(renewed)
        expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
        context.scheduler.dispose()
      },
    )

    it('descarrega os addons uma vez quando a última repetição ainda volta vencida', async () => {
      const context = await createOverdueScheduler()
      context.respondWith(context.overdue)

      await context.runMinutes(51)
      expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()

      await context.runMinutes(1)
      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)

      await context.runMinutes(300)
      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
      context.hasAddonBlockedByLicense.mockReturnValue(true)

      context.refreshLicense.mockResolvedValue(
        Either.success(context.renewed()),
      )
      await context.scheduler.evaluate()
      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(2)
      context.scheduler.dispose()
    })

    it('recarrega o addon bloqueado durante as repetições', async () => {
      const context = await createOverdueScheduler()
      context.respondWith(context.overdue)
      await context.runMinutes(1)
      context.hasAddonBlockedByLicense.mockReturnValue(true)

      context.refreshLicense.mockResolvedValue(
        Either.success(context.renewed()),
      )
      await context.runMinutes(1)

      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
      context.scheduler.dispose()
    })

    it.each(['revoked', 'key_not_recognized', 'device_removed'] as const)(
      'descarrega os addons na hora quando o servidor responde %s',
      async (lastRefreshOutcome) => {
        const context = await createOverdueScheduler()
        context.respondWith(context.overdue)
        await context.runMinutes(1)

        context.respondWith({ ...inactive, lastRefreshOutcome })
        await context.runMinutes(1)

        expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
        context.scheduler.dispose()
      },
    )

    it('descarrega os addons na hora quando a autorização salva não vale mais', async () => {
      const context = await createOverdueScheduler()
      context.respondWith({ ...context.overdue, state: 'revoked' })

      await context.runMinutes(1)

      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1)
      context.scheduler.dispose()
    })
  })

  it('limita as repetições enquanto a licença continua vencida', async () => {
    vi.useFakeTimers()
    const context = createScheduler(active)
    const offlineVerifyUntil = context.deadlineIn(MINUTE_MS)
    context.refreshLicense.mockResolvedValue(
      Either.success({ ...active, offlineVerifyUntil }),
    )
    context.scheduler.start()
    await context.scheduler.evaluate()
    context.refreshLicense.mockClear()
    const overdue: LicensingStatusDTO = {
      ...expired,
      offlineVerifyUntil,
      lastRefreshOutcome: 'expired',
    }
    context.getStatus.mockResolvedValue(Either.success(overdue))
    context.refreshLicense.mockResolvedValue(Either.success(overdue))

    const callsAfter: number[] = []
    for (const minutes of [1, 1, 4, 1, 15, 30, 180]) {
      await context.runMinutes(minutes)
      callsAfter.push(context.refreshLicense.mock.calls.length)
    }
    expect(callsAfter).toEqual([1, 2, 2, 3, 4, 5, 5])

    await context.runMinutes(8)
    expect(context.refreshLicense).toHaveBeenCalledTimes(6)
    context.scheduler.dispose()
  })

  it('renova no intervalo configurado e para depois de dispose', async () => {
    vi.useFakeTimers()
    const context = createScheduler(active)
    context.scheduler.start()
    context.scheduler.start()

    await vi.advanceTimersByTimeAsync(4 * HOUR_MS)
    expect(context.refreshLicense).toHaveBeenCalledTimes(1)

    context.scheduler.dispose()
    await vi.advanceTimersByTimeAsync(8 * HOUR_MS)
    expect(context.refreshLicense).toHaveBeenCalledTimes(1)
    expect(context.unsubscribe).toHaveBeenCalledTimes(2)
  })

  it('renova na volta ao computador respeitando o intervalo mínimo', async () => {
    const context = createScheduler(active)
    context.scheduler.start()
    await context.scheduler.evaluate()

    context.advanceClock(HOUR_MS - 1)
    context.returnToComputer()
    expect(context.refreshLicense).toHaveBeenCalledTimes(1)

    context.advanceClock(1)
    context.returnToComputer()
    await context.scheduler.evaluate()
    expect(context.refreshLicense).toHaveBeenCalledTimes(2)
    context.scheduler.dispose()
  })

  it('renova na volta ao computador quando o relógio foi atrasado', async () => {
    const context = createScheduler(active)
    context.scheduler.start()
    await context.scheduler.evaluate()

    context.advanceClock(-5 * HOUR_MS)
    context.returnToComputer()

    await vi.waitFor(() =>
      expect(context.refreshLicense).toHaveBeenCalledTimes(2),
    )
    context.scheduler.dispose()
  })

  it.each(['offline', 'unavailable'] as const)(
    'tenta de novo na volta ao computador quando a renovação ficou em %s',
    async (lastRefreshOutcome) => {
      const context = createScheduler(active)
      context.refreshLicense.mockResolvedValue(
        Either.success({ ...active, lastRefreshOutcome }),
      )
      context.scheduler.start()
      await context.scheduler.evaluate()

      context.returnToComputer()

      await vi.waitFor(() =>
        expect(context.refreshLicense).toHaveBeenCalledTimes(2),
      )
      context.scheduler.dispose()
    },
  )

  it('renova quando a rede volta depois de uma tentativa sem conexão', async () => {
    const context = createScheduler(expired)
    context.hasAddonBlockedByLicense.mockReturnValueOnce(false)
    context.hasAddonBlockedByLicense.mockReturnValueOnce(true)
    context.refreshLicense.mockResolvedValueOnce(
      Either.success({ ...expired, lastRefreshOutcome: 'offline' }),
    )
    context.scheduler.start()
    await context.scheduler.evaluate()
    context.refreshLicense.mockResolvedValue(
      Either.success({ ...active, lastRefreshOutcome: 'renewed' }),
    )

    context.restoreNetwork()
    await vi.waitFor(() =>
      expect(context.broadcast.notifyAccessChanged).toHaveBeenCalledTimes(1),
    )
    context.restoreNetwork()

    expect(context.refreshLicense).toHaveBeenCalledTimes(2)
    context.scheduler.dispose()
  })

  it('repete a tentativa quando a rede volta com a renovação em andamento', async () => {
    const context = createScheduler(active)
    let finishOfflineAttempt: () => void = () => {}
    context.refreshLicense.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishOfflineAttempt = () =>
            resolve(
              Either.success({ ...active, lastRefreshOutcome: 'offline' }),
            )
        }),
    )
    context.scheduler.start()
    const offlineAttempt = context.scheduler.evaluate()
    await vi.waitFor(() =>
      expect(context.refreshLicense).toHaveBeenCalledTimes(1),
    )

    context.restoreNetwork()
    finishOfflineAttempt()
    await offlineAttempt

    await vi.waitFor(() =>
      expect(context.refreshLicense).toHaveBeenCalledTimes(2),
    )
    context.scheduler.dispose()
  })

  it('detecta o vencimento mesmo quando a renovação falha', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    context.refreshLicense.mockResolvedValue(
      Either.failure(AppError.Internal('LICENCA_COFRE_GRAVACAO_CACHE_FALHOU')),
    )
    context.getStatus.mockResolvedValue(Either.success(expired))

    const result = await context.scheduler.evaluate()

    expect(result.isFailure()).toBe(true)
    expect(context.broadcast.sendStatus).toHaveBeenCalledWith(expired)
    expect(context.broadcast.notifyAccessChanged).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('avisa uma vez quando a renovação automática remove a chave', async () => {
    const context = createScheduler(active)
    context.refreshLicense.mockResolvedValue(
      Either.success({ ...inactive, lastRefreshOutcome: 'device_removed' }),
    )

    await context.scheduler.evaluate()
    await context.scheduler.evaluate()

    expect(context.showToast).toHaveBeenCalledTimes(1)
    expect(context.showToast).toHaveBeenCalledWith(
      'warning',
      expect.stringContaining('até 2 dispositivos'),
      expect.any(String),
    )
  })

  it('não repete o aviso da remoção que a pessoa viu ao sincronizar', async () => {
    const context = createScheduler(active)
    await context.scheduler.evaluate()
    const removed: LicensingStatusDTO = {
      ...inactive,
      lastRefreshOutcome: 'revoked',
    }
    context.publisher.publish(removed)
    context.refreshLicense.mockResolvedValue(Either.success(removed))

    await context.scheduler.evaluate()

    expect(context.showToast).not.toHaveBeenCalled()
  })
})
