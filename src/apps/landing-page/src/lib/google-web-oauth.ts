export type WebLicenseOAuthFlow = 'subscribe' | 'recover' | 'rotate'

export const WEB_LICENSE_OAUTH_STATE_PREFIX = 'web_license_'

const PENDING_STORAGE_KEY = 'rastro_web_license_oauth_pending'
const HANDOFF_STORAGE_KEY = 'rastro_web_license_oauth_handoff'

export interface PendingGoogleOAuthState {
  state: string
  codeVerifier: string
  flow: WebLicenseOAuthFlow
  locale: string
  redirectUri: string
}

export interface GoogleVerifiedHandoff {
  flow: WebLicenseOAuthFlow
  email?: string
  verificationToken?: string
  error?: string
}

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

export async function startGoogleLicenseOAuth(input: {
  clientId: string
  flow: WebLicenseOAuthFlow
  locale: string
}): Promise<void> {
  const codeVerifier = generateRandomBase64Url(32)
  const codeChallenge = await computePkceChallenge(codeVerifier)
  const state = `${WEB_LICENSE_OAUTH_STATE_PREFIX}${generateRandomBase64Url(16)}`
  const redirectUri = `${window.location.origin}/oauth/callback`

  const pending: PendingGoogleOAuthState = {
    state,
    codeVerifier,
    flow: input.flow,
    locale: input.locale,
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
  returnedState: string | null,
): PendingGoogleOAuthState | null {
  if (!returnedState) return null

  const raw = window.sessionStorage.getItem(PENDING_STORAGE_KEY)
  window.sessionStorage.removeItem(PENDING_STORAGE_KEY)

  if (!raw) return null

  try {
    const parsed: PendingGoogleOAuthState = JSON.parse(raw)

    if (parsed.state !== returnedState) return null
    if (!parsed.codeVerifier || !parsed.redirectUri) return null

    return parsed
  } catch {
    return null
  }
}

export function storeGoogleVerifiedHandoff(
  handoff: GoogleVerifiedHandoff,
): void {
  window.sessionStorage.setItem(HANDOFF_STORAGE_KEY, JSON.stringify(handoff))
}

export function consumeGoogleVerifiedHandoff(
  expectedFlow: WebLicenseOAuthFlow,
): GoogleVerifiedHandoff | null {
  const raw = window.sessionStorage.getItem(HANDOFF_STORAGE_KEY)

  if (!raw) return null

  try {
    const parsed: GoogleVerifiedHandoff = JSON.parse(raw)

    if (parsed.flow !== expectedFlow) return null

    window.sessionStorage.removeItem(HANDOFF_STORAGE_KEY)
    return parsed
  } catch {
    window.sessionStorage.removeItem(HANDOFF_STORAGE_KEY)
    return null
  }
}
