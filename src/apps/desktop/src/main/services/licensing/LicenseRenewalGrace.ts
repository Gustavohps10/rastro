import type { LicensingStatusDTO } from '@rastrokit/application'

export interface LicenseRenewalGraceConfig {
  /**
   * Espera antes de cada repetição enquanto a licença continua vencida. Depois
   * da última, vale de novo o intervalo regular.
   */
  expiredRetryDelaysMs: readonly number[]
}

/** O servidor pode encerrar a licença antes do prazo do relógio local. */
function isPastDeadline(status: LicensingStatusDTO, nowMs: number): boolean {
  if (status.licenseKeyMasked === undefined) return false
  if (status.state === 'expired') return true
  if (status.lastRefreshOutcome === 'expired') return true
  if (status.offlineVerifyUntil === undefined) return false

  return Date.parse(status.offlineVerifyUntil) <= nowMs
}

/** Um intervalo negativo indica que o relógio voltou, e a espera termina. */
export function hasElapsed(
  sinceMs: number,
  intervalMs: number,
  nowMs: number,
): boolean {
  const elapsedMs = nowMs - sinceMs
  return elapsedMs < 0 || elapsedMs >= intervalMs
}

/**
 * Controla as repetições logo depois do vencimento, período em que os addons
 * continuam carregados sem uma licença ativa.
 */
export class LicenseRenewalGrace {
  private expiredAttempts = 0
  private lastExpiredAttemptAtMs: number | null = null

  constructor(
    private readonly now: () => number,
    private readonly config: LicenseRenewalGraceConfig,
  ) {}

  /** Acompanha cada estado publicado para encerrar as repetições. */
  observe(status: LicensingStatusDTO): void {
    if (isPastDeadline(status, this.now())) return

    this.expiredAttempts = 0
    this.lastExpiredAttemptAtMs = null
  }

  /**
   * Só as tentativas previstas contam para o limite. As que partem da volta da
   * rede ou da pessoa consultam o servidor sem gastar uma repetição.
   */
  registerAttempt(observed: LicensingStatusDTO | null): void {
    if (!this.isAttemptDue(observed)) return

    this.expiredAttempts += 1
    this.lastExpiredAttemptAtMs = this.now()
  }

  isAttemptDue(observed: LicensingStatusDTO | null): boolean {
    const nowMs = this.now()
    if (observed === null) return false
    if (!isPastDeadline(observed, nowMs)) return false
    if (this.lastExpiredAttemptAtMs === null) return true

    const retryDelayMs = this.getNextRetryDelayMs()
    if (retryDelayMs === undefined) return false
    return hasElapsed(this.lastExpiredAttemptAtMs, retryDelayMs, nowMs)
  }

  /** Informa se os addons carregados devem esperar o estado se resolver. */
  isWaiting(status: LicensingStatusDTO): boolean {
    if (status.state !== 'expired' && status.state !== 'clock_invalid')
      return false

    if (!isPastDeadline(status, this.now())) return false
    if (this.lastExpiredAttemptAtMs === null) return true
    return this.getNextRetryDelayMs() !== undefined
  }

  private getNextRetryDelayMs(): number | undefined {
    return this.config.expiredRetryDelaysMs.at(this.expiredAttempts - 1)
  }
}
