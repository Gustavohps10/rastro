// @vitest-environment jsdom
import { cleanup, render, waitFor } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import * as React from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { messages, stubRastroApi } from '@/test-support/landing-render'

import { WebLicenseOAuthCallback } from './web-license-oauth-callback'

const replaceLocation = vi.hoisted(() => vi.fn())

vi.mock('@/lib/browser-navigation', () => ({ replaceLocation }))

afterEach(() => {
  cleanup()
  window.sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('exchanges the code once even when React repeats the effect', async () => {
  window.sessionStorage.setItem(
    'rastro_web_license_oauth_pending',
    JSON.stringify({
      state: 'web_license_abc',
      codeVerifier: 'verifier',
      flow: 'subscribe',
      locale: 'pt-br',
      interval: 'year',
      redirectUri: 'http://localhost:3000/oauth/callback',
    }),
  )
  const requests = stubRastroApi({
    '/billing/auth/google': {
      status: 200,
      body: { email: 'ana@example.com', verificationToken: 'token-1' },
    },
  })

  render(
    React.createElement(
      React.StrictMode,
      null,
      React.createElement(NextIntlClientProvider, {
        locale: 'pt-br',
        messages: messages['pt-br'],
        children: React.createElement(WebLicenseOAuthCallback, {
          outcome: { kind: 'authorized', code: 'google-code' },
          state: 'web_license_abc',
          fallbackLocale: 'pt-br',
        }),
      }),
    ),
  )

  await waitFor(() => expect(replaceLocation).toHaveBeenCalled())
  expect(replaceLocation).toHaveBeenCalledExactlyOnceWith(
    '/pt-br/license/subscribe?interval=year',
  )
  expect(requests).toHaveLength(1)
  expect(
    window.sessionStorage.getItem('rastro_web_license_oauth_handoff'),
  ).toContain('token-1')
})
