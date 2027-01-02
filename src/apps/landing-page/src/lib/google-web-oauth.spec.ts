// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import {
  buildLicenseFlowPath,
  consumeGoogleVerifiedHandoff,
  consumePendingGoogleOAuthState,
  storeGoogleVerifiedHandoff,
} from './google-web-oauth'

const PENDING_KEY = 'rastro_web_license_oauth_pending'

const pending = {
  state: 'web_license_abc',
  codeVerifier: 'verifier',
  flow: 'subscribe',
  locale: 'pt-br',
  interval: 'year',
  redirectUri: 'http://localhost:3000/oauth/callback',
}

beforeEach(() => window.sessionStorage.clear())

describe('Google sign-in of the license pages', () => {
  it('comes back to the yearly plan that was chosen before the login', () => {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending))

    const restored = consumePendingGoogleOAuthState('web_license_abc')

    expect(restored).toEqual(pending)
    if (restored)
      expect(buildLicenseFlowPath(restored)).toBe(
        '/pt-br/license/subscribe?interval=year',
      )
  })

  it.each([
    ['another state', { ...pending, state: 'web_license_other' }],
    ['an unknown page', { ...pending, flow: '../../evil' }],
    ['an unknown language', { ...pending, locale: '//evil.example' }],
    ['an unknown interval', { ...pending, interval: 'week' }],
  ])('refuses and discards a login with %s', (name, stored) => {
    expect(name).not.toBe('')
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify(stored))

    expect(consumePendingGoogleOAuthState('web_license_abc')).toBeNull()
    expect(window.sessionStorage.getItem(PENDING_KEY)).toBeNull()
  })

  it('hands the verified email over only once', () => {
    storeGoogleVerifiedHandoff({
      kind: 'verified',
      flow: 'recover',
      email: 'ana@example.com',
      verificationToken: 'token-1',
    })

    expect(consumeGoogleVerifiedHandoff('recover')?.kind).toBe('verified')
    expect(consumeGoogleVerifiedHandoff('recover')).toBeNull()
  })
})
