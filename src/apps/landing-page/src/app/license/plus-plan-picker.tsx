'use client'

import { Button } from '@rastrokit/ui/button'
import { Skeleton } from '@rastrokit/ui/skeleton'
import { RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import {
  calculateFreeMonths,
  formatUnitAmount,
  type SupportedBillingCurrency,
} from '@/lib/plus-pricing'

import type { PlusOffersState } from './use-plus-offers'

export interface PlusPlanPickerProps {
  plans: PlusOffersState
  currency: SupportedBillingCurrency
  disabled: boolean
}

export function PlusPlanPicker({
  plans,
  currency,
  disabled,
}: PlusPlanPickerProps) {
  const t = useTranslations('licensePage.plans')
  const groupName = React.useId()
  const { offers, selected } = plans

  if (offers.length === 0 && plans.loading)
    return (
      <div role="status" aria-label={t('loading')} className="space-y-3">
        <Skeleton className="h-9 w-full rounded-lg" />
        <Skeleton className="h-9 w-32" />
        <Skeleton className="h-4 w-44" />
      </div>
    )

  if (offers.length === 0)
    return (
      <div className="space-y-3">
        <p role="alert" className="text-foreground text-xs leading-relaxed">
          {t('unavailable')}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={plans.reload}
          className="gap-1.5 text-xs"
        >
          <RefreshCw className="size-3.5" />
          {t('retry')}
        </Button>
      </div>
    )

  const freeMonths = calculateFreeMonths(offers)

  return (
    <div>
      <fieldset disabled={disabled}>
        <legend className="sr-only">{t('legend')}</legend>
        <div className="border-border/80 bg-muted/40 flex gap-1 rounded-lg border p-1">
          {offers.map((offer) => (
            <label
              key={offer.interval}
              className="text-muted-foreground has-checked:bg-background has-checked:text-foreground has-focus-visible:ring-ring/50 flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors has-checked:shadow-xs has-focus-visible:ring-[3px]"
            >
              <input
                type="radio"
                name={groupName}
                value={offer.interval}
                checked={offer.interval === plans.interval}
                onChange={() => plans.setInterval(offer.interval)}
                className="sr-only"
              />
              {t(offer.interval)}
            </label>
          ))}
        </div>
      </fieldset>

      <div aria-live="polite" className="mt-4 min-h-15">
        {!selected && (
          <p className="text-muted-foreground text-xs">{t('choose')}</p>
        )}

        {selected && (
          <div className="flex items-baseline gap-1">
            <span className="text-foreground text-3xl font-semibold tracking-tight">
              {formatUnitAmount(selected.unitAmount, currency)}
            </span>
            <span className="text-muted-foreground text-xs">
              {t(`period.${selected.interval}`)}
            </span>
          </div>
        )}

        {selected?.interval === 'year' && freeMonths > 0 && (
          <p className="text-foreground mt-1.5 text-xs font-medium">
            {t('freeMonths', { count: freeMonths })}
          </p>
        )}
      </div>
    </div>
  )
}
