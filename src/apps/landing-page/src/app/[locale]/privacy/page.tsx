import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { LegalPage } from '@/app/components/legal-page'
import {
  SupplierIdentification,
  SupportContact,
} from '@/app/components/support-contact'

const sectionsBeforeTable = ['desktop', 'integrations', 'website']
const sectionsAfterTable = ['providers', 'retention', 'rights']

const treatments = [
  'email',
  'license',
  'payment',
  'installation',
  'codes',
  'google',
  'googleMeet',
  'peers',
  'access',
]

const treatmentFields = ['purpose', 'basis', 'retention', 'recipients']

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('privacy')
  return { title: t('title'), description: t('intro') }
}

export default async function PrivacyPage() {
  const t = await getTranslations('privacy')

  const toTextSection = (section: string) => ({
    id: section,
    title: t(`${section}.title`),
    content: <p>{t(`${section}.body`)}</p>,
  })

  return (
    <LegalPage
      title={t('title')}
      intro={t('intro')}
      updated={t('updated')}
      updatedOn="2027-01-01"
      sections={[
        ...sectionsBeforeTable.map(toTextSection),
        {
          id: 'licensing',
          title: t('licensing.title'),
          content: (
            <>
              <p>{t('licensing.body')}</p>
              <ul className="space-y-3">
                {treatments.map((treatment) => (
                  <li
                    key={treatment}
                    className="border-border/60 rounded-lg border p-4"
                  >
                    <h3 className="text-foreground text-sm font-semibold">
                      {t(`licensing.${treatment}.data`)}
                    </h3>
                    <dl className="mt-2.5 grid gap-x-4 gap-y-1.5 text-xs leading-relaxed sm:grid-cols-[8rem_1fr]">
                      {treatmentFields.map((field) => (
                        <div key={field} className="contents">
                          <dt className="text-foreground font-medium">
                            {t(`licensing.fields.${field}`)}
                          </dt>
                          <dd>{t(`licensing.${treatment}.${field}`)}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          ),
        },
        ...sectionsAfterTable.map(toTextSection),
        {
          id: 'privacy-contact',
          title: t('contact.title'),
          content: (
            <>
              <p>{t('contact.body')}</p>
              <SupportContact />
              <SupplierIdentification />
            </>
          ),
        },
      ]}
    />
  )
}
