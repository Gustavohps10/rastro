import { redirect } from 'next/navigation'

import { Navbar } from '@/app/components/navbar'

import { resolveLicenseServerContext } from './license-server'
import LicenseView from './license-view'

interface LicensePageProps {
  params?: Promise<{ locale?: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

export default async function LicensePage(props: LicensePageProps) {
  const { locale, currency, initialPlan } = await resolveLicenseServerContext(
    props.params,
  )

  if (props.searchParams) {
    const resolvedSearch = await props.searchParams
    const action = resolvedSearch.action

    if (action === 'checkout') {
      redirect(`/${locale}/license/subscribe`)
    }

    if (action === 'recover') {
      redirect(`/${locale}/license/recover`)
    }

    if (action === 'rotate') {
      redirect(`/${locale}/license/rotate`)
    }
  }

  return (
    <LicenseView
      navbar={<Navbar />}
      initialCurrency={currency}
      initialPlan={initialPlan}
    />
  )
}
