import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  catalogBody,
  emailCodeReplies,
  stubRastroApi,
} from '@/test-support/landing-render'

import {
  createPlusCheckout,
  fetchPlusPlansCatalog,
  recoverLicensesApi,
  rotateLicenseKeyApi,
  sendEmailVerificationCode,
  verifyEmailVerificationCode,
} from './billing'

const checkoutInput = {
  priceId: 'price_year',
  currency: 'brl' as const,
  locale: 'pt-br' as const,
  email: 'ana@example.com',
  verificationToken: 'token-1',
}

afterEach(() => vi.unstubAllGlobals())

describe('licensing API client', () => {
  it('reads the error code sent by the API in every operation', async () => {
    const reply = { status: 429, body: { code: 'TOO_MANY_REQUESTS' } }
    stubRastroApi({
      '/billing/auth/send-code': reply,
      '/billing/auth/verify-code': reply,
      '/billing/licenses/recover': reply,
      '/billing/licenses/rotate': reply,
      '/billing/checkout': reply,
    })

    const failures = [
      (await sendEmailVerificationCode('ana@example.com')).failure,
      (await verifyEmailVerificationCode('ana@example.com', '123456')).failure,
      (await recoverLicensesApi('ana@example.com', 'token-1')).failure,
      (await rotateLicenseKeyApi('ana@example.com', 'lic-1', 'token-1'))
        .failure,
      (await createPlusCheckout(checkoutInput)).failure,
    ]

    for (const failure of failures) {
      expect(failure.messageKey).toBe('TOO_MANY_REQUESTS')
      expect(failure.statusCode).toBe(429)
    }
  })

  it('accepts the code replies exactly as the API sends them', async () => {
    stubRastroApi(emailCodeReplies)

    const sent = await sendEmailVerificationCode('ana@example.com')
    const verified = await verifyEmailVerificationCode(
      'ana@example.com',
      '123456',
    )

    expect(sent.isSuccess()).toBe(true)
    expect(verified.success).toBe('token-1')
  })

  it('reports a lost connection without throwing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('offline'))),
    )

    const catalog = await fetchPlusPlansCatalog()

    expect(catalog.failure.messageKey).toBe('NETWORK_ERROR')
  })

  it.each([
    ['a missing price list', { trialDays: 7 }],
    ['a plan without prices', { trialDays: 7, plans: [{ priceId: 'p' }] }],
    ['a catalog without the trial length', { plans: catalogBody.plans }],
  ])('refuses %s', async (name, body) => {
    expect(name).not.toBe('')
    stubRastroApi({ '/billing/plans': { status: 200, body } })

    const catalog = await fetchPlusPlansCatalog()

    expect(catalog.failure.messageKey).toBe('INVALID_API_RESPONSE')
  })

  it('caches the catalog and limits how long it waits', async () => {
    stubRastroApi({ '/billing/plans': { status: 200, body: catalogBody } })

    await fetchPlusPlansCatalog()

    const init = vi.mocked(fetch).mock.calls.at(0)?.[1]
    expect(init?.next).toEqual({ revalidate: 300 })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(init?.cache).toBeUndefined()
  })

  it('sends only the fields of the checkout contract', async () => {
    const requests = stubRastroApi({
      '/billing/checkout': {
        status: 200,
        body: {
          sessionId: 'cs_1',
          url: 'https://checkout.stripe.com/c/pay/cs_1',
          trialDays: null,
        },
      },
    })

    const session = await createPlusCheckout(checkoutInput)

    expect(session.success.trialDays).toBeNull()
    expect(requests.map((request) => request.body)).toEqual([checkoutInput])
  })

  it.each([
    'http://checkout.stripe.com/c/pay/cs_1',
    'https://checkout.stripe.com.example.net/pay',
    'https://example.net/checkout.stripe.com',
    'javascript:alert(1)',
  ])('refuses the checkout address %s', async (url) => {
    stubRastroApi({
      '/billing/checkout': {
        status: 200,
        body: { sessionId: 'cs_1', url, trialDays: 7 },
      },
    })

    const session = await createPlusCheckout(checkoutInput)

    expect(session.failure.messageKey).toBe('INVALID_API_RESPONSE')
  })

  it('treats "no active license" as an empty list', async () => {
    stubRastroApi({
      '/billing/licenses/recover': {
        status: 404,
        body: { code: 'NO_ACTIVE_LICENSES_FOUND' },
      },
    })

    const recovered = await recoverLicensesApi('ana@example.com', 'token-1')

    expect(recovered.success).toEqual({
      licenses: [],
      emailDispatched: false,
      verificationToken: null,
    })
  })
})
