import { redirect } from 'next/navigation'

import { Navbar } from '@/app/components/navbar'

import { LicenseQueryProvider } from './license-query-provider'
import { loadPlusCatalog, resolveVisitor } from './license-server'
import LicenseView from './license-view'

interface LicensePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function LicensePage({ searchParams }: LicensePageProps) {
  const [visitor, { action }] = await Promise.all([
    resolveVisitor(),
    searchParams,
  ])

  if (action === 'checkout') redirect(`/${visitor.locale}/license/subscribe`)
  if (action === 'recover') redirect(`/${visitor.locale}/license/recover`)
  if (action === 'rotate') redirect(`/${visitor.locale}/license/rotate`)

  const catalog = await loadPlusCatalog()

  return (
    <LicenseQueryProvider>
      <LicenseView
        navbar={<Navbar />}
        currency={visitor.currency}
        initialCatalog={catalog}
      />
    </LicenseQueryProvider>
  )
}
