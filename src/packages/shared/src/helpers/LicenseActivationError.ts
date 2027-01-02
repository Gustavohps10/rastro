import { LicenseActivationFailureReason } from '@/view-models'

import { AppError } from './AppError'

/** Falha de ativação já classificada, com o código e o status originais. */
export class LicenseActivationError extends AppError {
  constructor(
    public readonly reason: LicenseActivationFailureReason,
    cause: AppError,
  ) {
    super(cause.messageKey, cause.statusCode, cause.details, cause.type)
  }
}
