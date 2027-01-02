import type { AppError, Either } from '@rastrokit/shared/helpers'
import * as React from 'react'

import {
  sendEmailVerificationCode,
  verifyEmailVerificationCode,
} from '@/lib/billing'
import {
  consumeGoogleVerifiedHandoff,
  type WebLicenseOAuthFlow,
} from '@/lib/google-web-oauth'

import { normalizeLicenseEmail } from './license-helpers'

const CODE_LENGTH = 6

export interface VerifiedIdentity {
  email: string
  verificationToken: string
}

export interface EmailVerification {
  step: 'email' | 'code' | 'verified'
  email: string
  code: string
  loading: boolean
  errorCode: string | null
  setEmail: (email: string) => void
  setCode: (code: string) => void
  setErrorCode: (errorCode: string | null) => void
  sendCode: () => Promise<void>
  verifyCode: () => Promise<void>
  /** Goes back to the first step, keeping the address that was typed. */
  restart: (errorCode: string | null) => void
}

export function useEmailVerification(input: {
  flow: WebLicenseOAuthFlow
  /** False while the screen still lacks what it needs to use the identity. */
  ready: boolean
  onVerified: (identity: VerifiedIdentity) => Promise<Either<AppError, void>>
}): EmailVerification {
  const { flow, ready, onVerified } = input
  const [step, setStep] = React.useState<EmailVerification['step']>('email')
  const [email, setEmail] = React.useState('')
  const [code, setCode] = React.useState('')
  const [loading, setLoading] = React.useState(false)
  const [errorCode, setErrorCode] = React.useState<string | null>(null)

  const restart = React.useCallback((nextErrorCode: string | null) => {
    setErrorCode(nextErrorCode)
    setCode('')
    setStep('email')
  }, [])

  const complete = React.useCallback(
    async (identity: VerifiedIdentity) => {
      setLoading(true)
      const outcome = await onVerified(identity)
      setLoading(false)

      // The verification token works once, so a failure needs a new one.
      if (outcome.isFailure()) {
        restart(outcome.failure.messageKey)
        return
      }

      setStep('verified')
    },
    [onVerified, restart],
  )

  // Google sends the person back through a full page load; the result waits in
  // the browser session until this screen can use it.
  React.useEffect(() => {
    if (!ready) return
    const handoff = consumeGoogleVerifiedHandoff(flow)
    if (!handoff) return

    if (handoff.kind === 'failed') {
      setErrorCode(handoff.errorCode)
      return
    }

    setEmail(handoff.email)
    void complete(handoff)
  }, [complete, flow, ready])

  const sendCode = async () => {
    setErrorCode(null)
    const normalized = normalizeLicenseEmail(email)

    if (!normalized) {
      setErrorCode('INVALID_EMAIL')
      return
    }

    setLoading(true)
    const sent = await sendEmailVerificationCode(normalized)
    setLoading(false)

    if (sent.isFailure()) {
      setErrorCode(sent.failure.messageKey)
      return
    }

    setEmail(normalized)
    setCode('')
    setStep('code')
  }

  const verifyCode = async () => {
    setErrorCode(null)

    if (code.length !== CODE_LENGTH) {
      setErrorCode('INVALID_VERIFICATION_CODE')
      return
    }

    setLoading(true)
    const verified = await verifyEmailVerificationCode(email, code)

    if (verified.isFailure()) {
      setLoading(false)
      setErrorCode(verified.failure.messageKey)
      return
    }

    await complete({ email, verificationToken: verified.success })
  }

  return {
    step,
    email,
    code,
    loading,
    errorCode,
    setEmail,
    setCode,
    setErrorCode,
    sendCode,
    verifyCode,
    restart,
  }
}
