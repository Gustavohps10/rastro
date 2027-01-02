import { AppError, Either } from '@rastrokit/shared/helpers'
import { z } from 'zod'

import type { SiteLocale } from '@/i18n/routing'

const DEFAULT_RASTRO_API_URL = 'https://rastro-api.rastrokit.workers.dev'
const REQUEST_TIMEOUT_MS = 15_000
const CATALOG_CACHE_SECONDS = 300
const NO_ACTIVE_LICENSES = 'NO_ACTIVE_LICENSES_FOUND'

const apiErrorSchema = z.object({
  code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
})

const plusPlanPriceOptionSchema = z.object({
  currency: z.string(),
  unitAmount: z.number().int().nonnegative(),
})

const plusPlanSchema = z.object({
  priceId: z.string().min(1),
  name: z.string(),
  interval: z.enum(['day', 'week', 'month', 'year']),
  intervalCount: z.number().int().positive(),
  currencyOptions: z.array(plusPlanPriceOptionSchema),
})

const plusPlansCatalogSchema = z.object({
  trialDays: z.number().int().nonnegative(),
  plans: z.array(plusPlanSchema),
})

const verificationSentSchema = z.object({ status: z.literal('sent') })

const verifiedCodeSchema = z.object({
  verificationToken: z.string().min(1),
})

const googleConfigSchema = z.object({
  enabled: z.boolean(),
  clientId: z.string().nullable(),
})

const verifiedGoogleEmailSchema = z.object({
  email: z.email(),
  verificationToken: z.string().min(1),
})

const recoveredLicenseSchema = z.object({
  licenseId: z.string().min(1),
  /** Null when the API cannot read the stored key; it can only be replaced. */
  activationKey: z.string().min(1).nullable(),
  status: z.string(),
})

const recoveredLicensesSchema = z.object({
  emailDispatched: z.boolean(),
  verificationToken: z.string().min(1),
  licenses: z.array(recoveredLicenseSchema),
})

const rotatedLicenseSchema = z.object({
  newActivationKey: z.string().min(1),
  revokedDevicesCount: z.number().int().nonnegative(),
})

const checkoutSessionSchema = z.object({
  // A different host means a compromised or misconfigured API: never open it.
  url: z.url({ protocol: /^https$/, hostname: /^checkout\.stripe\.com$/ }),
  trialDays: z.number().int().positive().nullable(),
})

export type PlusPlanCatalogItem = z.infer<typeof plusPlanSchema>
export type PlusPlanPriceOption = z.infer<typeof plusPlanPriceOptionSchema>
export type PlusPlansCatalog = z.infer<typeof plusPlansCatalogSchema>
export type GoogleAuthPublicConfig = z.infer<typeof googleConfigSchema>
export type VerifiedGoogleEmail = z.infer<typeof verifiedGoogleEmailSchema>
export type RecoveredLicenseItem = z.infer<typeof recoveredLicenseSchema>
export type RotatedLicense = z.infer<typeof rotatedLicenseSchema>
export type CheckoutSession = z.infer<typeof checkoutSessionSchema>

export interface RecoveredLicenses {
  licenses: RecoveredLicenseItem[]
  emailDispatched: boolean
  /** Single-use token for the next operation; absent when nothing was found. */
  verificationToken: string | null
}

export interface CreatePlusCheckoutInput {
  priceId: string
  currency: 'brl' | 'usd'
  locale: SiteLocale
  email: string
  verificationToken: string
}

export function resolveRastroApiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_RASTRO_API_URL?.trim()
  if (!configured) return DEFAULT_RASTRO_API_URL
  return configured.replace(/\/+$/, '')
}

async function readBody<Body>(
  response: Response,
  schema: z.ZodType<Body>,
): Promise<Either<AppError, Body>> {
  try {
    const parsed = schema.safeParse(await response.json())
    if (parsed.success) return Either.success(parsed.data)
  } catch {
    return Either.failure(AppError.Http(502, 'INVALID_API_RESPONSE'))
  }

  return Either.failure(AppError.Http(502, 'INVALID_API_RESPONSE'))
}

/** Single entry point for the licensing API: transport, status and schema. */
async function requestRastroApi<Body>(
  path: string,
  schema: z.ZodType<Body>,
  init: RequestInit,
): Promise<Either<AppError, Body>> {
  let response: Response

  try {
    response = await fetch(`${resolveRastroApiUrl()}${path}`, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
  } catch {
    return Either.failure(AppError.Http(503, 'NETWORK_ERROR'))
  }

  if (response.ok) return readBody(response, schema)

  const reported = await readBody(response, apiErrorSchema)
  if (reported.isFailure()) return reported.forwardFailure()

  return Either.failure(AppError.Http(response.status, reported.success.code))
}

function getJson<Body>(
  path: string,
  schema: z.ZodType<Body>,
): Promise<Either<AppError, Body>> {
  return requestRastroApi(path, schema, {
    headers: { Accept: 'application/json' },
    next: { revalidate: CATALOG_CACHE_SECONDS },
  })
}

function postJson<Body>(
  path: string,
  schema: z.ZodType<Body>,
  payload: object,
): Promise<Either<AppError, Body>> {
  return requestRastroApi(path, schema, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function fetchPlusPlansCatalog(): Promise<
  Either<AppError, PlusPlansCatalog>
> {
  return getJson('/billing/plans', plusPlansCatalogSchema)
}

export function fetchGoogleAuthConfig(): Promise<
  Either<AppError, GoogleAuthPublicConfig>
> {
  return getJson('/billing/auth/google/config', googleConfigSchema)
}

export async function sendEmailVerificationCode(
  email: string,
): Promise<Either<AppError, void>> {
  const sent = await postJson(
    '/billing/auth/send-code',
    verificationSentSchema,
    { email },
  )
  if (sent.isFailure()) return sent.forwardFailure()
  return Either.success()
}

export async function verifyEmailVerificationCode(
  email: string,
  code: string,
): Promise<Either<AppError, string>> {
  const verified = await postJson(
    '/billing/auth/verify-code',
    verifiedCodeSchema,
    { email, code },
  )
  return verified.map((body) => body.verificationToken)
}

export function verifyGoogleEmailOAuth(input: {
  code: string
  codeVerifier: string
  redirectUri: string
}): Promise<Either<AppError, VerifiedGoogleEmail>> {
  return postJson('/billing/auth/google', verifiedGoogleEmailSchema, input)
}

export async function recoverLicensesApi(
  email: string,
  verificationToken: string,
): Promise<Either<AppError, RecoveredLicenses>> {
  const recovered = await postJson(
    '/billing/licenses/recover',
    recoveredLicensesSchema,
    { email, verificationToken },
  )
  if (recovered.isSuccess()) return Either.success(recovered.success)

  // For this screen, having no active license is an empty list, not a failure.
  if (recovered.failure.messageKey === NO_ACTIVE_LICENSES)
    return Either.success({
      licenses: [],
      emailDispatched: false,
      verificationToken: null,
    })

  return recovered.forwardFailure()
}

export function rotateLicenseKeyApi(
  email: string,
  licenseId: string,
  verificationToken: string,
): Promise<Either<AppError, RotatedLicense>> {
  return postJson('/billing/licenses/rotate', rotatedLicenseSchema, {
    email,
    licenseId,
    verificationToken,
  })
}

export function createPlusCheckout(
  input: CreatePlusCheckoutInput,
): Promise<Either<AppError, CheckoutSession>> {
  return postJson('/billing/checkout', checkoutSessionSchema, input)
}
