import type {
  ILicensingFacade,
  LicenseActivationPreviewDTO,
} from '@rastrokit/application'
import {
  getLicenseActivationFailureMessage,
  getLicenseStateMessage,
} from '@rastrokit/shared/helpers'

import type { ILicenseNotifier } from './LicenseNotifier'
import type { LicenseStatusPublisher } from './LicenseStatusPublisher'

export interface ILicenseActivationPrompt {
  confirm(preview: LicenseActivationPreviewDTO): Promise<boolean>
}

/**
 * Ativa a chave recebida por link externo. Qualquer site pode abrir esse link,
 * então a pessoa confirma antes de o app falar com a API ou trocar a licença.
 */
export class LicenseActivationLinkService {
  private activationInProgress: Promise<void> | null = null

  constructor(
    private readonly licensingFacade: ILicensingFacade,
    private readonly prompt: ILicenseActivationPrompt,
    private readonly statusPublisher: LicenseStatusPublisher,
    private readonly notifier: ILicenseNotifier,
  ) {}

  /** Ignora novos links enquanto um pedido ainda espera resposta. */
  handle(licenseKey: string): Promise<void> {
    if (this.activationInProgress !== null) return this.activationInProgress

    const activation = this.activate(licenseKey).finally(() => {
      this.activationInProgress = null
    })
    this.activationInProgress = activation
    return activation
  }

  private async activate(licenseKey: string): Promise<void> {
    const preview = await this.licensingFacade.previewActivation(licenseKey)
    if (preview.isFailure()) {
      this.notifier.showToast(
        'error',
        `A licença salva não pôde ser lida: ${preview.failure.messageKey}`,
        'Falha na ativação do Plus',
      )
      return
    }

    if (preview.success.kind !== 'same_license') {
      const isConfirmed = await this.prompt.confirm(preview.success)
      if (!isConfirmed) return
    }

    const activated = await this.licensingFacade.activateLicense(licenseKey)
    if (activated.isFailure()) {
      this.notifier.showToast(
        'error',
        getLicenseActivationFailureMessage(
          activated.failure.reason,
          activated.failure.messageKey,
        ),
        'Falha na ativação do Plus',
      )
      return
    }

    this.statusPublisher.publish(activated.success)
    if (!activated.success.isPlusActive) {
      this.notifier.showToast(
        'warning',
        getLicenseStateMessage(activated.success.state),
        'Chave salva, mas o Plus não está ativo',
      )
      return
    }

    this.notifier.showToast(
      'success',
      'Sua assinatura Rastro Plus foi ativada neste dispositivo!',
      'Rastro Plus Ativado',
    )
  }
}
