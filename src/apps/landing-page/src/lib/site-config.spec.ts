import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  getBillingPortalUrl,
  getSupplierDetails,
  getSupportEmail,
} from './site-config'

afterEach(() => vi.unstubAllEnvs())

describe('public site configuration', () => {
  it.each([
    '',
    'http://billing.stripe.com/p/login/test',
    'https://billing.stripe.com.example.net/p/login/test',
    'https://example.net/p/login/test',
    'not an address',
  ])('does not offer the portal for "%s"', (value) => {
    vi.stubEnv('NEXT_PUBLIC_BILLING_PORTAL_URL', value)
    expect(getBillingPortalUrl()).toBeNull()
  })

  it('accepts the Stripe portal login link', () => {
    const portal = 'https://billing.stripe.com/p/login/test_123'
    vi.stubEnv('NEXT_PUBLIC_BILLING_PORTAL_URL', portal)
    expect(getBillingPortalUrl()).toBe(portal)
  })

  it('never fills in contact or supplier data on its own', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPPORT_EMAIL', 'not-an-email')
    vi.stubEnv('NEXT_PUBLIC_SUPPLIER_NAME', ' ')
    vi.stubEnv('NEXT_PUBLIC_SUPPLIER_TAX_ID', undefined)
    vi.stubEnv('NEXT_PUBLIC_SUPPLIER_ADDRESS', '')
    expect(getSupportEmail()).toBeNull()
    expect(getSupplierDetails()).toEqual({
      name: null,
      taxId: null,
      address: null,
    })
  })
})
