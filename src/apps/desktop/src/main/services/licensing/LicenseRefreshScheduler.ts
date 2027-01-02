import type {
  ILicensingFacade,
  LicensingStatusDTO,
} from '@rastrokit/application'
import {
  AppError,
  Either,
  getLicenseRefreshMessage,
} from '@rastrokit/shared/helpers'

import type { ILicenseNotifier } from './LicenseNotifier'
import { hasElapsed, type LicenseRenewalGrace } from './LicenseRenewalGrace'
import type { LicenseStatusPublisher } from './LicenseStatusPublisher'

export interface ILicenseRefreshSignals {
  /** Chama o handler quando a pessoa volta ao computador. */
  subscribeSystemActive(handler: () => void): () => void
  /** Chama o handler quando o computador passa a ter rede. */
  subscribeNetworkAvailable(handler: () => void): () => void
}

export interface LicenseRefreshSchedulerConfig {
  refreshIntervalMs: number
  /** Intervalo mínimo entre uma resposta do servidor e a próxima renovação por evento. */
  minReturnRefreshGapMs: number
  /** Intervalo da verificação local do prazo e do relógio, que não usa a rede. */
  localCheckIntervalMs: number
}

function hasServerAnswer(status: LicensingStatusDTO): boolean {
  return (
    status.lastRefreshOutcome !== 'offline' &&
    status.lastRefreshOutcome !== 'unavailable'
  )
}

/**
 * Renova a licença enquanto o app está aberto: em intervalos regulares, logo
 * depois do vencimento, quando a pessoa volta ao computador e quando a rede
 * fica disponível.
 */
export class LicenseRefreshScheduler {
  private timer: NodeJS.Timeout | null = null
  private localCheckTimer: NodeJS.Timeout | null = null
  private unsubscribeSignals: Array<() => void> = []
  private lastServerAnswerAtMs: number | null = null
  private refreshInProgress: Promise<
    Either<AppError, LicensingStatusDTO>
  > | null = null
  private isDisposed = false

  constructor(
    private readonly licensingFacade: ILicensingFacade,
    private readonly statusPublisher: LicenseStatusPublisher,
    private readonly renewalGrace: LicenseRenewalGrace,
    private readonly refreshSignals: ILicenseRefreshSignals,
    private readonly notifier: ILicenseNotifier,
    private readonly now: () => number,
    private readonly config: LicenseRefreshSchedulerConfig,
  ) {}

  start(): void {
    if (this.timer !== null) return

    this.isDisposed = false
    this.unsubscribeSignals = [
      this.refreshSignals.subscribeSystemActive(() => this.evaluateIfDue()),
      this.refreshSignals.subscribeNetworkAvailable(() =>
        this.evaluateAfterCurrentAttempt(),
      ),
    ]
    this.timer = setInterval(() => {
      void this.evaluate()
    }, this.config.refreshIntervalMs)
    this.localCheckTimer = setInterval(() => {
      void this.checkLocally()
    }, this.config.localCheckIntervalMs)
  }

  evaluate(): Promise<Either<AppError, LicensingStatusDTO>> {
    if (this.refreshInProgress !== null) return this.refreshInProgress

    const refresh = this.refresh().finally(() => {
      this.refreshInProgress = null
    })
    this.refreshInProgress = refresh
    return refresh
  }

  dispose(): void {
    this.isDisposed = true

    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }

    if (this.localCheckTimer !== null) {
      clearInterval(this.localCheckTimer)
      this.localCheckTimer = null
    }

    for (const unsubscribe of this.unsubscribeSignals) unsubscribe()
    this.unsubscribeSignals = []
  }

  private evaluateIfDue(): void {
    if (this.isDisposed) return
    if (
      this.lastServerAnswerAtMs !== null &&
      !hasElapsed(
        this.lastServerAnswerAtMs,
        this.config.minReturnRefreshGapMs,
        this.now(),
      )
    )
      return

    void this.evaluate()
  }

  /**
   * O servidor só estende o prazo na virada do ciclo, e por isso a renovação
   * acontece logo depois do vencimento, e não antes. Com o relógio incorreto, a
   * autorização já salva pode ter passado a valer, sem nova consulta.
   */
  private async checkLocally(): Promise<void> {
    if (this.refreshInProgress !== null) return

    if (this.statusPublisher.getObservedStatus()?.state === 'clock_invalid')
      await this.publishStoredStatus()
    if (this.isDisposed) return
    if (this.refreshInProgress !== null) return
    if (
      !this.renewalGrace.isAttemptDue(this.statusPublisher.getObservedStatus())
    )
      return

    void this.evaluate()
  }

  /** A tentativa em andamento pode ter começado antes de a rede voltar. */
  private evaluateAfterCurrentAttempt(): void {
    if (this.refreshInProgress === null) {
      this.evaluateIfDue()
      return
    }

    const evaluateAgain = () => this.evaluateIfDue()
    void this.refreshInProgress.then(evaluateAgain, evaluateAgain)
  }

  private async refresh(): Promise<Either<AppError, LicensingStatusDTO>> {
    await this.recordInitialStatus()
    this.renewalGrace.registerAttempt(this.statusPublisher.getObservedStatus())
    const refreshed = await this.licensingFacade.refreshLicense()
    if (this.isDisposed) return refreshed
    if (refreshed.isFailure()) {
      console.warn(
        '[Licensing] Renovação pendente:',
        refreshed.failure.messageKey,
      )
      await this.publishStoredStatus()
      return refreshed
    }

    if (hasServerAnswer(refreshed.success))
      this.lastServerAnswerAtMs = this.now()

    this.notifyKeyRemoval(refreshed.success)
    this.statusPublisher.publish(refreshed.success)
    return refreshed
  }

  /** Os addons da abertura foram carregados conforme o estado salvo. */
  private async recordInitialStatus(): Promise<void> {
    if (this.statusPublisher.getObservedStatus() !== null) return

    const stored = await this.readStoredStatus()
    if (stored === null) return
    if (this.statusPublisher.getObservedStatus() !== null) return

    this.statusPublisher.recordInitial(stored)
  }

  private async readStoredStatus(): Promise<LicensingStatusDTO | null> {
    const stored = await this.licensingFacade.getStatus()
    if (stored.isFailure()) return null

    return stored.success
  }

  /** O estado salvo muda com o passar do tempo, mesmo sem uma renovação. */
  private async publishStoredStatus(): Promise<void> {
    const observed = this.statusPublisher.getObservedStatus()
    const stored = await this.readStoredStatus()
    if (this.isDisposed) return
    if (stored === null) return
    if (this.statusPublisher.getObservedStatus() !== observed) return

    this.statusPublisher.publish(stored)
  }

  private notifyKeyRemoval(next: LicensingStatusDTO): void {
    const previous = this.statusPublisher.getObservedStatus()
    if (previous === null || previous.licenseKeyMasked === undefined) return
    if (next.licenseKeyMasked !== undefined) return
    if (next.lastRefreshOutcome === undefined) return

    this.notifier.showToast(
      'warning',
      getLicenseRefreshMessage(next.lastRefreshOutcome),
      'Licença do Rastro Plus removida',
    )
  }
}
