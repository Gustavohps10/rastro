'use client'

import { useTranslations } from 'next-intl'

import { Link } from '@/i18n/navigation'
import {
  formatUnitAmount,
  type PlusOffer,
  type SupportedBillingCurrency,
} from '@/lib/plus-pricing'

export interface SubscriptionNoticeProps {
  offer: PlusOffer | null
  currency: SupportedBillingCurrency
  trialDays: number
}

const linkClassName =
  'text-foreground underline underline-offset-4 transition-colors hover:opacity-80'

export function SubscriptionNotice({
  offer,
  currency,
  trialDays,
}: SubscriptionNoticeProps) {
  const t = useTranslations('licensePage.notice')
  const tPlans = useTranslations('licensePage.plans')

  if (!offer) return null

  const price = `${formatUnitAmount(offer.unitAmount, currency)}${tPlans(`period.${offer.interval}`)}`

  return (
    <div className="text-muted-foreground space-y-2 text-xs leading-relaxed">
      {trialDays > 0 && <p>{t('trial', { days: trialDays, price })}</p>}
      {trialDays === 0 && <p>{t('paid', { price })}</p>}
      <p>{t('platform')}</p>
      <p>
        {t.rich('conditions', {
          terms: (label) => (
            <Link href="/terms" target="_blank" className={linkClassName}>
              {label}
            </Link>
          ),
          privacy: (label) => (
            <Link href="/privacy" target="_blank" className={linkClassName}>
              {label}
            </Link>
          ),
          withdrawal: (label) => (
            <Link href="/withdrawal" target="_blank" className={linkClassName}>
              {label}
            </Link>
          ),
        })}
      </p>
    </div>
  )
}
