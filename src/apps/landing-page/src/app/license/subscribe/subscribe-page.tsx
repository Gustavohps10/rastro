import { Navbar } from '@/app/components/navbar'
import { parseBillingInterval } from '@/lib/plus-pricing'

import { LicenseQueryProvider } from '../license-query-provider'
import {
  loadGoogleConfig,
  loadPlusCatalog,
  resolveVisitor,
} from '../license-server'
import SubscribeView from './subscribe-view'

interface SubscribePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function SubscribePage({
  searchParams,
}: SubscribePageProps) {
  const [visitor, catalog, googleConfig, { interval }] = await Promise.all([
    resolveVisitor(),
    loadPlusCatalog(),
    loadGoogleConfig(),
    searchParams,
  ])

  return (
    <LicenseQueryProvider>
      <SubscribeView
        navbar={<Navbar />}
        locale={visitor.locale}
        currency={visitor.currency}
        initialInterval={parseBillingInterval(interval)}
        initialCatalog={catalog}
        initialGoogleConfig={googleConfig}
      />
    </LicenseQueryProvider>
  )
}
