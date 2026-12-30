'use client'

import { Loader2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { verifyGoogleEmailOAuth } from '@/lib/billing'
import {
  consumePendingGoogleOAuthState,
  storeGoogleVerifiedHandoff,
} from '@/lib/google-web-oauth'

export interface WebLicenseOAuthCallbackProps {
  code?: string
  state?: string
  error?: string
  fallbackLocale: string
}

export function WebLicenseOAuthCallback({
  code,
  state,
  error,
  fallbackLocale,
}: WebLicenseOAuthCallbackProps) {
  const t = useTranslations('licensePage.googleAuth')

  React.useEffect(() => {
    const run = async () => {
      const pending = consumePendingGoogleOAuthState(state ? state : null)

      if (!pending) {
        window.location.replace(`/${fallbackLocale}/license`)
        return
      }

      const targetPath = `/${pending.locale}/license/${pending.flow}`

      if (error || !code) {
        storeGoogleVerifiedHandoff({
          flow: pending.flow,
          error: error ? error : 'GOOGLE_OAUTH_FAILED',
        })
        window.location.replace(targetPath)
        return
      }

      const result = await verifyGoogleEmailOAuth({
        code,
        codeVerifier: pending.codeVerifier,
        redirectUri: pending.redirectUri,
      })

      if (!result.ok || !result.email || !result.verificationToken) {
        storeGoogleVerifiedHandoff({
          flow: pending.flow,
          error: result.error ? result.error : 'GOOGLE_VERIFY_FAILED',
        })
        window.location.replace(targetPath)
        return
      }

      storeGoogleVerifiedHandoff({
        flow: pending.flow,
        email: result.email,
        verificationToken: result.verificationToken,
      })
      window.location.replace(targetPath)
    }

    void run()
  }, [code, error, fallbackLocale, state])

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
