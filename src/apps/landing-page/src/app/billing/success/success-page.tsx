import { Navbar } from '@/app/components/navbar'

import CheckoutSuccessView, { type CheckoutKind } from './success-view'

interface CheckoutSuccessPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function resolveCheckoutKind(
  value: string | string[] | undefined,
): CheckoutKind {
  if (value === 'trial') return 'trial'
  return 'paid'
}

export default async function CheckoutSuccessPage({
  searchParams,
}: CheckoutSuccessPageProps) {
  const { kind } = await searchParams

  return (
    <CheckoutSuccessView navbar={<Navbar />} kind={resolveCheckoutKind(kind)} />
  )
}
