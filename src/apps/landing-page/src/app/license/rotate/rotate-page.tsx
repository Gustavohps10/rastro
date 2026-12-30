import { Navbar } from '@/app/components/navbar'
import { fetchGoogleAuthConfig } from '@/lib/billing'

import RotateView from './rotate-view'

export default async function RotatePage() {
  const googleConfig = await fetchGoogleAuthConfig()

  return (
    <RotateView
      navbar={<Navbar />}
      initialGoogleClientId={googleConfig.clientId}
    />
  )
}
