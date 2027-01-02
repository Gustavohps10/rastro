'use client'

import { AlertTriangle } from 'lucide-react'
import { useTranslations } from 'next-intl'

import { ManageSubscriptionLink } from '@/app/components/manage-subscription-link'
import { SupportContact } from '@/app/components/support-contact'
import { getBillingPortalUrl } from '@/lib/site-config'

import {
  isSolvedInBillingPortal,
  resolveLicenseErrorMessage,
} from './license-helpers'

export const LICENSE_ERROR_ID = 'license-flow-error'

export function LicenseError({ errorCode }: { errorCode: string | null }) {
  const t = useTranslations('licensePage')

  if (!errorCode) return null

  const portalSolves = isSolvedInBillingPortal(errorCode)
  const portalUrl = getBillingPortalUrl()

  return (
    <div
      id={LICENSE_ERROR_ID}
      role="alert"
      className="border-destructive/40 bg-destructive/10 text-destructive mb-5 flex items-start gap-2.5 rounded-lg border p-3 text-xs"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1.5">
        <p>{resolveLicenseErrorMessage(errorCode, t)}</p>
        {portalSolves && portalUrl && (
          <ManageSubscriptionLink className="font-semibold underline underline-offset-4" />
        )}
        {portalSolves && !portalUrl && <SupportContact />}
      </div>
    </div>
  )
}
