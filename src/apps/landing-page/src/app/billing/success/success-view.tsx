'use client'

import { Button } from '@rastrokit/ui/button'
import { ArrowLeft, Download, MailCheck } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { Footer } from '@/app/components/footer'
import { ManageSubscriptionLink } from '@/app/components/manage-subscription-link'
import { Link } from '@/i18n/navigation'

/** Only chooses the text. It proves nothing and grants nothing. */
export type CheckoutKind = 'trial' | 'paid'

export interface CheckoutSuccessViewProps {
  navbar: React.ReactNode
  kind: CheckoutKind
}

function SuccessContent({ kind }: { kind: CheckoutKind }) {
  const t = useTranslations('success')

  return (
    <div className="container mx-auto max-w-4xl px-6 py-4 lg:px-8">
      <div className="mb-8 max-w-2xl">
        <div className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium">
          <MailCheck className="size-3.5" aria-hidden="true" />
          {t(`${kind}.status`)}
        </div>

        <h1 className="text-foreground mt-4 text-2xl leading-[1.18] font-semibold tracking-[-0.02em] sm:text-3xl lg:text-[36px]">
          {t(`${kind}.title`)}
        </h1>

        <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed sm:text-base">
          {t(`${kind}.subtitle`)}
        </p>

        <ManageSubscriptionLink className="text-foreground mt-3 inline-block text-sm underline underline-offset-4 transition-colors hover:opacity-80" />
      </div>

      {/* Unified Linear 1px-hairline activation guide */}
      <div className="border-border/80 bg-card/60 overflow-hidden rounded-lg border">
        <div className="border-border/70 border-b px-6 py-4">
          <h2 className="text-muted-foreground font-mono text-[11px] font-medium tracking-wider uppercase">
            {t('activateTitle')}
          </h2>
        </div>

        <div className="divide-border/70 grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="p-6">
            <span className="border-border/80 bg-muted/50 text-foreground inline-flex size-7 items-center justify-center rounded-md border font-mono text-xs font-semibold">
              01
            </span>
            <h3 className="text-foreground mt-4 text-sm font-semibold">
              {t('step1Title')}
            </h3>
            <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
              {t('step1Desc')}
            </p>
          </div>

          <div className="p-6">
            <span className="border-border/80 bg-muted/50 text-foreground inline-flex size-7 items-center justify-center rounded-md border font-mono text-xs font-semibold">
              02
            </span>
            <h3 className="text-foreground mt-4 text-sm font-semibold">
              {t('step2Title')}
            </h3>
            <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
              {t('step2Desc')}
            </p>
          </div>

          <div className="p-6">
            <span className="border-border/80 bg-muted/50 text-foreground inline-flex size-7 items-center justify-center rounded-md border font-mono text-xs font-semibold">
              03
            </span>
            <h3 className="text-foreground mt-4 text-sm font-semibold">
              {t('step3Title')}
            </h3>
            <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
              {t('step3Desc')}
            </p>
          </div>
        </div>

        <div className="border-border/70 bg-card/40 flex flex-col items-center gap-3 border-t px-6 py-5 sm:flex-row sm:justify-between">
          <Button
            asChild
            size="sm"
            className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium sm:w-auto"
          >
            <Link href="/download">
              <Download className="size-3.5" />
              {t('downloadDesktop')}
            </Link>
          </Button>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full gap-2 text-xs font-medium sm:w-auto"
          >
            <Link href="/">
              <ArrowLeft className="size-3.5" />
              {t('backHome')}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function CheckoutSuccessView({
  navbar,
  kind,
}: CheckoutSuccessViewProps) {
  return (
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      {navbar}
      <main className="flex-1 pt-28 pb-20 sm:pt-32">
        <SuccessContent kind={kind} />
      </main>
      <Footer />
    </div>
  )
}
