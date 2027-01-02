// @vitest-environment jsdom
import { cleanup } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { renderLanding } from '@/test-support/landing-render'

import CheckoutSuccessView from './success-view'

vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))

afterEach(cleanup)

describe('checkout success view', () => {
  it('does not claim a payment it cannot verify', () => {
    renderLanding(
      React.createElement(CheckoutSuccessView, { navbar: null, kind: 'paid' }),
    )

    expect(document.body.textContent).not.toContain('Pagamento Confirmado')
    expect(document.body.textContent).not.toContain('assinatura está ativa')
    expect(document.body.textContent).toContain('Recebemos seu pedido')
  })

  it('tells a trial customer about the trial without mentioning a payment', () => {
    renderLanding(
      React.createElement(CheckoutSuccessView, { navbar: null, kind: 'trial' }),
    )

    expect(document.querySelector('h1')?.textContent).toContain('teste grátis')
    expect(document.body.textContent).not.toMatch(/pagamento confirmado/i)
  })
})
