import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { legalLinkClassName } from '@/app/components/legal-link-class'
import { LegalPage } from '@/app/components/legal-page'
import {
  SupplierIdentification,
  SupportContact,
} from '@/app/components/support-contact'
import { Link } from '@/i18n/navigation'

const sections = [
  'openCore',
  'addons',
  'data',
  'plus',
  'trial',
  'billing',
  'cancellation',
  'withdrawal',
  'warranty',
  'changes',
]

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('terms')
  return { title: t('title'), description: t('intro') }
}

export default async function TermsPage() {
  const t = await getTranslations('terms')

  return (
    <LegalPage
      title={t('title')}
      intro={t('intro')}
      updated={t('updated')}
      updatedOn="2027-01-01"
      sections={[
        ...sections.map((section) => ({
          id: section,
          title: t(`${section}.title`),
          content: (
            <p>
              {t.rich(`${section}.body`, {
                plans: (label) => (
                  <Link href="/license" className={legalLinkClassName}>
                    {label}
                  </Link>
                ),
                withdrawal: (label) => (
                  <Link href="/withdrawal" className={legalLinkClassName}>
                    {label}
                  </Link>
                ),
              })}
            </p>
          ),
        })),
        {
          id: 'terms-contact',
          title: t('contact.title'),
          content: (
            <>
              <SupportContact />
              <SupplierIdentification />
            </>
          ),
        },
      ]}
    />
  )
}
