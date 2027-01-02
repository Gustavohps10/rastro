import { describe, expect, it } from 'vitest'

import { catalogBody } from '@/test-support/landing-render'

import type { PlusPlansCatalog } from './billing'
import {
  calculateFreeMonths,
  formatUnitAmount,
  listPlusOffers,
  parseBillingInterval,
  resolveServerSideBillingCurrency,
} from './plus-pricing'

const catalog = catalogBody as PlusPlansCatalog

describe('Plus offers', () => {
  it('lists monthly before yearly with the amount of the chosen currency', () => {
    expect(listPlusOffers(catalog, 'brl')).toEqual([
      { priceId: 'price_month', interval: 'month', unitAmount: 3900 },
      { priceId: 'price_year', interval: 'year', unitAmount: 39000 },
    ])
  })

  it('never relabels an amount from another currency', () => {
    const usdOnly: PlusPlansCatalog = {
      trialDays: 7,
      plans: catalog.plans.map((plan) => ({
        ...plan,
        currencyOptions: [{ currency: 'usd', unitAmount: 900 }],
      })),
    }
    expect(listPlusOffers(usdOnly, 'brl')).toEqual([])
  })

  it('calculates the free months of the yearly plan from the prices', () => {
    const monthly = { priceId: 'm', interval: 'month' as const }
    const yearly = { priceId: 'y', interval: 'year' as const }

    expect(calculateFreeMonths(listPlusOffers(catalog, 'brl'))).toBe(2)
    expect(calculateFreeMonths(listPlusOffers(catalog, 'usd'))).toBe(2)
    expect(
      calculateFreeMonths([
        { ...monthly, unitAmount: 1000 },
        { ...yearly, unitAmount: 13_000 },
      ]),
    ).toBe(0)
    expect(calculateFreeMonths([{ ...yearly, unitAmount: 9000 }])).toBe(0)
  })

  it('formats whole amounts without cents', () => {
    expect(formatUnitAmount(3900, 'brl').replace(/\s/g, ' ')).toBe('R$ 39')
    expect(formatUnitAmount(3950, 'brl').replace(/\s/g, ' ')).toBe('R$ 39,50')
    expect(formatUnitAmount(900, 'usd')).toBe('$9')
  })

  it('accepts only the two intervals from the address', () => {
    expect(parseBillingInterval('year')).toBe('year')
    expect(parseBillingInterval('price_other')).toBe('month')
    expect(parseBillingInterval(['year', 'month'])).toBe('month')
    expect(parseBillingInterval(undefined)).toBe('month')
  })
})

describe('resolveServerSideBillingCurrency', () => {
  const visitor = { countryCode: null, acceptLanguage: null, locale: 'en' }

  it('uses reais for Brazil and for Brazilian Portuguese', () => {
    expect(
      resolveServerSideBillingCurrency({ ...visitor, countryCode: 'br' }),
    ).toBe('brl')
    expect(
      resolveServerSideBillingCurrency({ ...visitor, locale: 'pt-br' }),
    ).toBe('brl')
    expect(
      resolveServerSideBillingCurrency({
        ...visitor,
        acceptLanguage: 'pt-BR,pt;q=0.9,en-US;q=0.8',
      }),
    ).toBe('brl')
  })

  it('uses dollars for everyone else', () => {
    expect(
      resolveServerSideBillingCurrency({
        countryCode: 'US',
        acceptLanguage: 'en-US,en;q=0.9',
        locale: 'en',
      }),
    ).toBe('usd')
  })
})
