'use client'

import { Button } from '@rastrokit/ui/button'
import { AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { Footer } from '@/app/components/footer'
import { Link } from '@/i18n/navigation'
import { readCheckoutInterval } from '@/lib/chosen-interval'

export interface CheckoutCancelViewProps {
  navbar: React.ReactNode
}

const SUBSCRIBE_PATH = '/license/subscribe'

function readRetryPath(): string {
  const interval = readCheckoutInterval()
  if (!interval) return SUBSCRIBE_PATH
  return `${SUBSCRIBE_PATH}?interval=${interval}`
}

// The choice only changes on another page, so there is nothing to listen to.
const neverChanges = () => () => undefined

function CancelContent() {
  const t = useTranslations('cancel')
  const retryPath = React.useSyncExternalStore(
    neverChanges,
    readRetryPath,
    () => SUBSCRIBE_PATH,
  )

  return (
    <div className="container mx-auto max-w-2xl px-6 py-4 lg:px-8">
      <div className="mb-8">
        <div className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium">
          <AlertCircle className="size-3.5" />
          {t('status')}
        </div>

        <h1 className="text-foreground mt-4 text-2xl leading-[1.18] font-semibold tracking-[-0.02em] sm:text-3xl">
          {t('title')}
        </h1>

        <p className="text-muted-foreground mt-2.5 text-sm leading-relaxed">
          {t('subtitle')}
        </p>
      </div>

      <div className="border-border/80 bg-card/60 overflow-hidden rounded-lg border">
        <div className="space-y-2.5 p-6 sm:p-7">
          <h2 className="text-foreground text-sm font-semibold">
            {t('tryAgainTitle')}
          </h2>
          <p className="text-muted-foreground text-xs leading-relaxed">
            {t('tryAgainDesc')}
          </p>
          <p className="border-border/60 text-muted-foreground/80 border-t pt-3 text-xs leading-relaxed">
            {t('supportHelp')}
          </p>
        </div>

        <div className="border-border/70 bg-card/40 flex flex-col items-center gap-3 border-t px-6 py-5 sm:flex-row sm:justify-between">
          <Button
            asChild
            size="sm"
            className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium sm:w-auto"
          >
            <Link href={retryPath}>
              <RefreshCw className="size-3.5" />
              {t('retryCheckout')}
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

export default function CheckoutCancelView({
  navbar,
}: CheckoutCancelViewProps) {
  return (
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      {navbar}
      <main className="flex-1 pt-28 pb-20 sm:pt-32">
        <CancelContent />
      </main>
      <Footer />
    </div>
  )
}
