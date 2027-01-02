import { ViewModel } from './ViewModel'

export type LicensingStatusStateViewModel =
  'inactive' | 'active' | 'expired' | 'revoked' | 'clock_invalid'

/** Resultado da última tentativa de renovar a licença com o servidor. */
export type LicenseRefreshOutcome =
  | 'renewed'
  | 'offline'
  | 'unavailable'
  | 'expired'
  | 'revoked'
  | 'key_not_recognized'
  | 'device_removed'

/** Motivo pelo qual uma chave não pôde ser ativada. */
export type LicenseActivationFailureReason =
  | 'offline'
  | 'unavailable'
  | 'expired'
  | 'revoked'
  | 'key_not_recognized'
  | 'device_removed'
  | 'invalid_key'
  | 'invalid_authorization'
  | 'local_storage'

export interface LicensingStatusViewModel {
  state: LicensingStatusStateViewModel
  tier: 'free' | 'plus'
  isPlusActive: boolean
  licenseKeyMasked?: string
  activationId?: string
  subscriptionStatus?: string
  currentPeriodEnd?: string
  offlineVerifyUntil?: string
  lastVerifiedAt?: string
  lastRefreshOutcome?: LicenseRefreshOutcome
  /** Presente apenas na resposta da desativação. */
  deviceReleaseConfirmed?: boolean
  entitlements: string[]
}

export interface LicenseActivationViewModel extends ViewModel<LicensingStatusViewModel> {
  activationFailureReason?: LicenseActivationFailureReason
}
