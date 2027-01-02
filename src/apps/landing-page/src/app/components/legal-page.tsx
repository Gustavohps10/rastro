import * as React from 'react'

import { Footer } from '@/app/components/footer'
import { Navbar } from '@/app/components/navbar'

export interface LegalPageProps {
  title: string
  intro: string
  updated: string
  updatedOn: string
  sections: LegalPageSection[]
}

export interface LegalPageSection {
  id: string
  title: string
  content: React.ReactNode
}

export function LegalPage({
  title,
  intro,
  updated,
  updatedOn,
  sections,
}: LegalPageProps) {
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
            <time dateTime={updatedOn}>{updated}</time>
          </span>

          <h1 className="text-foreground mt-4 text-3xl leading-[1.15] font-semibold tracking-[-0.02em] sm:text-4xl">
            {title}
          </h1>

          <p className="text-muted-foreground mt-3 text-sm leading-relaxed sm:text-base">
            {intro}
          </p>
        </div>

        <div className="border-border/80 bg-card/50 divide-border/70 divide-y overflow-hidden rounded-lg border">
          {sections.map((section, index) => (
            <section
              key={section.id}
              aria-labelledby={section.id}
              className="p-6 sm:p-7"
            >
              <div className="flex items-baseline gap-3">
                <span
                  aria-hidden="true"
                  className="text-muted-foreground/70 font-mono text-xs"
                >
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2
                  id={section.id}
                  className="text-foreground text-base font-semibold tracking-tight"
                >
                  {section.title}
                </h2>
              </div>
              <div className="text-muted-foreground mt-2.5 space-y-3 text-sm leading-relaxed">
                {section.content}
              </div>
            </section>
          ))}
        </div>
      </main>

      <Footer />
    </div>
  )
}
