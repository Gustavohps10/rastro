'use client'

import { Button } from '@rastrokit/ui/button'
import { Input } from '@rastrokit/ui/input'
import { ArrowRight, Loader2, Mail, RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import type { GoogleAuthPublicConfig } from '@/lib/billing'
import type { WebLicenseOAuthFlow } from '@/lib/google-web-oauth'
import type { BillingInterval } from '@/lib/plus-pricing'

import { GoogleContinueButton } from './google-continue-button'
import { LICENSE_ERROR_ID } from './license-error'
import type { EmailVerification } from './use-email-verification'

export interface EmailVerificationLabels {
  email: string
  emailPlaceholder: string
  send: string
  codeSent: string
  verify: string
}

export interface EmailVerificationFormsProps {
  flow: WebLicenseOAuthFlow
  interval: BillingInterval | null
  verification: EmailVerification
  labels: EmailVerificationLabels
  disabled: boolean
  initialGoogleConfig: GoogleAuthPublicConfig | null
  /** Conditions shown right before the buttons. */
  notice: React.ReactNode
}

function describeError(
  errorCode: string | null,
  related: string,
): { 'aria-invalid'?: boolean; 'aria-describedby'?: string } {
  if (!errorCode) return {}
  if (errorCode !== related) return { 'aria-describedby': LICENSE_ERROR_ID }
  return { 'aria-invalid': true, 'aria-describedby': LICENSE_ERROR_ID }
}

export function EmailVerificationForms({
  flow,
  interval,
  verification,
  labels,
  disabled,
  initialGoogleConfig,
  notice,
}: EmailVerificationFormsProps) {
  const t = useTranslations('licensePage.verification')
  const emailId = React.useId()
  const codeId = React.useId()
  const { loading, errorCode } = verification

  if (verification.step === 'email')
    return (
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void verification.sendCode()
        }}
        className="space-y-5"
      >
        <div className="space-y-2">
          <label
            htmlFor={emailId}
            className="text-foreground text-xs font-semibold"
          >
            {labels.email}
          </label>
          <div className="relative">
            <Mail
              className="text-muted-foreground absolute top-2.5 left-3 size-4"
              aria-hidden="true"
            />
            <Input
              id={emailId}
              type="email"
              autoComplete="email"
              required
              placeholder={labels.emailPlaceholder}
              value={verification.email}
              onChange={(event) => verification.setEmail(event.target.value)}
              className="pl-9 text-sm"
              disabled={loading}
              {...describeError(errorCode, 'INVALID_EMAIL')}
            />
          </div>
        </div>

        {notice}

        <Button
          type="submit"
          disabled={disabled || loading || !verification.email.trim()}
          className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium"
        >
          {loading && <Loader2 className="size-3.5 animate-spin" />}
          {labels.send}
          {!loading && <ArrowRight className="size-3.5" />}
        </Button>

        <GoogleContinueButton
          flow={flow}
          interval={interval}
          initialGoogleConfig={initialGoogleConfig}
          disabled={disabled || loading}
          onError={() => verification.setErrorCode('GOOGLE_OAUTH_FAILED')}
        />
      </form>
    )

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void verification.verifyCode()
      }}
      className="space-y-5"
    >
      <p
        role="status"
        className="border-border/60 bg-muted/30 text-muted-foreground rounded-lg border p-3 text-xs leading-relaxed"
      >
        {labels.codeSent}
      </p>

      <div className="space-y-2">
        <label
          htmlFor={codeId}
          className="text-foreground text-xs font-semibold"
        >
          {t('codeLabel')}
        </label>
        <Input
          id={codeId}
          type="text"
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          maxLength={6}
          required
          placeholder="000000"
          value={verification.code}
          onChange={(event) =>
            verification.setCode(event.target.value.replace(/\D/g, ''))
          }
          className="text-center font-mono text-lg tracking-widest"
          disabled={loading}
          {...describeError(errorCode, 'INVALID_VERIFICATION_CODE')}
        />
      </div>

      {notice}

      <Button
        type="submit"
        disabled={disabled || loading || verification.code.length !== 6}
        className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium"
      >
        {loading && <Loader2 className="size-3.5 animate-spin" />}
        {labels.verify}
      </Button>

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          onClick={() => verification.restart(null)}
          disabled={loading}
          className="text-muted-foreground hover:text-foreground underline-offset-4 transition-colors hover:underline"
        >
          ← {t('changeEmail')}
        </button>

        <button
          type="button"
          onClick={() => void verification.sendCode()}
          disabled={loading}
          className="text-foreground inline-flex items-center gap-1 underline-offset-4 transition-colors hover:underline"
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          {t('resend')}
        </button>
      </div>
    </form>
  )
}
