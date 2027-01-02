import { z } from 'zod'

export type AddonTier = 'free' | 'plus'
export const VALID_ADDON_TIERS: readonly AddonTier[] = ['free', 'plus']
export type AddonExecutionClassification = 'free' | 'plus' | 'unknown'
export const OFFLINE_AUTHORIZATION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000
export const CLOCK_LEEWAY_MS = 60 * 1000

export const offlineAuthorizationClaimsSchema = z
  .object({
    formatVersion: z.literal(1),
    keyId: z.string().min(1),
    licenseId: z.string().min(1),
    installationId: z.string().min(1),
    plan: z.literal('plus'),
    status: z.enum(['active', 'revoked']),
    issuedAt: z.number().int().positive().max(8640000000000000).finite(),
    paidThrough: z.number().int().positive().max(8640000000000000).finite(),
    offlineThrough: z.number().int().positive().max(8640000000000000).finite(),
  })
  .strict()

export type OfflineAuthorizationClaims = z.infer<
  typeof offlineAuthorizationClaimsSchema
>
export type PlusLicenseEvalState =
  'inactive' | 'active' | 'expired' | 'revoked' | 'clock_invalid'

export interface PlusLicenseEvaluation {
  state: PlusLicenseEvalState
  tier: AddonTier
  isPlusActive: boolean
  entitlements: string[]
}

export class PlusAccessPolicy {
  /** Momento em que a autorização deixa de liberar o Plus. */
  static getAccessDeadline(claims: OfflineAuthorizationClaims): number {
    return Math.min(
      claims.offlineThrough,
      claims.paidThrough,
      claims.issuedAt + OFFLINE_AUTHORIZATION_WINDOW_MS,
    )
  }

  /**
   * Quanto somar ao relógio do computador para medir o prazo no horário do
   * servidor. A autorização acaba de ser emitida quando chega, e a diferença
   * entre a emissão e o recebimento mostra o erro do relógio. Antes do
   * recebimento, o relógio foi alterado e a diferença deixa de valer.
   */
  static getClockCorrection(
    claims: OfflineAuthorizationClaims,
    receivedAtMs: number,
    nowMs: number,
  ): number {
    if (nowMs + CLOCK_LEEWAY_MS < receivedAtMs) return 0

    const correctionMs = claims.issuedAt - receivedAtMs
    if (Math.abs(correctionMs) <= CLOCK_LEEWAY_MS) return 0
    return correctionMs
  }

  /**
   * O servidor só assina licenças dentro do prazo. Se a autorização já estava
   * vencida ao ser recebida, o relógio do computador está adiantado.
   */
  static wasReceivedExpired(
    claims: OfflineAuthorizationClaims,
    receivedAtMs: number,
  ): boolean {
    return (
      receivedAtMs >
      PlusAccessPolicy.getAccessDeadline(claims) + CLOCK_LEEWAY_MS
    )
  }

  static evaluateClaims(
    claims: OfflineAuthorizationClaims | null,
    expectedInstallationId: string,
    nowMs: number,
  ): PlusLicenseEvaluation {
    if (!claims)
      return {
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }
    if (
      claims.formatVersion !== 1 ||
      claims.plan !== 'plus' ||
      claims.installationId !== expectedInstallationId ||
      claims.status !== 'active' ||
      !Number.isFinite(nowMs) ||
      !Number.isFinite(claims.issuedAt) ||
      claims.issuedAt <= 0
    )
      return {
        state: 'revoked',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }
    if (claims.issuedAt > nowMs + CLOCK_LEEWAY_MS)
      return {
        state: 'clock_invalid',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }
    const offlineUntil = PlusAccessPolicy.getAccessDeadline(claims)
    if (!Number.isFinite(offlineUntil) || offlineUntil <= nowMs)
      return {
        state: 'expired',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }
    return {
      state: 'active',
      tier: 'plus',
      isPlusActive: true,
      entitlements: ['plus_addons', 'plus_updates'],
    }
  }

  static canInstallOrLoadAddon(
    classification: AddonExecutionClassification | undefined,
    evaluation: PlusLicenseEvaluation,
  ): boolean {
    if (classification === 'free') return true
    return (
      evaluation.isPlusActive &&
      evaluation.tier === 'plus' &&
      evaluation.entitlements.includes('plus_addons')
    )
  }
}
