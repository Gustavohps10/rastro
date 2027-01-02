import { ILicensingFacade, LicensingStatusDTO } from '@rastrokit/application'
import {
  AppError,
  createResponseViewModel,
  Either,
} from '@rastrokit/shared/helpers'
import { IRequest } from '@rastrokit/shared/transport'
import {
  LicenseActivationViewModel,
  LicensingStatusViewModel,
  ViewModel,
} from '@rastrokit/shared/view-models'
import { IpcMainInvokeEvent } from 'electron'

import type { LicenseStatusPublisher } from '@/main/services/licensing/LicenseStatusPublisher'

import { HandlerBase } from './HandlerBase'

export class LicensingHandler implements HandlerBase<LicensingHandler> {
  constructor(
    private readonly licensingFacade: ILicensingFacade,
    private readonly licenseStatusPublisher: LicenseStatusPublisher,
  ) {}

  async getStatus(): Promise<ViewModel<LicensingStatusViewModel>> {
    const result = await this.licensingFacade.getStatus()
    return createResponseViewModel(result)
  }

  async activate(
    event: IpcMainInvokeEvent,
    req: IRequest<{ licenseKey: string }>,
  ): Promise<LicenseActivationViewModel> {
    let licenseKey = ''
    if (event && req && req.body && req.body.licenseKey) {
      licenseKey = req.body.licenseKey
    }
    const result = await this.licensingFacade.activateLicense(licenseKey)
    const response = this.respondToStateChange(result)
    if (result.isSuccess()) return response

    return { ...response, activationFailureReason: result.failure.reason }
  }

  async refresh(): Promise<ViewModel<LicensingStatusViewModel>> {
    const result = await this.licensingFacade.refreshLicense()
    if (result.isFailure()) {
      const stored = await this.licensingFacade.getStatus()
      if (stored.isSuccess())
        this.licenseStatusPublisher.publish(stored.success)
    }

    return this.respondToStateChange(result)
  }

  async deactivate(): Promise<ViewModel<LicensingStatusViewModel>> {
    const result = await this.licensingFacade.deactivateLicense()
    return this.respondToStateChange(result)
  }

  /**
   * Passa pela mesma regra da renovação automática, que decide se os addons
   * continuam carregados, saem ou voltam.
   */
  private respondToStateChange(
    result: Either<AppError, LicensingStatusDTO>,
  ): ViewModel<LicensingStatusViewModel> {
    if (result.isSuccess()) this.licenseStatusPublisher.publish(result.success)
    return createResponseViewModel(result)
  }
}
