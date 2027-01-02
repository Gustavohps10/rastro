import {
  AppError,
  Either,
  LicenseActivationError,
} from '@rastrokit/shared/helpers'

import {
  LicenseActivationPreviewDTO,
  LicensingPlusDownloadResultDTO,
  LicensingStatusDTO,
} from '@/dtos/LicensingDTO'

export interface ILicensingFacade {
  getStatus(): Promise<Either<AppError, LicensingStatusDTO>>
  previewActivation(
    licenseKey: string,
  ): Promise<Either<AppError, LicenseActivationPreviewDTO>>
  activateLicense(
    licenseKey: string,
  ): Promise<Either<LicenseActivationError, LicensingStatusDTO>>
  refreshLicense(): Promise<Either<AppError, LicensingStatusDTO>>
  deactivateLicense(): Promise<Either<AppError, LicensingStatusDTO>>
  downloadPlusPackage(
    addonId: string,
    version: string,
  ): Promise<Either<AppError, LicensingPlusDownloadResultDTO>>
}
