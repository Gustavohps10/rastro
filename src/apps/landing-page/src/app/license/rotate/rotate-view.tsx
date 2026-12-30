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
  RotateCcw,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import {
  type RecoveredLicenseItem,
  recoverLicensesApi,
  rotateLicenseKeyApi,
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

export interface RotateViewProps {
  navbar: React.ReactNode
  initialGoogleClientId?: string | null
}

export default function RotateView({
  navbar,
  initialGoogleClientId,
}: RotateViewProps) {
  const t = useTranslations('licensePage')
  const tPricing = useTranslations('pricing')

  const [email, setEmail] = React.useState('')
  const [code, setCode] = React.useState('')
  const [step, setStep] = React.useState<
    'email' | 'code' | 'select' | 'success'
  >('email')
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [verificationToken, setVerificationToken] = React.useState<
    string | null
  >(null)
  const [licenses, setLicenses] = React.useState<RecoveredLicenseItem[]>([])
  const [confirmRotateId, setConfirmRotateId] = React.useState<string | null>(
    null,
  )
  const [rotatedResult, setRotatedResult] = React.useState<{
    newKey: string
    revokedCount: number
  } | null>(null)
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

  const loadRotatableLicenses = React.useCallback(
    async (normalizedEmail: string, token: string) => {
      setVerificationToken(token)

      const recoverResult = await recoverLicensesApi(normalizedEmail, token)
      setLoading(false)

      if (!recoverResult.ok || !recoverResult.data) {
        setError(resolveLicenseErrorMessage(recoverResult.error, t))
        return
      }

      setLicenses(recoverResult.data.licenses)
      setStep('select')
    },
    [t],
  )

  React.useEffect(() => {
    const handoff = consumeGoogleVerifiedHandoff('rotate')

    if (!handoff) return

    if (handoff.error) {
      setError(resolveLicenseErrorMessage(handoff.error, t))
      return
    }

    if (handoff.email && handoff.verificationToken) {
      setEmail(handoff.email)
      setLoading(true)
      void loadRotatableLicenses(handoff.email, handoff.verificationToken)
    }
  }, [loadRotatableLicenses, t])

  const handleVerifyIdentity = async (e?: React.FormEvent) => {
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

    await loadRotatableLicenses(normalizedEmail, verifyResult.verificationToken)
  }

  const handleExecuteRotate = async (licenseId: string) => {
    if (!verificationToken) return
    setError(null)
    setLoading(true)
    const normalizedEmail = email.trim().toLowerCase()

    const result = await rotateLicenseKeyApi(
      normalizedEmail,
      licenseId,
      verificationToken,
    )
    setLoading(false)
    setConfirmRotateId(null)

    if (!result.ok || !result.data) {
      setError(resolveLicenseErrorMessage(result.error, t))
      return
    }

    setRotatedResult({
      newKey: result.data.newActivationKey,
      revokedCount: result.data.revokedDevicesCount,
    })
    setStep('success')
  }

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge={t('rotateSection.badge')}
      title={t('rotateSection.title')}
      description={t('rotateSection.desc')}
    >
      <div className="border-border/80 bg-card/60 rounded-xl border p-6 sm:p-8">
        <div className="border-border/60 bg-muted/30 text-muted-foreground mb-6 rounded-lg border p-3.5 text-xs leading-relaxed">
          {t('rotateSection.warning')}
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
                htmlFor="rotate-email-input"
                className="text-foreground text-xs font-semibold"
              >
                {t('rotateSection.emailLabel')}
              </label>
              <div className="relative">
                <Mail className="text-muted-foreground absolute top-2.5 left-3 size-4" />
                <Input
                  id="rotate-email-input"
                  type="email"
                  autoFocus
                  required
                  placeholder={t('rotateSection.emailPlaceholder')}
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
              {t('rotateSection.sendBtn')}
              {!loading && <ArrowRight className="size-3.5" />}
            </Button>

            <GoogleContinueButton
              flow="rotate"
              initialGoogleClientId={initialGoogleClientId}
              disabled={loading}
              onError={(msg) => setError(msg)}
            />
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleVerifyIdentity} className="space-y-5">
            <div className="border-border/60 bg-muted/30 text-muted-foreground rounded-lg border p-3 text-xs leading-relaxed">
              {t('rotateSection.codeDesc', {
                email: email.trim().toLowerCase(),
              })}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="rotate-code-input"
                className="text-foreground text-xs font-semibold"
              >
                {t('checkout.codeStep.label')}
              </label>
              <Input
                id="rotate-code-input"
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
              {t('rotateSection.verifyStepBtn')}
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

        {step === 'select' && (
          <div className="space-y-4">
            <h2 className="text-foreground text-xs font-semibold">
              {t('rotateSection.selectTitle')}
            </h2>

            {licenses.length === 0 && (
              <div className="border-border/60 bg-muted/20 text-muted-foreground rounded-lg border p-4 text-xs">
                {t('recoverSection.empty')}
              </div>
            )}

            <div className="space-y-3">
              {licenses.map((lic, index) => {
                let licId = lic.activationKey

                if (lic.licenseId) {
                  licId = lic.licenseId
                }

                if (!lic.licenseId && lic.id) {
                  licId = lic.id
                }

                const licKey = `${licId}-${index}`

                return (
                  <div
                    key={licKey}
                    className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-foreground font-mono font-semibold">
                        {lic.activationKey}
                      </span>
                      <span className="text-muted-foreground">
                        {tPricing('recoverModal.devicesCount', {
                          max: lic.maxDevices,
                        })}
                      </span>
                    </div>

                    {confirmRotateId === licId ? (
                      <div className="border-destructive/40 bg-destructive/10 space-y-3 rounded-lg border p-3">
                        <p className="text-destructive text-xs font-medium">
                          {t('rotateSection.confirmQuestion')}
                        </p>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="text-xs font-semibold"
                            onClick={() => handleExecuteRotate(licId)}
                            disabled={loading}
                          >
                            {loading && (
                              <Loader2 className="mr-1.5 size-3 animate-spin" />
                            )}
                            {t('rotateSection.confirmBtn')}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="text-xs"
                            onClick={() => setConfirmRotateId(null)}
                            disabled={loading}
                          >
                            {t('rotateSection.confirmCancel')}
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        className="gap-1.5 text-xs font-semibold"
                        onClick={() => setConfirmRotateId(licId)}
                      >
                        <RotateCcw className="size-3" />
                        {t('rotateSection.actionBtn')}
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {step === 'success' && rotatedResult && (
          <div className="space-y-4">
            <div className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-4 text-xs">
              <p className="text-foreground font-semibold">
                {t('rotateSection.successTitle')}
              </p>
              <p className="text-muted-foreground">
                {t('rotateSection.successDesc', {
                  count: rotatedResult.revokedCount,
                })}
              </p>
            </div>

            <div className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4">
              <label className="text-foreground text-xs font-semibold">
                {t('rotateSection.newKeyLabel')}
              </label>
              <div className="flex items-center gap-2">
                <div className="bg-background border-border/80 text-foreground flex-1 rounded-md border px-3 py-1.5 font-mono text-xs select-all">
                  {rotatedResult.newKey}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-1 text-xs"
                  onClick={() => handleCopy(rotatedResult.newKey)}
                >
                  {copiedKey === rotatedResult.newKey ? (
                    <Check className="text-foreground size-3.5" />
                  ) : (
                    <Copy className="text-muted-foreground size-3.5" />
                  )}
                  {copiedKey === rotatedResult.newKey
                    ? t('rotateSection.copied')
                    : t('rotateSection.copy')}
                </Button>
              </div>

              <div className="flex justify-end pt-1">
                <Button
                  asChild
                  size="sm"
                  className="bg-foreground text-background hover:bg-foreground/90 gap-1.5 text-xs"
                >
                  <a href={createDesktopActivationUrl(rotatedResult.newKey)}>
                    <ExternalLink className="size-3.5" />
                    {t('rotateSection.activateDesktop')}
                  </a>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </LicenseFlowShell>
  )
}
