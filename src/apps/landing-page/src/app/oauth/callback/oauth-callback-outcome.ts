export type OAuthCallbackParams = Record<string, string | string[] | undefined>

export type OAuthCallbackOutcome =
  { kind: 'authorized'; code: string } | { kind: 'denied' } | { kind: 'failed' }

export function readSingleParam(
  value: string | string[] | undefined,
): string | null {
  if (!value || Array.isArray(value)) return null
  return value
}

/** Provider text in the address is never displayed: anyone can write it. */
export function resolveOAuthCallbackOutcome(
  params: OAuthCallbackParams,
): OAuthCallbackOutcome {
  if (params.error === 'access_denied') return { kind: 'denied' }
  if (params.error) return { kind: 'failed' }

  const code = readSingleParam(params.code)
  const state = readSingleParam(params.state)
  if (!code || !state) return { kind: 'failed' }

  return { kind: 'authorized', code }
}
