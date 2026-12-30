'use client'

import { Button } from '@rastrokit/ui/button'
import { Input } from '@rastrokit/ui/input'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  RefreshCw,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import {
  type RecoveredLicenseItem,
  recoverLicensesApi,
  sendEmailVerificationCode,
  verifyEmailVerificationCode,
} from '@/lib/billing'
import { createDesktopActivationUrl } from '@/lib/desktop-links'
import { consumeGoogleVerifiedHandoff } from '@/lib/google-web-oauth'

import { GoogleContinueButton } from '../google-continue-button'
import { LicenseFlowShell } from '../license-flow-shell'
import {
  resolveLicenseErrorMessage,
  validateLicenseEmail,
} from '../license-helpers'

export interface RecoverViewProps {
  navbar: React.ReactNode
  initialGoogleClientId?: string | null
}

export default function RecoverView({
  navbar,
  initialGoogleClientId,
}: RecoverViewProps) {
  const t = useTranslations('licensePage')
  const tPricing = useTranslations('pricing')

  const [email, setEmail] = React.useState('')
  const [code, setCode] = React.useState('')
  const [step, setStep] = React.useState<'email' | 'code' | 'results'>('email')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [licenses, setLicenses] = React.useState<RecoveredLicenseItem[]>([])
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null)

  const handleCopy = (keyString: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(keyString)
      setCopiedKey(keyString)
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

  const fetchRecoveredLicenses = React.useCallback(
    async (normalizedEmail: string, verificationToken: string) => {
      const recoverResult = await recoverLicensesApi(
        normalizedEmail,
        verificationToken,
      )
      setLoading(false)

      if (!recoverResult.ok || !recoverResult.data) {
        setError(resolveLicenseErrorMessage(recoverResult.error, t))
        return
      }

      setLicenses(recoverResult.data.licenses)
      setStep('results')
    },
    [t],
  )

  React.useEffect(() => {
    const handoff = consumeGoogleVerifiedHandoff('recover')

    if (!handoff) return

    if (handoff.error) {
      setError(resolveLicenseErrorMessage(handoff.error, t))
      return
    }

    if (handoff.email && handoff.verificationToken) {
      setEmail(handoff.email)
      setLoading(true)
      void fetchRecoveredLicenses(handoff.email, handoff.verificationToken)
    }
  }, [fetchRecoveredLicenses, t])

  const handleVerifyAndFetch = async (e?: React.FormEvent) => {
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

    await fetchRecoveredLicenses(
      normalizedEmail,
      verifyResult.verificationToken,
    )
  }

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge={t('recoverSection.badge')}
      title={t('recoverSection.title')}
      description={t('recoverSection.desc')}
    >
      <div className="border-border/80 bg-card/60 rounded-xl border p-6 sm:p-8">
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
          <span className="text-muted-foreground/40">/</span>
          <span
            className={
              step === 'results'
                ? 'text-foreground font-semibold'
                : 'text-muted-foreground'
            }
          >
            03 · {t('recoverSection.keyLabel')}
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
            <div className="space-y-2">
              <label
                htmlFor="recover-email-input"
                className="text-foreground text-xs font-semibold"
              >
                {t('recoverSection.emailLabel')}
              </label>
              <div className="relative">
                <Mail className="text-muted-foreground absolute top-2.5 left-3 size-4" />
                <Input
                  id="recover-email-input"
                  type="email"
                  autoFocus
                  required
                  placeholder={t('recoverSection.emailPlaceholder')}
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
              {t('recoverSection.sendBtn')}
              {!loading && <ArrowRight className="size-3.5" />}
            </Button>

            <GoogleContinueButton
              flow="recover"
              initialGoogleClientId={initialGoogleClientId}
              disabled={loading}
              onError={(msg) => setError(msg)}
            />
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleVerifyAndFetch} className="space-y-5">
            <div className="border-border/60 bg-muted/30 text-muted-foreground rounded-lg border p-3 text-xs leading-relaxed">
              {t('recoverSection.codeDesc', {
                email: email.trim().toLowerCase(),
              })}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="recover-code-input"
                className="text-foreground text-xs font-semibold"
              >
                {t('checkout.codeStep.label')}
              </label>
              <Input
                id="recover-code-input"
                type="text"
                autoFocus
                inputMode="numeric"
                maxLength={6}
                required
                placeholder="000000"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                className="text-center font-mono text-lg tracking-widest"
                disabled={loading}
              />
            </div>

            <Button
              type="submit"
              disabled={loading || code.trim().length !== 6}
              className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium sm:w-auto"
            >
              {loading && <Loader2 className="size-3.5 animate-spin" />}
              {t('recoverSection.verifyBtn')}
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

        {step === 'results' && (
          <div className="space-y-4">
            <p className="text-muted-foreground text-xs">
              {t('recoverSection.emailSent')}
            </p>

            {licenses.length === 0 && (
              <div className="border-border/60 bg-muted/20 text-muted-foreground rounded-lg border p-4 text-xs">
                {t('recoverSection.empty')}
              </div>
            )}

            <div className="space-y-3">
              {licenses.map((item, index) => {
                let itemKey = `lic-${index}`

                if (item.id) {
                  itemKey = item.id
                }

                if (!item.id && item.licenseId) {
                  itemKey = item.licenseId
                }

                if (!item.id && !item.licenseId && item.activationKey) {
                  itemKey = item.activationKey
                }

                return (
                  <div
                    key={itemKey}
                    className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-foreground font-semibold">
                        Rastro Plus ({item.status.toUpperCase()})
                      </span>
                      <span className="text-muted-foreground">
                        {tPricing('recoverModal.devicesCount', {
                          max: item.maxDevices,
                        })}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="bg-background border-border/80 text-foreground flex-1 rounded-md border px-3 py-1.5 font-mono text-xs select-all">
                        {item.activationKey}
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="gap-1 text-xs"
                        onClick={() => handleCopy(item.activationKey)}
                      >
                        {copiedKey === item.activationKey ? (
                          <Check className="text-foreground size-3.5" />
                        ) : (
                          <Copy className="text-muted-foreground size-3.5" />
                        )}
                        {copiedKey === item.activationKey
                          ? t('recoverSection.copied')
                          : t('recoverSection.copy')}
                      </Button>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        asChild
                        size="sm"
                        className="bg-foreground text-background hover:bg-foreground/90 gap-1.5 text-xs"
                      >
                        <a
                          href={createDesktopActivationUrl(item.activationKey)}
                        >
                          <ExternalLink className="size-3.5" />
                          {t('recoverSection.activateDesktop')}
                        </a>
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </LicenseFlowShell>
  )
}
