import type { LicensingStatusDTO } from '@rastrokit/application'

import { decideAddonReload } from './decideAddonReload'
import type { LicenseRenewalGrace } from './LicenseRenewalGrace'

export interface ILicenseStatusBroadcast {
  /** Entrega o novo estado da licença às janelas abertas. */
  sendStatus(status: LicensingStatusDTO): void
  /** Pede a recarga dos addons, que confere o acesso ao Plus de cada um. */
  notifyAccessChanged(): void
}

export interface ILicensedAddons {
  /** Informa se algum addon deixou de carregar por causa da licença. */
  hasAddonBlockedByLicense(): boolean
  /** Informa se algum addon que depende do Plus está carregado. */
  hasLoadedLicensedAddon(): boolean
}

function isSameStatus(
  previous: LicensingStatusDTO,
  next: LicensingStatusDTO,
): boolean {
  return (
    previous.state === next.state &&
    previous.isPlusActive === next.isPlusActive &&
    previous.licenseKeyMasked === next.licenseKeyMasked &&
    previous.currentPeriodEnd === next.currentPeriodEnd &&
    previous.offlineVerifyUntil === next.offlineVerifyUntil &&
    previous.lastRefreshOutcome === next.lastRefreshOutcome
  )
}

/**
 * Guarda o último estado observado da licença e só avisa quando ele muda.
 *
 * A decisão sobre os addons parte do que está carregado, e não do último estado
 * publicado, porque um addon pode ser carregado entre duas renovações.
 */
export class LicenseStatusPublisher {
  private lastStatus: LicensingStatusDTO | null = null

  constructor(
    private readonly broadcast: ILicenseStatusBroadcast,
    private readonly licensedAddons: ILicensedAddons,
    private readonly renewalGrace: LicenseRenewalGrace,
  ) {}

  getObservedStatus(): LicensingStatusDTO | null {
    return this.lastStatus
  }

  /** Registra o estado salvo com que os addons da abertura são carregados. */
  recordInitial(status: LicensingStatusDTO): void {
    this.renewalGrace.observe(status)
    this.lastStatus = status
  }

  /** Atualiza a tela e, quando a regra pede, recarrega os addons. */
  publish(status: LicensingStatusDTO): void {
    this.renewalGrace.observe(status)
    const decision = decideAddonReload({
      status,
      hasLoadedAddon: this.licensedAddons.hasLoadedLicensedAddon(),
      hasBlockedAddon: this.licensedAddons.hasAddonBlockedByLicense(),
      isWaiting: this.renewalGrace.isWaiting(status),
    })
    const hasChanged =
      this.lastStatus === null || !isSameStatus(this.lastStatus, status)
    this.lastStatus = status

    if (hasChanged || decision !== 'keep') this.broadcast.sendStatus(status)
    if (decision !== 'keep') this.broadcast.notifyAccessChanged()
  }
}
