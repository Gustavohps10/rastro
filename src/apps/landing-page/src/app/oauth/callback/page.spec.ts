import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import OAuthCallbackPage from './page'

vi.mock('next/headers', () => ({
  headers: async () => new Headers({ 'accept-language': 'pt-BR' }),
}))
vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => key,
}))
vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/app/components/navbar', () => ({ Navbar: () => null }))

async function renderCallback(params: Record<string, string>) {
  const page = await OAuthCallbackPage({
    searchParams: Promise.resolve(params),
  })
  return renderToStaticMarkup(React.createElement(React.Fragment, null, page))
}

describe('OAuth callback page', () => {
  it('never prints free text taken from the address', async () => {
    const html = await renderCallback({
      error: 'server_error',
      error_description:
        'Sua conta foi bloqueada, escreva para golpe@example.com',
    })

    expect(html).not.toMatch(/>[^<]*Sua conta foi bloqueada/)
    expect(html).toContain('errorFallback')
  })

  it('does not announce success without an authorization code', async () => {
    const html = await renderCallback({})

    expect(html).not.toContain('successTitle')
    expect(html).toContain('errorTitle')
  })

  it('returns the refusal to the app that is waiting for it', async () => {
    const html = await renderCallback({
      error: 'access_denied',
      state: 'addon-state',
    })

    expect(html).toContain('errorDenied')
    expect(html).toMatch(/href="(rastro|electron):\/\/oauth\/callback\?error=/)
  })

  it('opens the app when the provider authorized the request', async () => {
    const html = await renderCallback({ code: 'abc', state: 'addon-state' })

    expect(html).toContain('successTitle')
    expect(html).toMatch(/href="(rastro|electron):\/\/oauth\/callback\?code=/)
  })
})
