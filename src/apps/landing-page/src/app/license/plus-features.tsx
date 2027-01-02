import { Check } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { getBillingPortalUrl } from '@/lib/site-config'

const FEATURES = ['monthClose', 'addons', 'link', 'devices', 'offline']

export function PlusFeatures() {
  const t = useTranslations('licensePage.checkout.features')
  const features = [...FEATURES]

  // Only promised where the link to do it exists.
  if (getBillingPortalUrl()) features.push('cancelAnytime')

  return (
    <ul className="space-y-2.5 text-xs">
      {features.map((feature) => (
        <li key={feature} className="flex items-start gap-2.5">
          <Check
            className="text-foreground mt-0.5 size-3.5 shrink-0"
            aria-hidden="true"
          />
          <span className="text-foreground">{t(feature)}</span>
        </li>
      ))}
    </ul>
  )
}
