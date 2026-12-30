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
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      <Navbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pt-28 pb-20 sm:pt-32 lg:px-8">
        <div className="mb-10">
          <span className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-[11px] font-medium">
            <time dateTime="2026-12-08">{t('updated')}</time>
          </span>

          <h1 className="text-foreground mt-4 text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl">
            {t('title')}
          </h1>

          <p className="text-muted-foreground mt-3 text-sm leading-relaxed sm:text-base">
            {t('intro')}
          </p>
        </div>

        <div className="border-border/80 bg-card/50 divide-border/70 divide-y overflow-hidden rounded-xl border">
          {sections.map((section, index) => (
            <section
              key={section}
              aria-labelledby={section}
              className="p-6 sm:p-7"
            >
              <div className="flex items-baseline gap-3">
                <span className="text-muted-foreground/70 font-mono text-xs">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2
                  id={section}
                  className="text-foreground text-base font-semibold tracking-tight"
                >
                  {t(`${section}.title`)}
                </h2>
              </div>
              <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed">
                {t(`${section}.body`)}
              </p>
            </section>
          ))}

          <section aria-labelledby="privacy-contact" className="p-6 sm:p-7">
            <div className="flex items-baseline gap-3">
              <span className="text-muted-foreground/70 font-mono text-xs">
                {String(sections.length + 1).padStart(2, '0')}
              </span>
              <h2
                id="privacy-contact"
                className="text-foreground text-base font-semibold tracking-tight"
              >
                {t('contact.title')}
              </h2>
            </div>
            <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed">
              {t.rich('contact.body', {
                contact: (label) => (
                  <a
                    href="https://github.com/Gustavohps10"
                    target="_blank"
                    rel="noreferrer"
                    className="text-foreground underline underline-offset-4 transition-colors hover:opacity-80"
                  >
                    {label}
                  </a>
                ),
                issues: (label) => (
                  <a
                    href="https://github.com/Gustavohps10/rastro/issues"
                    target="_blank"
                    rel="noreferrer"
                    className="text-foreground underline underline-offset-4 transition-colors hover:opacity-80"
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
    </div>
  )
}
