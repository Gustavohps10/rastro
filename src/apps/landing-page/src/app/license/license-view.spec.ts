// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { PlusPlansCatalog } from '@/lib/billing'
import {
  catalogBody,
  renderLanding,
  stubRastroApi,
} from '@/test-support/landing-render'

import LicenseView from './license-view'

vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

function renderPlans() {
  renderLanding(
    React.createElement(LicenseView, {
      navbar: null,
      currency: 'brl',
      initialCatalog: catalogBody as PlusPlansCatalog,
    }),
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('plans page', () => {
  it('carries the chosen interval to the subscription page', () => {
    stubRastroApi({})
    renderPlans()

    fireEvent.click(screen.getByRole('radio', { name: 'Anual' }))

    expect(
      screen
        .getByRole('link', { name: 'Começar 7 dias grátis' })
        .getAttribute('href'),
    ).toBe('/license/subscribe?interval=year')
    expect(document.body.textContent).toContain('Sem cartão')
  })

  it('tells how long Plus works without internet', () => {
    stubRastroApi({})
    renderPlans()

    expect(document.body.textContent).toContain('até 7 dias sem internet')
  })

  it('shows the portal only when its address is configured', () => {
    stubRastroApi({})
    renderPlans()
    expect(
      screen.queryByRole('link', { name: 'Gerenciar ou cancelar assinatura' }),
    ).toBeNull()
    expect(document.body.textContent).not.toContain('pelo portal')
    expect(document.body.textContent).not.toContain('Cancele quando quiser')
    cleanup()

    const portal = 'https://billing.stripe.com/p/login/test_1'
    vi.stubEnv('NEXT_PUBLIC_BILLING_PORTAL_URL', portal)
    renderPlans()
    expect(
      screen
        .getByRole('link', { name: 'Gerenciar ou cancelar assinatura' })
        .getAttribute('href'),
    ).toBe(portal)
    expect(document.body.textContent).toContain(
      'Sem cartão. Cancele quando quiser.',
    )
  })
})
