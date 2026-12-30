'use client'

import { Button } from '@rastrokit/ui/button'
import {
  ArrowRight,
  Building2,
  Check,
  Download,
  KeyRound,
  ShieldAlert,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import * as React from 'react'

import { Footer } from '@/app/components/footer'
import { Link } from '@/i18n/navigation'
import {
  fetchPlusPlansCatalog,
  findCurrencyOption,
  formatFreePrice,
  formatUnitAmount,
  type PlusPlanCatalogItem,
  type SupportedBillingCurrency,
} from '@/lib/billing'

export interface LicenseViewProps {
  navbar: React.ReactNode
  initialCurrency?: SupportedBillingCurrency
  initialPlan?: PlusPlanCatalogItem | null
}

function LicenseViewInner({
  initialCurrency,
  initialPlan,
}: {
  initialCurrency?: SupportedBillingCurrency
  initialPlan?: PlusPlanCatalogItem | null
}) {
  const t = useTranslations('licensePage')
  const tPricing = useTranslations('pricing')
  const locale = useLocale()

  let currency: SupportedBillingCurrency = 'usd'

  if (initialCurrency) {
    currency = initialCurrency
  }

  if (!initialCurrency && locale === 'pt-br') {
    currency = 'brl'
  }

  const [stripePlan, setStripePlan] =
    React.useState<PlusPlanCatalogItem | null>(() => {
      if (initialPlan) return initialPlan
      return null
    })

  React.useEffect(() => {
    if (stripePlan) return
    let isMounted = true

    fetchPlusPlansCatalog().then((catalog) => {
      if (!isMounted || !catalog) return
      const firstPlan = catalog.plans.find(
        (plan) => plan.interval === 'month' && plan.intervalCount === 1,
      )

      if (firstPlan) {
        setStripePlan(firstPlan)
      }
    })

    return () => {
      isMounted = false
    }
  }, [stripePlan])

  let formattedPrice = '$7'

  if (currency === 'brl') {
    formattedPrice = 'R$ 19,90'
  }

  if (stripePlan) {
    const opt = findCurrencyOption(stripePlan, currency)

    if (opt) {
      formattedPrice = formatUnitAmount(opt.unitAmount, currency)
    }
  }

  return (
    <div className="container mx-auto max-w-6xl px-6 py-6 lg:px-8">
      {/* Linear-style 2-line Stacked Editorial Header */}
      <div className="mb-10 max-w-4xl">
        <h1 className="text-foreground text-2xl leading-[1.18] font-semibold tracking-[-0.02em] sm:text-3xl lg:text-[38px]">
          {tPricing('title')}
          <span className="text-muted-foreground mt-1.5 block text-xl font-normal sm:text-2xl">
            {tPricing('subtitle')}
          </span>
        </h1>
      </div>

      {/* Unified Linear 1px-Hairline 3-Plan Grid */}
      <div className="border-border/80 bg-card/60 mb-10 overflow-hidden rounded-xl border">
        <div className="divide-border/70 grid grid-cols-1 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
          {/* Plan 1: Free Open-Core */}
          <div className="bg-card/40 flex flex-col justify-between p-7">
            <div>
              <div className="mb-5">
                <span className="border-border/80 bg-muted/50 text-muted-foreground rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase">
                  Open Core
                </span>
                <h2 className="text-foreground mt-3 text-lg font-semibold tracking-tight">
                  {tPricing('freePlan.name')}
                </h2>
                <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                  {tPricing('freePlan.description')}
                </p>
              </div>

              <div className="border-border/60 border-t py-4">
                <div className="flex items-baseline gap-1">
                  <span className="text-foreground text-3xl font-semibold tracking-tight">
                    {formatFreePrice(currency)}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {tPricing('freePlan.period')}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('freePlan.features.desktop')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('freePlan.features.persistence')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('freePlan.features.shortcuts')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('freePlan.features.community')}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Button
                asChild
                variant="outline"
                size="sm"
                className="w-full gap-1.5 text-xs font-medium"
              >
                <Link href="/download">
                  <Download className="size-3.5" />
                  {tPricing('downloadFree')}
                </Link>
              </Button>
            </div>
          </div>

          {/* Plan 2: Rastro Plus */}
          <div className="bg-muted/20 flex flex-col justify-between p-7">
            <div>
              <div className="mb-5">
                <span className="bg-foreground text-background rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase">
                  {tPricing('plusPlan.badge')}
                </span>
                <h2 className="text-foreground mt-3 text-lg font-semibold tracking-tight">
                  Rastro Plus
                </h2>
                <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                  {tPricing('plusPlan.description')}
                </p>
              </div>

              <div className="border-border/60 border-t py-4">
                <div className="flex items-baseline gap-1">
                  <span className="text-foreground text-3xl font-semibold tracking-tight">
                    {formattedPrice}
                  </span>
                  <span className="text-muted-foreground text-xs">
                    {tPricing('plusPlan.period')}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-foreground font-medium">
                    {t('checkout.features.addons')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-foreground font-medium">
                    {t('checkout.features.devices')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-foreground font-medium">
                    {t('checkout.features.sync')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-foreground font-medium">
                    {t('checkout.features.offline')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-foreground font-medium">
                    {t('checkout.features.cancelAnytime')}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Button
                asChild
                size="sm"
                className="bg-foreground text-background hover:bg-foreground/90 w-full gap-1.5 text-xs font-medium"
              >
                <Link href="/license/subscribe">
                  {t('checkout.cardTitle')}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </div>
          </div>

          {/* Plan 3: Teams & Consultancies */}
          <div className="bg-card/40 flex flex-col justify-between p-7">
            <div>
              <div className="mb-5">
                <span className="border-border/80 bg-muted/50 text-muted-foreground rounded-md border px-2 py-0.5 font-mono text-[10px] font-medium uppercase">
                  {tPricing('soon')}
                </span>
                <h2 className="text-foreground mt-3 text-lg font-semibold tracking-tight">
                  {tPricing('team.name')}
                </h2>
                <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                  {tPricing('team.description')}
                </p>
              </div>

              <div className="border-border/60 border-t py-4">
                <div className="flex h-9 items-center">
                  <span className="text-muted-foreground text-sm font-medium">
                    {tPricing('comingSoon')}
                  </span>
                </div>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-start gap-2.5">
                  <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('team.workspaces')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('team.capacity')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('team.reports')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('enterprise.infrastructure')}
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Check className="text-muted-foreground mt-0.5 size-3.5 shrink-0" />
                  <span className="text-muted-foreground">
                    {tPricing('enterprise.sso')}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-8">
              <Button
                variant="outline"
                size="sm"
                disabled
                className="w-full gap-1.5 text-xs font-medium opacity-60"
              >
                <Building2 className="size-3.5" />
                {tPricing('comingSoon')}
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Self-service links to dedicated pages */}
      <div className="border-border/80 bg-card/40 divide-border/70 divide-y overflow-hidden rounded-xl border">
        <div className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center sm:p-7">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <KeyRound className="text-muted-foreground size-4" />
              <h3 className="text-foreground text-sm font-semibold">
                {t('recoverSection.title')}
              </h3>
            </div>
            <p className="text-muted-foreground text-sm">
              {t('recoverSection.desc')}
            </p>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5 text-xs font-medium"
          >
            <Link href="/license/recover">
              {t('recoverSection.actionBtn')}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>

        <div className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center sm:p-7">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ShieldAlert className="text-muted-foreground size-4" />
              <h3 className="text-foreground text-sm font-semibold">
                {t('rotateSection.title')}
              </h3>
            </div>
            <p className="text-muted-foreground text-sm">
              {t('rotateSection.desc')}
            </p>
          </div>

          <Button
            asChild
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5 text-xs font-medium"
          >
            <Link href="/license/rotate">
              {t('rotateSection.actionBtn')}
              <ArrowRight className="size-3.5" />
            </Link>
          </Button>
        </div>
      </div>
    </div>
  )
}

export default function LicenseView({
  navbar,
  initialCurrency,
  initialPlan,
}: LicenseViewProps) {
  return (
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      {navbar}
      <main className="flex-1 pt-28 pb-20 sm:pt-32">
        <LicenseViewInner
          initialCurrency={initialCurrency}
          initialPlan={initialPlan}
        />
      </main>
      <Footer />
    </div>
  )
}
