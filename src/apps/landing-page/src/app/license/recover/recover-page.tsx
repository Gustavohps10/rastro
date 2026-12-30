import { Navbar } from '@/app/components/navbar'

import RecoverView from './recover-view'

export default async function RecoverPage() {
  return <RecoverView navbar={<Navbar />} />
}
