'use client'

import { Button } from '@rastrokit/ui/button'
import { Loader2 } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import * as React from 'react'

import { fetchGoogleAuthConfig } from '@/lib/billing'
import {
  startGoogleLicenseOAuth,
  type WebLicenseOAuthFlow,
} from '@/lib/google-web-oauth'

export interface GoogleContinueButtonProps {
  flow: WebLicenseOAuthFlow
  initialGoogleClientId?: string | null
  disabled?: boolean
  onError: (message: string) => void
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export function GoogleContinueButton({
  flow,
  initialGoogleClientId,
  disabled,
  onError,
}: GoogleContinueButtonProps) {
  const t = useTranslations('licensePage')
  const locale = useLocale()

  const [clientId, setClientId] = React.useState<string | null>(() => {
    if (initialGoogleClientId) return initialGoogleClientId
    return null
  })
  const [starting, setStarting] = React.useState(false)

  React.useEffect(() => {
    if (clientId) return
    let mounted = true

    fetchGoogleAuthConfig().then((config) => {
      if (!mounted) return

      if (config.enabled && config.clientId) {
        setClientId(config.clientId)
      }
    })

    return () => {
      mounted = false
    }
  }, [clientId])

  if (!clientId) return null

  const handleClick = async () => {
    setStarting(true)

    try {
      await startGoogleLicenseOAuth({
        clientId,
        flow,
        locale,
      })
    } catch {
      setStarting(false)
      onError(t('errors.generic'))
    }
  }

  return (
    <div className="mt-5">
      <div className="relative flex items-center py-1">
        <div className="border-border/70 flex-1 border-t" />
        <span className="text-muted-foreground px-3 font-mono text-[11px] uppercase">
          {t('googleAuth.orDivider')}
        </span>
        <div className="border-border/70 flex-1 border-t" />
      </div>

      <Button
        type="button"
        variant="outline"
        disabled={Boolean(disabled) || starting}
        onClick={() => void handleClick()}
        className="mt-4 w-full gap-2.5 text-xs font-medium"
      >
        {starting ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <GoogleMark />
        )}
        {starting
          ? t('googleAuth.redirecting')
          : t('googleAuth.continueWithGoogle')}
      </Button>
    </div>
  )
}
