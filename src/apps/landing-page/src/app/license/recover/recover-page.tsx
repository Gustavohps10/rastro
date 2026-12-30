import { Navbar } from '@/app/components/navbar'
import { fetchGoogleAuthConfig } from '@/lib/billing'

import RecoverView from './recover-view'

export default async function RecoverPage() {
  const googleConfig = await fetchGoogleAuthConfig()

  return (
    <RecoverView
      navbar={<Navbar />}
      initialGoogleClientId={googleConfig.clientId}
    />
  )
}
