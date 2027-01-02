'use client'

import { Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { verifyGoogleEmailOAuth } from '@/lib/billing'
import { replaceLocation } from '@/lib/browser-navigation'
import {
  buildLicenseFlowPath,
  consumePendingGoogleOAuthState,
  type GoogleVerifiedHandoff,
  type PendingGoogleOAuthState,
  storeGoogleVerifiedHandoff,
} from '@/lib/google-web-oauth'

import type { OAuthCallbackOutcome } from './oauth-callback-outcome'

export interface WebLicenseOAuthCallbackProps {
  outcome: OAuthCallbackOutcome
  state: string
  fallbackLocale: string
}

async function verifyLogin(
  outcome: OAuthCallbackOutcome,
  pending: PendingGoogleOAuthState,
): Promise<GoogleVerifiedHandoff> {
  const { flow, codeVerifier, redirectUri } = pending
  if (outcome.kind === 'denied')
    return { kind: 'failed', flow, errorCode: 'GOOGLE_ACCESS_DENIED' }
  if (outcome.kind === 'failed')
    return { kind: 'failed', flow, errorCode: 'GOOGLE_OAUTH_FAILED' }

  const verified = await verifyGoogleEmailOAuth({
    code: outcome.code,
    codeVerifier,
    redirectUri,
  })
  if (verified.isFailure())
    return { kind: 'failed', flow, errorCode: verified.failure.messageKey }

  return { kind: 'verified', flow, ...verified.success }
}

export function WebLicenseOAuthCallback({
  outcome,
  state,
  fallbackLocale,
}: WebLicenseOAuthCallbackProps) {
  const t = useTranslations('licensePage.googleAuth')
  const started = React.useRef(false)

  // The login state and the code work only once, so a repeated effect (React
  // Strict Mode) must not start the exchange again.
  React.useEffect(() => {
    if (started.current) return
    started.current = true

    const finish = async () => {
      const pending = consumePendingGoogleOAuthState(state)

      if (!pending) {
        replaceLocation(`/${fallbackLocale}/license`)
        return
      }

      storeGoogleVerifiedHandoff(await verifyLogin(outcome, pending))
      replaceLocation(buildLicenseFlowPath(pending))
    }

    void finish()
  }, [fallbackLocale, outcome, state])

  return (
    <div className="p-7 sm:p-8">
      <div className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium">
        <Loader2 className="size-3.5 animate-spin" />
        Google OAuth
      </div>

      <h1 className="text-foreground mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
        {t('completingTitle')}
      </h1>

      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
        {t('completingDesc')}
      </p>
    </div>
  )
}
