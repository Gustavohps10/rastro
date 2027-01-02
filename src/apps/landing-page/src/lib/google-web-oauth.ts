import { z } from 'zod'

import { routing } from '@/i18n/routing'

const webLicenseOAuthFlowSchema = z.enum(['subscribe', 'recover', 'rotate'])

export type WebLicenseOAuthFlow = z.infer<typeof webLicenseOAuthFlowSchema>

export const WEB_LICENSE_OAUTH_STATE_PREFIX = 'web_license_'

const PENDING_STORAGE_KEY = 'rastro_web_license_oauth_pending'
const HANDOFF_STORAGE_KEY = 'rastro_web_license_oauth_handoff'

const pendingGoogleOAuthSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(1),
  flow: webLicenseOAuthFlowSchema,
  locale: z.enum(routing.locales),
  interval: z.enum(['month', 'year']).nullable(),
  redirectUri: z.url(),
})

const googleVerifiedHandoffSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('verified'),
    flow: webLicenseOAuthFlowSchema,
    email: z.email(),
    verificationToken: z.string().min(1),
  }),
  z.object({
    kind: z.literal('failed'),
    flow: webLicenseOAuthFlowSchema,
    errorCode: z.string().min(1),
  }),
])

export type PendingGoogleOAuthState = z.infer<typeof pendingGoogleOAuthSchema>
export type GoogleVerifiedHandoff = z.infer<typeof googleVerifiedHandoffSchema>

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''

  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }

  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function generateRandomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  window.crypto.getRandomValues(bytes)
  return toBase64Url(bytes)
}

async function computePkceChallenge(codeVerifier: string): Promise<string> {
  const encoded = new TextEncoder().encode(codeVerifier)
  const digest = await window.crypto.subtle.digest('SHA-256', encoded)
  return toBase64Url(new Uint8Array(digest))
}

/** Reads a stored value once: it is removed even when it is not usable. */
function takeStoredValue<Value>(
  key: string,
  schema: z.ZodType<Value>,
): Value | null {
  const raw = window.sessionStorage.getItem(key)
  window.sessionStorage.removeItem(key)
  if (!raw) return null

  try {
    const parsed = schema.safeParse(JSON.parse(raw))
    if (parsed.success) return parsed.data
  } catch {
    return null
  }

  return null
}

export async function startGoogleLicenseOAuth(
  input: Pick<PendingGoogleOAuthState, 'flow' | 'locale' | 'interval'> & {
    clientId: string
  },
): Promise<void> {
  const codeVerifier = generateRandomBase64Url(32)
  const codeChallenge = await computePkceChallenge(codeVerifier)
  const state = `${WEB_LICENSE_OAUTH_STATE_PREFIX}${generateRandomBase64Url(16)}`
  const redirectUri = `${window.location.origin}/oauth/callback`

  const pending: PendingGoogleOAuthState = {
    state,
    codeVerifier,
    flow: input.flow,
    locale: input.locale,
    interval: input.interval,
    redirectUri,
  }

  window.sessionStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pending))

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  authUrl.searchParams.set('client_id', input.clientId)
  authUrl.searchParams.set('redirect_uri', redirectUri)
  authUrl.searchParams.set('response_type', 'code')
  authUrl.searchParams.set('scope', 'openid email')
  authUrl.searchParams.set('code_challenge', codeChallenge)
  authUrl.searchParams.set('code_challenge_method', 'S256')
  authUrl.searchParams.set('state', state)
  authUrl.searchParams.set('prompt', 'select_account')

  window.location.assign(authUrl.toString())
}

export function consumePendingGoogleOAuthState(
  returnedState: string,
): PendingGoogleOAuthState | null {
  const pending = takeStoredValue(PENDING_STORAGE_KEY, pendingGoogleOAuthSchema)
  if (pending?.state !== returnedState) return null
  return pending
}

/** Page that started the login, with the plan interval chosen before it. */
export function buildLicenseFlowPath(
  pending: Pick<PendingGoogleOAuthState, 'flow' | 'locale' | 'interval'>,
): string {
  const path = `/${pending.locale}/license/${pending.flow}`
  if (!pending.interval) return path
  return `${path}?interval=${pending.interval}`
}

export function storeGoogleVerifiedHandoff(
  handoff: GoogleVerifiedHandoff,
): void {
  window.sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(handoff))
}

export function consumeGoogleVerifiedHandoff(
  expectedFlow: WebLicenseOAuthFlow,
): GoogleVerifiedHandoff | null {
  const handoff = takeStoredValue(
    HANDOFF_STORAGE_KEY,
    googleVerifiedHandoffSchema,
  )
  if (handoff?.flow !== expectedFlow) return null
  return handoff
}
