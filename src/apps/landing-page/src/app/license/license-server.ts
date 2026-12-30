import { headers } from 'next/headers'
import { getLocale } from 'next-intl/server'

import {
  fetchPlusPlansCatalog,
  type PlusPlanCatalogItem,
  resolveServerSideBillingCurrency,
  type SupportedBillingCurrency,
} from '@/lib/billing'

export interface LicenseServerContext {
  locale: string
  currency: SupportedBillingCurrency
  initialPlan: PlusPlanCatalogItem | null
}

export async function resolveLicenseServerContext(
  params?: Promise<{ locale?: string }>,
): Promise<LicenseServerContext> {
  let locale: string | null = null

  if (params) {
    const resolvedParams = await params

    if (resolvedParams.locale) {
      locale = resolvedParams.locale
    }
  }

  if (!locale) {
    try {
      locale = await getLocale()
    } catch {}
  }

  const finalLocale = locale ? locale : 'en'
  const headerList = await headers()
  let countryCode: string | null = null
  const cfCountry = headerList.get('cf-ipcountry')

  if (cfCountry) {
    countryCode = cfCountry
  }

  if (!cfCountry) {
    const vercelCountry = headerList.get('x-vercel-ip-country')

    if (vercelCountry) {
      countryCode = vercelCountry
    }
  }

  const acceptLanguage = headerList.get('accept-language')
  const currency = resolveServerSideBillingCurrency({
    countryCode,
    acceptLanguage,
    locale: finalLocale,
  })

  const catalog = await fetchPlusPlansCatalog()
  let initialPlan: PlusPlanCatalogItem | null = null

  if (catalog) {
    const foundPlan = catalog.plans.find(
      (plan) => plan.interval === 'month' && plan.intervalCount === 1,
    )

    if (foundPlan) {
      initialPlan = foundPlan
    }
  }

  return {
    locale: finalLocale,
    currency,
    initialPlan,
  }
}
