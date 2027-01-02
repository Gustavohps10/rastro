import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { legalLinkClassName } from '@/app/components/legal-link-class'
import { LegalPage } from '@/app/components/legal-page'
import { ManageSubscriptionLink } from '@/app/components/manage-subscription-link'
import { SupportContact } from '@/app/components/support-contact'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('withdrawal')
  return { title: t('title'), description: t('intro') }
}

export default async function WithdrawalPage() {
  const t = await getTranslations('withdrawal')

  return (
    <LegalPage
      title={t('title')}
      intro={t('intro')}
      updated={t('updated')}
      updatedOn="2027-01-01"
      sections={[
        {
          id: 'deadline',
          title: t('deadline.title'),
          content: <p>{t('deadline.body')}</p>,
        },
        {
          id: 'request',
          title: t('request.title'),
          content: (
            <>
              <p>{t('request.body')}</p>
              <SupportContact />
            </>
          ),
        },
        {
          id: 'refund',
          title: t('refund.title'),
          content: <p>{t('refund.body')}</p>,
        },
        {
          id: 'renewals',
          title: t('renewals.title'),
          content: (
            <>
              <p>{t('renewals.body')}</p>
              <ManageSubscriptionLink className={legalLinkClassName} />
            </>
          ),
        },
      ]}
    />
  )
}
