import {
  OfflineAuthorizationClaims,
  PlusAccessPolicy,
  PlusLicenseEvaluation,
} from '@rastrokit/domain'
import {
  AppError,
  Either,
  LicenseActivationError,
} from '@rastrokit/shared/helpers'
import {
  LicenseActivationFailureReason,
  LicenseRefreshOutcome,
} from '@rastrokit/shared/view-models'
import crypto from 'crypto'
import os from 'os'

import {
  ILicensingApiClient,
  ILicensingFacade,
  ILicensingStateRepository,
  IOfflineAuthorizationVerifier,
} from '@/contracts'
import {
  LicenseActivationPreviewDTO,
  LicensingApiEnvelopeDTO,
  LicensingPlusDownloadResultDTO,
  LicensingStatusDTO,
  StoredLicensingStateDTO,
} from '@/dtos/LicensingDTO'

function maskLicenseKey(rawKey: string): string {
  const trimmed = rawKey.trim()
  if (trimmed.length <= 12) {
    return '****'
  }
  const prefix = trimmed.slice(0, 7)
  const suffix = trimmed.slice(-4)
  return `${prefix}-****-****-${suffix}`
}

/**
 * O fim do prazo confirmado pelo servidor vale mais que o relógio local. Sem a
 * confirmação e sem uma correção do relógio, separa o prazo que venceu do
 * relógio adiantado, que só o computador corrige.
 */
function evaluateStoredClaims(
  claims: OfflineAuthorizationClaims,
  installationId: string,
  lastVerifiedAt: string,
  isExpiryConfirmed: boolean,
  nowMs: number,
  clockCorrectionMs: number,
): PlusLicenseEvaluation {
  const evaluation = PlusAccessPolicy.evaluateClaims(
    claims,
    installationId,
    nowMs + clockCorrectionMs,
  )
  if (isExpiryConfirmed && evaluation.state === 'active')
    return {
      state: 'expired',
      tier: 'free',
      isPlusActive: false,
      entitlements: [],
    }
  if (isExpiryConfirmed) return evaluation
  if (evaluation.state !== 'expired') return evaluation
  if (clockCorrectionMs !== 0) return evaluation
  if (!PlusAccessPolicy.wasReceivedExpired(claims, Date.parse(lastVerifiedAt)))
    return evaluation

  return { ...evaluation, state: 'clock_invalid' }
}

/**
 * Interpreta o código de contrato da API. O status HTTP sozinho não basta:
 * proxies e rotas ausentes também respondem 401, 403 e 404.
 */
function resolveRefreshFailure(failure: AppError): LicenseRefreshOutcome {
  if (failure.statusCode === 0) return 'offline'

  switch (failure.messageKey) {
    case 'PLUS_EXPIRED':
      return 'expired'
    case 'PLUS_REVOKED':
      return 'revoked'
    case 'PLUS_REQUIRED':
      return 'key_not_recognized'
    case 'DEVICE_DEACTIVATED':
      return 'device_removed'
    default:
      return 'unavailable'
  }
}

function resolveActivationFailure(
  failure: AppError,
): LicenseActivationFailureReason {
  if (failure.statusCode === 0) return 'offline'

  switch (failure.messageKey) {
    case 'PLUS_EXPIRED':
      return 'expired'
    case 'PLUS_REVOKED':
      return 'revoked'
    case 'PLUS_REQUIRED':
      return 'key_not_recognized'
    case 'DEVICE_DEACTIVATED':
      return 'device_removed'
    case 'INVALID_LICENSING_REQUEST':
      return 'invalid_key'
    default:
      return 'unavailable'
  }
}

function rejectActivation(
  reason: LicenseActivationFailureReason,
  cause: AppError,
): Either<LicenseActivationError, LicensingStatusDTO> {
  return Either.failure(new LicenseActivationError(reason, cause))
}

const OUTCOMES_THAT_REMOVE_THE_KEY: readonly LicenseRefreshOutcome[] = [
  'revoked',
  'key_not_recognized',
  'device_removed',
]

export class LicensingService implements ILicensingFacade {
  private lastRefreshOutcome: LicenseRefreshOutcome | null = null
  /** Vale mesmo quando o cofre recusa a gravação da confirmação. */
  private isExpiryConfirmed = false
  /** Vale mesmo quando o cofre não apaga a chave que o servidor recusou. */
  private isKeyRefused = false
  private pendingStateChange: Promise<void> = Promise.resolve()

  constructor(
    private readonly licensingStateRepository: ILicensingStateRepository,
    private readonly licensingApiClient: ILicensingApiClient,
    private readonly offlineAuthorizationVerifier: IOfflineAuthorizationVerifier,
  ) {}

  /**
   * Ativar, renovar e desativar leem o estado, esperam a rede e gravam. Rodam
   * uma por vez para que a resposta de uma não desfaça a outra.
   */
  private enqueueStateChange<Failure extends AppError>(
    operation: () => Promise<Either<Failure, LicensingStatusDTO>>,
  ): Promise<Either<Failure, LicensingStatusDTO>> {
    const result = this.pendingStateChange.then(operation)
    this.pendingStateChange = result.then(
      () => undefined,
      () => undefined,
    )
    return result
  }

  private async getOrCreateInstallationId(): Promise<Either<AppError, string>> {
    const existingSeedResult =
      await this.licensingStateRepository.getInstallationSeed()
    if (existingSeedResult.isFailure()) {
      return existingSeedResult.forwardFailure()
    }

    let rawSeed = existingSeedResult.success
    if (!rawSeed) {
      rawSeed = `${os.platform()}:${os.arch()}:${crypto.randomUUID()}`
      const saveResult =
        await this.licensingStateRepository.saveInstallationSeed(rawSeed)
      if (saveResult.isFailure()) {
        return saveResult.forwardFailure()
      }
    }

    const installationId = crypto
      .createHash('sha256')
      .update(rawSeed, 'utf8')
      .digest('hex')
    return Either.success(installationId)
  }

  private async buildStatusFromStored(
    stored: StoredLicensingStateDTO | null,
    expectedInstallationId: string,
  ): Promise<LicensingStatusDTO> {
    if (!stored) {
      return {
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }
    }

    const verifiedResult = await this.offlineAuthorizationVerifier.verify(
      stored.signedAuthorization,
    )
    if (verifiedResult.isFailure() || this.isKeyRefused) {
      return {
        state: 'revoked',
        tier: 'free',
        isPlusActive: false,
        licenseKeyMasked: maskLicenseKey(stored.licenseKey),
        activationId: stored.installationId,
        lastVerifiedAt: stored.lastVerifiedAt,
        entitlements: [],
      }
    }

    const claims = verifiedResult.success
    const nowMs = Date.now()
    const clockCorrectionMs = PlusAccessPolicy.getClockCorrection(
      claims,
      Date.parse(stored.lastVerifiedAt),
      nowMs,
    )
    const evaluation = evaluateStoredClaims(
      claims,
      expectedInstallationId,
      stored.lastVerifiedAt,
      this.isExpiryConfirmed || stored.expiryConfirmedAt !== undefined,
      nowMs,
      clockCorrectionMs,
    )

    return {
      state: evaluation.state,
      tier: evaluation.tier,
      isPlusActive: evaluation.isPlusActive,
      licenseKeyMasked: maskLicenseKey(stored.licenseKey),
      activationId: claims.installationId,
      subscriptionStatus: claims.status,
      currentPeriodEnd: new Date(claims.paidThrough).toISOString(),
      offlineVerifyUntil: new Date(
        PlusAccessPolicy.getAccessDeadline(claims) - clockCorrectionMs,
      ).toISOString(),
      lastVerifiedAt: stored.lastVerifiedAt,
      entitlements: evaluation.entitlements,
      claims,
    }
  }

  private async verifyEnvelope(
    envelope: LicensingApiEnvelopeDTO,
    installationId: string,
  ): Promise<Either<AppError, void>> {
    const verified = await this.offlineAuthorizationVerifier.verify(
      envelope.signedAuthorization,
    )
    if (verified.isFailure()) {
      return verified.forwardFailure()
    }

    if (verified.success.installationId !== installationId) {
      return Either.failure(
        AppError.Unauthorized('LICENCA_INSTALACAO_DIVERGENTE'),
      )
    }

    return Either.success()
  }

  private async saveEnvelopeAndEvaluate(
    licenseKey: string,
    installationId: string,
    envelope: LicensingApiEnvelopeDTO,
  ): Promise<Either<AppError, LicensingStatusDTO>> {
    const stored: StoredLicensingStateDTO = {
      licenseKey,
      installationId,
      signedAuthorization: envelope.signedAuthorization,
      lastVerifiedAt: new Date().toISOString(),
    }

    const writeResult = await this.licensingStateRepository.saveState(stored)
    if (writeResult.isFailure()) {
      return writeResult.forwardFailure()
    }

    this.isExpiryConfirmed = false
    this.isKeyRefused = false
    const status = await this.buildStatusFromStored(stored, installationId)
    return Either.success(status)
  }

  async getStatus(): Promise<Either<AppError, LicensingStatusDTO>> {
    const installationResult = await this.getOrCreateInstallationId()
    if (installationResult.isFailure()) {
      return installationResult.forwardFailure()
    }

    const storedResult = await this.licensingStateRepository.readState()
    if (storedResult.isFailure()) {
      return storedResult.forwardFailure()
    }

    const status = await this.buildStatusFromStored(
      storedResult.success,
      installationResult.success,
    )
    if (this.lastRefreshOutcome === null) return Either.success(status)
    return Either.success({
      ...status,
      lastRefreshOutcome: this.lastRefreshOutcome,
    })
  }

  async previewActivation(
    licenseKey: string,
  ): Promise<Either<AppError, LicenseActivationPreviewDTO>> {
    const storedResult = await this.licensingStateRepository.readState()
    if (storedResult.isFailure()) return storedResult.forwardFailure()

    const receivedKey = licenseKey.trim()
    const licenseKeyMasked = maskLicenseKey(receivedKey)
    const stored = storedResult.success
    if (!stored)
      return Either.success({ kind: 'new_license', licenseKeyMasked })
    if (stored.licenseKey === receivedKey)
      return Either.success({ kind: 'same_license', licenseKeyMasked })

    return Either.success({
      kind: 'replaces_license',
      licenseKeyMasked,
      currentLicenseKeyMasked: maskLicenseKey(stored.licenseKey),
    })
  }

  activateLicense(
    licenseKey: string,
  ): Promise<Either<LicenseActivationError, LicensingStatusDTO>> {
    return this.enqueueStateChange(() => this.activateKey(licenseKey))
  }

  refreshLicense(): Promise<Either<AppError, LicensingStatusDTO>> {
    return this.enqueueStateChange(() => this.refreshStoredLicense())
  }

  deactivateLicense(): Promise<Either<AppError, LicensingStatusDTO>> {
    return this.enqueueStateChange(() => this.deactivateStoredLicense())
  }

  private async activateKey(
    licenseKey: string,
  ): Promise<Either<LicenseActivationError, LicensingStatusDTO>> {
    const normalizedKey = licenseKey.trim()
    if (normalizedKey.length < 10) {
      return rejectActivation(
        'invalid_key',
        AppError.ValidationError('CHAVE_LICENCA_INVALIDA'),
      )
    }

    const installationResult = await this.getOrCreateInstallationId()
    if (installationResult.isFailure())
      return rejectActivation('local_storage', installationResult.failure)

    const apiResult = await this.licensingApiClient.activate({
      activationKey: normalizedKey,
      installationId: installationResult.success,
    })
    if (apiResult.isFailure())
      return rejectActivation(
        resolveActivationFailure(apiResult.failure),
        apiResult.failure,
      )

    const verified = await this.verifyEnvelope(
      apiResult.success,
      installationResult.success,
    )
    if (verified.isFailure())
      return rejectActivation('invalid_authorization', verified.failure)

    const activated = await this.saveEnvelopeAndEvaluate(
      normalizedKey,
      installationResult.success,
      apiResult.success,
    )
    if (activated.isFailure())
      return rejectActivation('local_storage', activated.failure)

    this.lastRefreshOutcome = null
    return Either.success(activated.success)
  }

  private async refreshStoredLicense(): Promise<
    Either<AppError, LicensingStatusDTO>
  > {
    const installationResult = await this.getOrCreateInstallationId()
    if (installationResult.isFailure()) {
      return installationResult.forwardFailure()
    }

    const storedResult = await this.licensingStateRepository.readState()
    if (storedResult.isFailure()) {
      return storedResult.forwardFailure()
    }

    const stored = storedResult.success
    if (!stored) {
      return this.getStatus()
    }

    const apiResult = await this.licensingApiClient.refresh({
      activationKey: stored.licenseKey,
      installationId: installationResult.success,
    })

    if (apiResult.isFailure()) {
      const outcome = resolveRefreshFailure(apiResult.failure)
      this.lastRefreshOutcome = outcome
      if (outcome === 'expired') return this.confirmExpiry(stored)
      if (!OUTCOMES_THAT_REMOVE_THE_KEY.includes(outcome))
        return this.getStatus()

      this.isKeyRefused = true
      const clearResult = await this.licensingStateRepository.clearState()
      if (clearResult.isFailure()) return clearResult.forwardFailure()

      this.isExpiryConfirmed = false
      this.isKeyRefused = false
      return this.getStatus()
    }

    this.lastRefreshOutcome = 'unavailable'
    const verified = await this.verifyEnvelope(
      apiResult.success,
      installationResult.success,
    )
    if (verified.isFailure()) return verified.forwardFailure()

    const renewed = await this.saveEnvelopeAndEvaluate(
      stored.licenseKey,
      installationResult.success,
      apiResult.success,
    )
    if (renewed.isFailure()) return renewed

    this.lastRefreshOutcome = 'renewed'
    return Either.success({ ...renewed.success, lastRefreshOutcome: 'renewed' })
  }

  /**
   * Grava a confirmação junto da autorização, para que reabrir o app sem rede e
   * com a data atrasada não devolva o acesso.
   */
  private async confirmExpiry(
    stored: StoredLicensingStateDTO,
  ): Promise<Either<AppError, LicensingStatusDTO>> {
    this.isExpiryConfirmed = true
    if (stored.expiryConfirmedAt !== undefined) return this.getStatus()

    const writeResult = await this.licensingStateRepository.saveState({
      ...stored,
      expiryConfirmedAt: new Date().toISOString(),
    })
    if (writeResult.isFailure()) return writeResult.forwardFailure()
    return this.getStatus()
  }

  private async deactivateStoredLicense(): Promise<
    Either<AppError, LicensingStatusDTO>
  > {
    const installationResult = await this.getOrCreateInstallationId()
    if (installationResult.isFailure()) {
      return installationResult.forwardFailure()
    }

    const storedResult = await this.licensingStateRepository.readState()
    if (storedResult.isFailure()) {
      return storedResult.forwardFailure()
    }

    const stored = storedResult.success
    if (!stored) return this.getStatus()

    const releaseResult = await this.licensingApiClient.deactivate({
      activationKey: stored.licenseKey,
      installationId: installationResult.success,
    })

    const clearResult = await this.licensingStateRepository.clearState()
    if (clearResult.isFailure()) {
      return clearResult.forwardFailure()
    }

    this.isExpiryConfirmed = false
    this.isKeyRefused = false
    this.lastRefreshOutcome = null
    const status = await this.getStatus()
    if (status.isFailure()) return status
    return Either.success({
      ...status.success,
      deviceReleaseConfirmed: releaseResult.isSuccess(),
    })
  }

  async downloadPlusPackage(
    addonId: string,
    version: string,
  ): Promise<Either<AppError, LicensingPlusDownloadResultDTO>> {
    const installationResult = await this.getOrCreateInstallationId()
    if (installationResult.isFailure()) {
      return installationResult.forwardFailure()
    }

    const storedResult = await this.licensingStateRepository.readState()
    if (storedResult.isFailure()) {
      return storedResult.forwardFailure()
    }

    const stored = storedResult.success
    if (!stored) {
      return Either.failure(
        AppError.Unauthorized('LICENCA_PLUS_NECESSARIA_PARA_DOWNLOAD'),
      )
    }

    const status = await this.buildStatusFromStored(
      stored,
      installationResult.success,
    )
    if (!status.isPlusActive) {
      return Either.failure(
        AppError.Unauthorized('LICENCA_PLUS_INATIVA_OU_EXPIRADA'),
      )
    }

    return this.licensingApiClient.downloadPlusAddonPackage({
      addonId,
      version,
      activationKey: stored.licenseKey,
      installationId: installationResult.success,
    })
  }
}
