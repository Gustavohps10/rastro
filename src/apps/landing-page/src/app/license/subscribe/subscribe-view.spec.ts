// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import * as React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  type ApiReply,
  catalogBody,
  emailCodeReplies,
  renderLanding,
  stubRastroApi,
} from '@/test-support/landing-render'

import CheckoutCancelView from '../../billing/cancel/cancel-view'
import SubscribeView from './subscribe-view'

const openCheckout = vi.hoisted(() => vi.fn())

vi.mock('@/app/components/footer', () => ({ Footer: () => null }))
vi.mock('@/i18n/navigation', () => ({ Link: 'a' }))
vi.mock('@/lib/browser-navigation', () => ({ openCheckout }))

const verifiedReplies: Record<string, ApiReply> = {
  '/billing/plans': { status: 200, body: catalogBody },
  '/billing/auth/google/config': {
    status: 200,
    body: { enabled: false, clientId: null },
  },
  ...emailCodeReplies,
  '/billing/checkout': {
    status: 200,
    body: {
      sessionId: 'cs_1',
      url: 'https://checkout.stripe.com/c/pay/cs_1',
      trialDays: 7,
    },
  },
}

function renderSubscribe(initialInterval: 'month' | 'year' = 'month') {
  renderLanding(
    React.createElement(SubscribeView, {
      navbar: null,
      locale: 'pt-br',
      currency: 'brl',
      initialInterval,
      initialCatalog: null,
      initialGoogleConfig: null,
    }),
  )
}

async function confirmEmail() {
  fireEvent.change(screen.getByLabelText('Seu endereço de e-mail'), {
    target: { value: 'ana@example.com' },
  })
  const send = screen.getByRole('button', { name: /enviar código/i })
  await waitFor(() => expect(send.hasAttribute('disabled')).toBe(false))
  fireEvent.click(send)
  const code = await screen.findByLabelText('Código de 6 dígitos')
  fireEvent.change(code, { target: { value: '123456' } })
  const form = code.closest('form')
  if (form) fireEvent.submit(form)
}

afterEach(() => {
  cleanup()
  openCheckout.mockReset()
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('subscribe view', () => {
  it('never offers a fixed price when the catalog is unavailable', async () => {
    stubRastroApi({
      '/billing/plans': { status: 503, body: { code: 'STRIPE_UNAVAILABLE' } },
    })
    renderSubscribe()

    expect(
      await screen.findByRole('button', { name: /tentar de novo/i }),
    ).toBeTruthy()
    expect(document.body.textContent).not.toContain('19,90')
  })

  it('explains that the attempts are over instead of calling the code invalid', async () => {
    stubRastroApi({
      ...verifiedReplies,
      '/billing/auth/verify-code': {
        status: 429,
        body: { code: 'VERIFICATION_ATTEMPTS_EXCEEDED' },
      },
    })
    renderSubscribe()
    await confirmEmail()

    expect(await screen.findByText(/peça um novo código/i)).toBeTruthy()
  })

  it('refuses to leave for a host other than Stripe Checkout', async () => {
    stubRastroApi({
      ...verifiedReplies,
      '/billing/checkout': {
        status: 200,
        body: {
          sessionId: 'cs_1',
          url: 'https://checkout.stripe.com.example.net/pay',
          trialDays: 7,
        },
      },
    })
    renderSubscribe()
    await confirmEmail()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Ocorreu um erro',
    )
    expect(openCheckout).not.toHaveBeenCalled()
  })

  it('goes to Stripe with the monthly plan chosen by default', async () => {
    const requests = stubRastroApi(verifiedReplies)
    renderSubscribe()
    await confirmEmail()

    await waitFor(() =>
      expect(openCheckout).toHaveBeenCalledExactlyOnceWith(
        'https://checkout.stripe.com/c/pay/cs_1',
      ),
    )
    expect(
      requests.find((request) => request.path === '/billing/checkout')?.body,
    ).toEqual({
      priceId: 'price_month',
      currency: 'brl',
      locale: 'pt-br',
      email: 'ana@example.com',
      verificationToken: 'token-1',
    })
  })

  it('opens with the yearly plan when the address asks for it', async () => {
    const requests = stubRastroApi(verifiedReplies)
    renderSubscribe('year')

    expect(await screen.findByText(/2 meses grátis/)).toBeTruthy()
    expect(document.body.textContent).toMatch(/R\$\s390\/ano/)
    await confirmEmail()

    await waitFor(() => expect(openCheckout).toHaveBeenCalled())
    expect(
      requests.find((request) => request.path === '/billing/checkout')?.body
        .priceId,
    ).toBe('price_year')
  })

  it('changes the price and the conditions with the chosen interval', async () => {
    stubRastroApi(verifiedReplies)
    renderSubscribe()

    const yearly = await screen.findByRole('radio', { name: 'Anual' })
    expect(
      screen.getByRole('radio', { name: 'Mensal' }).hasAttribute('checked'),
    ).toBe(true)
    expect(document.body.textContent).toMatch(/Depois, R\$\s39\/mês/)
    fireEvent.click(yearly)

    expect(document.body.textContent).toMatch(/Depois, R\$\s390\/ano/)
  })

  it('tells which system the app runs on before the checkout', async () => {
    stubRastroApi(verifiedReplies)
    renderSubscribe()

    expect(await screen.findByText(/Depois, R\$\s39\/mês/)).toBeTruthy()
    expect(document.body.textContent).toContain(
      'Disponível para Windows 64 bits',
    )
  })

  it('says the code was not sent when the email delivery fails', async () => {
    stubRastroApi({
      ...verifiedReplies,
      '/billing/auth/send-code': {
        status: 503,
        body: { code: 'EMAIL_DELIVERY_FAILED' },
      },
    })
    renderSubscribe()
    fireEvent.change(screen.getByLabelText('Seu endereço de e-mail'), {
      target: { value: 'ana@example.com' },
    })
    const send = screen.getByRole('button', { name: /enviar código/i })
    await waitFor(() => expect(send.hasAttribute('disabled')).toBe(false))
    fireEvent.click(send)

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Não conseguimos enviar o código',
    )
  })

  it('keeps the chosen interval in the address', async () => {
    window.history.replaceState(null, '', '/license/subscribe?ref=docs#form')
    stubRastroApi(verifiedReplies)
    renderSubscribe()

    fireEvent.click(await screen.findByRole('radio', { name: 'Anual' }))

    expect(window.location.pathname).toBe('/license/subscribe')
    expect(window.location.search).toBe('?ref=docs&interval=year')
    expect(window.location.hash).toBe('#form')
  })

  it('offers the chosen interval again after leaving Stripe', async () => {
    stubRastroApi(verifiedReplies)
    renderSubscribe()
    fireEvent.click(await screen.findByRole('radio', { name: 'Anual' }))
    await confirmEmail()
    await waitFor(() => expect(openCheckout).toHaveBeenCalledOnce())
    cleanup()

    renderLanding(React.createElement(CheckoutCancelView, { navbar: null }))

    expect(
      screen.getByRole('link', { name: 'Tentar de novo' }).getAttribute('href'),
    ).toBe('/license/subscribe?interval=year')
  })

  it('warns before an immediate charge when the trial was already used', async () => {
    stubRastroApi({
      ...verifiedReplies,
      '/billing/checkout': {
        status: 200,
        body: {
          sessionId: 'cs_1',
          url: 'https://checkout.stripe.com/c/pay/cs_1',
          trialDays: null,
        },
      },
    })
    renderSubscribe()
    await confirmEmail()

    expect(await screen.findByText('Este e-mail já usou o Plus')).toBeTruthy()
    expect(document.body.textContent).toMatch(/cobrança de R\$\s39\/mês/)
    expect(openCheckout).not.toHaveBeenCalled()
    expect(
      screen.getByRole('link', { name: 'Continuar na Stripe' }),
    ).toBeTruthy()
  })

  it('points a pending payment to the customer portal', async () => {
    const portal = 'https://billing.stripe.com/p/login/test_1'
    vi.stubEnv('NEXT_PUBLIC_BILLING_PORTAL_URL', portal)
    stubRastroApi({
      ...verifiedReplies,
      '/billing/checkout': {
        status: 409,
        body: { code: 'SUBSCRIPTION_PAYMENT_PENDING' },
      },
    })
    renderSubscribe()
    await confirmEmail()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('pagamento pendente')
    expect(alert.querySelector('a')?.getAttribute('href')).toBe(portal)
  })

  it('points a pending payment to the support without a portal', async () => {
    vi.stubEnv('NEXT_PUBLIC_BILLING_PORTAL_URL', '')
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_EMAIL', 'help@example.com')
    stubRastroApi({
      ...verifiedReplies,
      '/billing/checkout': {
        status: 409,
        body: { code: 'SUBSCRIPTION_PAYMENT_PENDING' },
      },
    })
    renderSubscribe()
    await confirmEmail()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('pagamento pendente')
    expect(alert.textContent).not.toContain('portal')
    expect(alert.querySelector('a')?.getAttribute('href')).toBe(
      'mailto:help@example.com',
    )
  })

  it('uses the Google login result once the prices are available', async () => {
    window.sessionStorage.setItem(
      'rastro_web_license_oauth_handoff',
      JSON.stringify({
        kind: 'verified',
        flow: 'subscribe',
        email: 'ana@example.com',
        verificationToken: 'token-google',
      }),
    )
    stubRastroApi({ '/billing/plans': { status: 503, body: {} } })
    renderSubscribe('year')
    const retry = await screen.findByRole('button', { name: /tentar de novo/i })
    expect(openCheckout).not.toHaveBeenCalled()

    const requests = stubRastroApi(verifiedReplies)
    fireEvent.click(retry)

    await waitFor(() => expect(openCheckout).toHaveBeenCalledOnce())
    expect(
      requests.find((request) => request.path === '/billing/checkout')?.body,
    ).toMatchObject({
      priceId: 'price_year',
      verificationToken: 'token-google',
    })
  })
})
