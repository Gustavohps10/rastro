'use client'

import { AppError, Either } from '@rastrokit/shared/helpers'
import { Button } from '@rastrokit/ui/button'
import { ArrowRight } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import type { SiteLocale } from '@/i18n/routing'
import {
  type CheckoutSession,
  createPlusCheckout,
  type GoogleAuthPublicConfig,
  type PlusPlansCatalog,
} from '@/lib/billing'
import { openCheckout } from '@/lib/browser-navigation'
import {
  rememberCheckoutInterval,
  showIntervalInAddress,
} from '@/lib/chosen-interval'
import {
  type BillingInterval,
  formatUnitAmount,
  type SupportedBillingCurrency,
} from '@/lib/plus-pricing'

import { EmailVerificationForms } from '../email-verification-forms'
import { FlowSteps } from '../flow-steps'
import { LicenseError } from '../license-error'
import { LicenseFlowShell } from '../license-flow-shell'
import { PlusFeatures } from '../plus-features'
import { PlusPlanPicker } from '../plus-plan-picker'
import {
  useEmailVerification,
  type VerifiedIdentity,
} from '../use-email-verification'
import { usePlusOffers } from '../use-plus-offers'
import { SubscriptionNotice } from './subscription-notice'

const STEP_NUMBERS = { email: 1, code: 2, verified: 3 }

export interface SubscribeViewProps {
  navbar: React.ReactNode
  locale: SiteLocale
  currency: SupportedBillingCurrency
  initialInterval: BillingInterval
  initialCatalog: PlusPlansCatalog | null
  initialGoogleConfig: GoogleAuthPublicConfig | null
}

export default function SubscribeView({
  navbar,
  locale,
  currency,
  initialInterval,
  initialCatalog,
  initialGoogleConfig,
}: SubscribeViewProps) {
  const t = useTranslations('licensePage')
  const tPlans = useTranslations('licensePage.plans')
  const plans = usePlusOffers({ initialCatalog, initialInterval, currency })
  const { interval, reload, selected, trialDays } = plans
  const priceId = selected?.priceId
  const [checkout, setCheckout] = React.useState<CheckoutSession | null>(null)

  const startCheckout = React.useCallback(
    async (identity: VerifiedIdentity): Promise<Either<AppError, void>> => {
      if (!priceId)
        return Either.failure(AppError.ValidationError('INVALID_PLUS_PRICE_ID'))

      const session = await createPlusCheckout({
        priceId,
        currency,
        locale,
        email: identity.email,
        verificationToken: identity.verificationToken,
      })

      if (session.isFailure()) {
        // The plans changed after this page was loaded: show the current ones.
        if (session.failure.messageKey === 'INVALID_PLUS_PRICE_ID') reload()
        return session.forwardFailure()
      }

      setCheckout(session.success)
      rememberCheckoutInterval(interval)

      // The offer said "free trial", but this email already used it. The person
      // must know that the charge is immediate before leaving the site.
      const trialRefused = trialDays > 0 && session.success.trialDays === null
      if (!trialRefused) openCheckout(session.success.url)

      return Either.success()
    },
    [currency, interval, locale, priceId, reload, trialDays],
  )

  const verification = useEmailVerification({
    flow: 'subscribe',
    ready: priceId !== undefined,
    onVerified: startCheckout,
  })

  const chooseInterval = (chosen: BillingInterval) => {
    plans.setInterval(chosen)
    showIntervalInAddress(chosen)
  }

  const choosing = verification.step !== 'verified'
  const chargedNow = trialDays > 0 && checkout?.trialDays === null

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge="Rastro Plus"
      title={t('checkout.cardTitle')}
      description={t('checkout.cardDesc')}
      maxWidthClassName="max-w-4xl"
    >
      <div className="border-border/80 bg-card/60 divide-border/70 grid grid-cols-1 divide-y overflow-hidden rounded-lg border md:grid-cols-5 md:divide-x md:divide-y-0">
        <div className="p-6 sm:p-8 md:order-2 md:col-span-2">
          <PlusPlanPicker
            plans={{ ...plans, setInterval: chooseInterval }}
            currency={currency}
            disabled={verification.loading || !choosing}
          />

          <p className="text-muted-foreground border-border/60 mt-4 mb-5 border-t pt-4 text-xs leading-relaxed">
            {t('checkout.summary')}
          </p>

          <PlusFeatures />
        </div>

        <div className="p-6 sm:p-8 md:order-1 md:col-span-3">
          <FlowSteps
            label={t('verification.stepsLabel')}
            current={STEP_NUMBERS[verification.step]}
            steps={[
              t('verification.emailStep'),
              t('verification.codeStep'),
              t('checkout.paymentStep'),
            ]}
          />

          <LicenseError errorCode={verification.errorCode} />

          {choosing && (
            <EmailVerificationForms
              flow="subscribe"
              interval={interval}
              verification={verification}
              disabled={!selected}
              initialGoogleConfig={initialGoogleConfig}
              labels={{
                email: t('checkout.emailLabel'),
                emailPlaceholder: t('verification.emailPlaceholder'),
                send: t('verification.sendBtn'),
                codeSent: t('verification.codeSent', {
                  email: verification.email,
                }),
                verify: t('checkout.verifyBtn'),
              }}
              notice={
                <SubscriptionNotice
                  offer={selected}
                  currency={currency}
                  trialDays={trialDays}
                />
              }
            />
          )}

          {!choosing && checkout && selected && (
            <div role="status" className="space-y-4">
              <h2 className="text-foreground text-sm font-semibold">
                {chargedNow && t('checkout.trialUsedTitle')}
                {!chargedNow && t('checkout.openingTitle')}
              </h2>
              <p className="text-muted-foreground text-xs leading-relaxed">
                {chargedNow &&
                  t('checkout.trialUsedDesc', {
                    price: `${formatUnitAmount(selected.unitAmount, currency)}${tPlans(`period.${selected.interval}`)}`,
                  })}
                {!chargedNow && t('checkout.openingDesc')}
              </p>
              <Button
                asChild
                className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium"
              >
                <a href={checkout.url}>
                  {t('checkout.openBtn')}
                  <ArrowRight className="size-3.5" />
                </a>
              </Button>
            </div>
          )}
        </div>
      </div>
    </LicenseFlowShell>
  )
}
