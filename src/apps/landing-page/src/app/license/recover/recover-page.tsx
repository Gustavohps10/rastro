import { Navbar } from '@/app/components/navbar'

import { LicenseQueryProvider } from '../license-query-provider'
import { loadGoogleConfig } from '../license-server'
import RecoverView from './recover-view'

export default async function RecoverPage() {
  const googleConfig = await loadGoogleConfig()

  return (
    <LicenseQueryProvider>
      <RecoverView navbar={<Navbar />} initialGoogleConfig={googleConfig} />
    </LicenseQueryProvider>
  )
}
