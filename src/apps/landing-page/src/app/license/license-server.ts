import { headers } from 'next/headers'
import { hasLocale } from 'next-intl'
import { getLocale } from 'next-intl/server'

import { routing, type SiteLocale } from '@/i18n/routing'
import {
  fetchGoogleAuthConfig,
  fetchPlusPlansCatalog,
  type GoogleAuthPublicConfig,
  type PlusPlansCatalog,
} from '@/lib/billing'
import {
  resolveServerSideBillingCurrency,
  type SupportedBillingCurrency,
} from '@/lib/plus-pricing'

async function resolveSiteLocale(): Promise<SiteLocale> {
  const locale = await getLocale()
  if (hasLocale(routing.locales, locale)) return locale
  return routing.defaultLocale
}

/** Cloudflare and Vercel each add their own country header when in front. */
function readCountryCode(headerList: Headers): string | null {
  const cloudflareCountry = headerList.get('cf-ipcountry')
  if (cloudflareCountry) return cloudflareCountry
  return headerList.get('x-vercel-ip-country')
}

export async function resolveVisitor(): Promise<{
  locale: SiteLocale
  currency: SupportedBillingCurrency
}> {
  const [locale, headerList] = await Promise.all([
    resolveSiteLocale(),
    headers(),
  ])

  return {
    locale,
    currency: resolveServerSideBillingCurrency({
      countryCode: readCountryCode(headerList),
      acceptLanguage: headerList.get('accept-language'),
      locale,
    }),
  }
}

/** Null lets the browser try again and explain the failure to the person. */
export async function loadPlusCatalog(): Promise<PlusPlansCatalog | null> {
  const catalog = await fetchPlusPlansCatalog()
  if (catalog.isFailure()) return null
  return catalog.success
}

export async function loadGoogleConfig(): Promise<GoogleAuthPublicConfig | null> {
  const config = await fetchGoogleAuthConfig()
  if (config.isFailure()) return null
  return config.success
}
