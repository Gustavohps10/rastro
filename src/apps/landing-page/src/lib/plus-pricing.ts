import { z } from 'zod'

import type { PlusPlansCatalog } from './billing'

export type SupportedBillingCurrency = 'brl' | 'usd'

const billingIntervalSchema = z.enum(['month', 'year'])
export type BillingInterval = z.infer<typeof billingIntervalSchema>

export interface PlusOffer {
  priceId: string
  interval: BillingInterval
  unitAmount: number
}

export interface ResolveBillingCurrencyInput {
  countryCode: string | null
  acceptLanguage: string | null
  locale: string
}

export function resolveServerSideBillingCurrency(
  input: ResolveBillingCurrencyInput,
): SupportedBillingCurrency {
  if (input.countryCode?.trim().toUpperCase() === 'BR') return 'brl'
  if (input.locale === 'pt-br') return 'brl'
  if (input.acceptLanguage?.toLowerCase().includes('pt-br')) return 'brl'
  return 'usd'
}

export function findBillingInterval(
  value: string | string[] | null | undefined,
): BillingInterval | null {
  const parsed = billingIntervalSchema.safeParse(value)
  if (!parsed.success) return null
  return parsed.data
}

/** The monthly plan is the default choice unless the address asks for yearly. */
export function parseBillingInterval(
  value: string | string[] | undefined,
): BillingInterval {
  const interval = findBillingInterval(value)
  if (!interval) return 'month'
  return interval
}

export function formatUnitAmount(
  unitAmount: number,
  currency: SupportedBillingCurrency,
): string {
  let locale = 'en-US'
  let fractionDigits = 2

  if (currency === 'brl') locale = 'pt-BR'
  if (unitAmount % 100 === 0) fractionDigits = 0

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(unitAmount / 100)
}

/** Offers that can really be bought now in the visitor's currency. */
export function listPlusOffers(
  catalog: PlusPlansCatalog,
  currency: SupportedBillingCurrency,
): PlusOffer[] {
  return billingIntervalSchema.options.flatMap((interval) => {
    const plan = catalog.plans.find(
      (item) => item.interval === interval && item.intervalCount === 1,
    )
    const option = plan?.currencyOptions.find(
      (item) => item.currency.toLowerCase() === currency,
    )
    if (!plan || !option) return []

    return [{ priceId: plan.priceId, interval, unitAmount: option.unitAmount }]
  })
}

/** Whole months saved by paying yearly, calculated from the current prices. */
export function calculateFreeMonths(offers: PlusOffer[]): number {
  const monthly = offers.find((offer) => offer.interval === 'month')
  const yearly = offers.find((offer) => offer.interval === 'year')
  if (!monthly || !yearly || monthly.unitAmount === 0) return 0

  const saved = monthly.unitAmount * 12 - yearly.unitAmount
  return Math.max(0, Math.floor(saved / monthly.unitAmount))
}
