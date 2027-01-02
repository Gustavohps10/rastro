import { useTranslations } from 'next-intl'

import { getBillingPortalUrl } from '@/lib/site-config'

/** Stripe asks for the email itself, so nothing personal goes in the address. */
export function ManageSubscriptionLink({ className }: { className: string }) {
  const t = useTranslations('licensePage.manageSection')
  const portalUrl = getBillingPortalUrl()

  if (!portalUrl) return null

  return (
    <a
      href={portalUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      {t('actionBtn')}
    </a>
  )
}
