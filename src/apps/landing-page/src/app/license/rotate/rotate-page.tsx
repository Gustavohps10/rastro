import { Navbar } from '@/app/components/navbar'

import { LicenseQueryProvider } from '../license-query-provider'
import { loadGoogleConfig } from '../license-server'
import RotateView from './rotate-view'

export default async function RotatePage() {
  const googleConfig = await loadGoogleConfig()

  return (
    <LicenseQueryProvider>
      <RotateView navbar={<Navbar />} initialGoogleConfig={googleConfig} />
    </LicenseQueryProvider>
  )
}
