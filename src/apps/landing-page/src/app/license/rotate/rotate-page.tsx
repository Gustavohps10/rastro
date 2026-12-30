import { Navbar } from '@/app/components/navbar'

import RotateView from './rotate-view'

export default async function RotatePage() {
  return <RotateView navbar={<Navbar />} />
}
