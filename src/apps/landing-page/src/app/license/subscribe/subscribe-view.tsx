'use client'

import { Button } from '@rastrokit/ui/button'
import { Input } from '@rastrokit/ui/input'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import * as React from 'react'

import {
  createPlusCheckout,
  fetchPlusPlansCatalog,
  findCurrencyOption,
  formatUnitAmount,
  type PlusPlanCatalogItem,
  sendEmailVerificationCode,
  type SupportedBillingCurrency,
  verifyEmailVerificationCode,
} from '@/lib/billing'
import { consumeGoogleVerifiedHandoff } from '@/lib/google-web-oauth'

import { GoogleContinueButton } from '../google-continue-button'
import { LicenseFlowShell } from '../license-flow-shell'
import {
  resolveLicenseErrorMessage,
  validateLicenseEmail,
} from '../license-helpers'

export interface SubscribeViewProps {
  navbar: React.ReactNode
  initialCurrency?: SupportedBillingCurrency
  initialPlan?: PlusPlanCatalogItem | null
  initialGoogleClientId?: string | null
}

export default function SubscribeView({
  navbar,
  initialCurrency,
  initialPlan,
  initialGoogleClientId,
}: SubscribeViewProps) {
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

  const [step, setStep] = React.useState<'email' | 'code'>('email')
  const [email, setEmail] = React.useState('')
  const [code, setCode] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (stripePlan) return
    let isMounted = true

    fetchPlusPlansCatalog().then((catalog) => {
      if (!isMounted || !catalog) return
      const monthly = catalog.plans.find(
        (plan) => plan.interval === 'month' && plan.intervalCount === 1,
      )

      if (monthly) {
        setStripePlan(monthly)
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

  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setError(null)
    const normalized = email.trim().toLowerCase()

    if (!validateLicenseEmail(normalized)) {
      setError(t('errors.invalidEmail'))
      return
    }

    setLoading(true)
    const result = await sendEmailVerificationCode(normalized)
    setLoading(false)

    if (!result.ok) {
      setError(resolveLicenseErrorMessage(result.error, t))
      return
    }

    setStep('code')
  }

  const proceedToCheckout = React.useCallback(
    async (verifiedEmail: string, verificationToken: string) => {
      const origin = window.location.origin
      let priceIdToUse: string | undefined

      if (stripePlan) {
        const option = findCurrencyOption(stripePlan, currency)

        if (option) {
          priceIdToUse = stripePlan.priceId
        }
      }

      let successPath = '/billing/success?session_id={CHECKOUT_SESSION_ID}'
      let cancelPath = '/billing/cancel'

      if (locale === 'pt-br') {
        successPath = '/pt-br/billing/success?session_id={CHECKOUT_SESSION_ID}'
        cancelPath = '/pt-br/billing/cancel'
      }

      const outcome = await createPlusCheckout({
        priceId: priceIdToUse,
        currency,
        email: verifiedEmail,
        verificationToken,
        successUrl: `${origin}${successPath}`,
        cancelUrl: `${origin}${cancelPath}`,
      })

      if (!outcome.ok || !outcome.url) {
        setLoading(false)
        setError(resolveLicenseErrorMessage(outcome.error, t))
        return
      }

      window.location.assign(outcome.url)
    },
    [currency, locale, stripePlan, t],
  )

  React.useEffect(() => {
    const handoff = consumeGoogleVerifiedHandoff('subscribe')

    if (!handoff) return

    if (handoff.error) {
      setError(resolveLicenseErrorMessage(handoff.error, t))
      return
    }

    if (handoff.email && handoff.verificationToken) {
      setEmail(handoff.email)
      setLoading(true)
      void proceedToCheckout(handoff.email, handoff.verificationToken)
    }
  }, [proceedToCheckout, t])

  const handleVerifyAndCheckout = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    setError(null)
    const normalizedEmail = email.trim().toLowerCase()
    const trimmedCode = code.trim()

    if (trimmedCode.length !== 6) {
      setError(t('errors.invalidCode'))
      return
    }

    setLoading(true)
    const verifyResult = await verifyEmailVerificationCode(
      normalizedEmail,
      trimmedCode,
    )

    if (!verifyResult.ok || !verifyResult.verificationToken) {
      setLoading(false)
      setError(resolveLicenseErrorMessage(verifyResult.error, t))
      return
    }

    await proceedToCheckout(normalizedEmail, verifyResult.verificationToken)
  }

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge="Rastro Plus"
      title={t('checkout.cardTitle')}
      description={t('checkout.cardDesc')}
      maxWidthClassName="max-w-4xl"
    >
      <div className="border-border/80 bg-card/60 divide-border/70 grid grid-cols-1 divide-y overflow-hidden rounded-xl border md:grid-cols-5 md:divide-x md:divide-y-0">
        {/* Left: 2-Step Verification Form */}
        <div className="p-6 sm:p-8 md:col-span-3">
          {/* Step indicator */}
          <div className="border-border/60 mb-6 flex items-center gap-3 border-b pb-4 font-mono text-[11px]">
            <span
              className={
                step === 'email'
                  ? 'text-foreground font-semibold'
                  : 'text-muted-foreground'
              }
            >
              01 · {t('checkout.emailStep.title')}
            </span>
            <span className="text-muted-foreground/40">/</span>
            <span
              className={
                step === 'code'
                  ? 'text-foreground font-semibold'
                  : 'text-muted-foreground'
              }
            >
              02 · {t('checkout.codeStep.title')}
            </span>
          </div>

          {error && (
            <div className="border-destructive/40 bg-destructive/10 text-destructive mb-5 flex items-start gap-2.5 rounded-lg border p-3 text-xs">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 'email' && (
            <form onSubmit={handleSendCode} className="space-y-5">
              <p className="text-muted-foreground text-xs leading-relaxed">
                {t('checkout.emailStep.desc')}
              </p>

              <div className="space-y-2">
                <label
                  htmlFor="subscribe-email-input"
                  className="text-foreground text-xs font-semibold"
                >
                  {t('checkout.emailStep.label')}
                </label>
                <div className="relative">
                  <Mail className="text-muted-foreground absolute top-2.5 left-3 size-4" />
                  <Input
                    id="subscribe-email-input"
                    type="email"
                    autoFocus
                    required
                    placeholder={t('checkout.emailStep.placeholder')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="pl-9 text-sm"
                    disabled={loading}
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={loading || !email.trim()}
                className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium"
              >
                {loading && <Loader2 className="size-3.5 animate-spin" />}
                {loading
                  ? t('checkout.emailStep.sending')
                  : t('checkout.emailStep.btn')}
                {!loading && <ArrowRight className="size-3.5" />}
              </Button>

              <GoogleContinueButton
                flow="subscribe"
                initialGoogleClientId={initialGoogleClientId}
                disabled={loading}
                onError={(msg) => setError(msg)}
              />
            </form>
          )}

          {step === 'code' && (
            <form onSubmit={handleVerifyAndCheckout} className="space-y-5">
              <div className="border-border/60 bg-muted/30 text-muted-foreground rounded-lg border p-3 text-xs leading-relaxed">
                {t('checkout.codeStep.desc', {
                  email: email.trim().toLowerCase(),
                })}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="subscribe-code-input"
                  className="text-foreground text-xs font-semibold"
                >
                  {t('checkout.codeStep.label')}
                </label>
                <Input
                  id="subscribe-code-input"
                  type="text"
                  autoFocus
                  inputMode="numeric"
                  maxLength={6}
                  required
                  placeholder={t('checkout.codeStep.placeholder')}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className="text-center font-mono text-lg tracking-widest"
                  disabled={loading}
                />
              </div>

              <Button
                type="submit"
                disabled={loading || code.trim().length !== 6}
                className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium"
              >
                {loading && <Loader2 className="size-3.5 animate-spin" />}
                {loading
                  ? t('checkout.codeStep.verifying')
                  : t('checkout.codeStep.btn')}
                {!loading && <CheckCircle2 className="size-3.5" />}
              </Button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setStep('email')
                  }}
                  disabled={loading}
                  className="text-muted-foreground hover:text-foreground underline-offset-4 transition-colors hover:underline"
                >
                  ← {t('checkout.codeStep.changeEmail')}
                </button>

                <button
                  type="button"
                  onClick={() => void handleSendCode()}
                  disabled={loading}
                  className="text-foreground inline-flex items-center gap-1 underline-offset-4 transition-colors hover:underline"
                >
                  <RefreshCw className="size-3" />
                  {t('checkout.codeStep.resend')}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Right: Plan Summary */}
        <div className="bg-card/40 flex flex-col justify-between p-6 sm:p-8 md:col-span-2">
          <div>
            <div className="text-muted-foreground font-mono text-[10px] font-medium uppercase">
              {tPricing('included')}
            </div>

            <div className="border-border/60 mt-3 border-b pb-4">
              <div className="flex items-baseline gap-1">
                <span className="text-foreground text-3xl font-semibold tracking-tight">
                  {formattedPrice}
                </span>
                <span className="text-muted-foreground text-xs">
                  {tPricing('plusPlan.period')}
                </span>
              </div>
              <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                {tPricing('plusPlan.description')}
              </p>
            </div>

            <div className="mt-5 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                <span className="text-muted-foreground">
                  {t('checkout.features.addons')}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                <span className="text-muted-foreground">
                  {t('checkout.features.devices')}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                <span className="text-muted-foreground">
                  {t('checkout.features.sync')}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                <span className="text-muted-foreground">
                  {t('checkout.features.offline')}
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <Check className="text-foreground mt-0.5 size-3.5 shrink-0" />
                <span className="text-muted-foreground">
                  {t('checkout.features.cancelAnytime')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </LicenseFlowShell>
  )
}
