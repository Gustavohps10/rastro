import {
  AddonTier,
  OfflineAuthorizationClaims,
  PlusLicenseEvalState,
} from '@rastrokit/domain'
import { LicenseRefreshOutcome } from '@rastrokit/shared/view-models'

export interface LicensingActivationRequestDTO {
  activationKey: string
  installationId: string
}

export interface LicensingRefreshRequestDTO {
  activationKey: string
  installationId: string
}

export interface LicensingDeactivateRequestDTO {
  activationKey: string
  installationId: string
}

export interface LicensingPlusDownloadRequestDTO {
  addonId: string
  version: string
  activationKey: string
  installationId: string
}

export interface LicensingApiEnvelopeDTO {
  signedAuthorization: string
}

export interface LicensingPlusDownloadResultDTO {
  bytes: Uint8Array
  sha256: string
}

export interface StoredLicensingStateDTO {
  licenseKey: string
  installationId: string
  signedAuthorization: string
  lastVerifiedAt: string
  /** Presente quando o servidor encerrou o prazo depois desta autorização. */
  expiryConfirmedAt?: string
}

/** O que acontece com a licença salva se a chave recebida for ativada. */
export type LicenseActivationPreviewDTO =
  | { kind: 'new_license'; licenseKeyMasked: string }
  | { kind: 'same_license'; licenseKeyMasked: string }
  | {
      kind: 'replaces_license'
      licenseKeyMasked: string
      currentLicenseKeyMasked: string
    }

export interface LicensingStatusDTO {
  state: PlusLicenseEvalState
  tier: AddonTier
  isPlusActive: boolean
  licenseKeyMasked?: string
  activationId?: string
  subscriptionStatus?: string
  currentPeriodEnd?: string
  /** Fim do acesso sem uma nova renovação, no relógio deste computador. */
  offlineVerifyUntil?: string
  lastVerifiedAt?: string
  lastRefreshOutcome?: LicenseRefreshOutcome
  /** Presente apenas na resposta da desativação. */
  deviceReleaseConfirmed?: boolean
  entitlements: string[]
  claims?: OfflineAuthorizationClaims
}
