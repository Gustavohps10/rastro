import { Navbar } from '@/app/components/navbar'

import { resolveLicenseServerContext } from '../license-server'
import SubscribeView from './subscribe-view'

interface SubscribePageProps {
  params?: Promise<{ locale?: string }>
}

export default async function SubscribePage(props: SubscribePageProps) {
  const { currency, initialPlan, googleClientId } =
    await resolveLicenseServerContext(props.params)

  return (
    <SubscribeView
      navbar={<Navbar />}
      initialCurrency={currency}
      initialPlan={initialPlan}
      initialGoogleClientId={googleClientId}
    />
  )
}
