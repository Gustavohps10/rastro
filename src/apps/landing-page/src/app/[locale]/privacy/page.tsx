import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import { Footer } from '@/app/components/footer'
import { Navbar } from '@/app/components/navbar'

const sections = [
  'desktop',
  'integrations',
  'website',
  'licensing',
  'retention',
  'rights',
]

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('privacy')
  return { title: t('title'), description: t('intro') }
}

export default async function PrivacyPage() {
  const t = await getTranslations('privacy')

  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pt-28 pb-16 sm:px-8">
        <h1 className="text-foreground text-3xl font-semibold tracking-tight sm:text-4xl">
          {t('title')}
        </h1>
        <p className="text-muted-foreground mt-3 text-sm">
          <time dateTime="2026-12-08">{t('updated')}</time>
        </p>
        <p className="text-foreground mt-6 leading-relaxed">{t('intro')}</p>
        <div className="mt-10 space-y-8">
          {sections.map((section) => (
            <section key={section} aria-labelledby={section}>
              <h2
                id={section}
                className="text-foreground text-lg font-semibold"
              >
                {t(`${section}.title`)}
              </h2>
              <p className="text-muted-foreground mt-2 leading-relaxed">
                {t(`${section}.body`)}
              </p>
            </section>
          ))}
          <section aria-labelledby="privacy-contact">
            <h2
              id="privacy-contact"
              className="text-foreground text-lg font-semibold"
            >
              {t('contact.title')}
            </h2>
            <p className="text-muted-foreground mt-2 leading-relaxed">
              {t.rich('contact.body', {
                contact: (label) => (
                  <a
                    href="https://github.com/Gustavohps10"
                    className="text-primary underline underline-offset-4"
                  >
                    {label}
                  </a>
                ),
                issues: (label) => (
                  <a
                    href="https://github.com/Gustavohps10/rastro/issues"
                    className="text-primary underline underline-offset-4"
                  >
                    {label}
                  </a>
                ),
              })}
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </>
  )
}
