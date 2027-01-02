'use client'

import { type AppError, Either } from '@rastrokit/shared/helpers'
import { Button } from '@rastrokit/ui/button'
import { Loader2, RotateCcw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import {
  type GoogleAuthPublicConfig,
  type RecoveredLicenseItem,
  recoverLicensesApi,
  type RotatedLicense,
  rotateLicenseKeyApi,
} from '@/lib/billing'

import { EmailVerificationForms } from '../email-verification-forms'
import { LicenseError } from '../license-error'
import { LicenseFlowShell } from '../license-flow-shell'
import { LicenseKeyField } from '../license-key-field'
import {
  useEmailVerification,
  type VerifiedIdentity,
} from '../use-email-verification'

export interface RotateViewProps {
  navbar: React.ReactNode
  initialGoogleConfig: GoogleAuthPublicConfig | null
}

interface RotationSession {
  email: string
  verificationToken: string | null
  licenses: RecoveredLicenseItem[]
}

export default function RotateView({
  navbar,
  initialGoogleConfig,
}: RotateViewProps) {
  const t = useTranslations('licensePage')
  const [session, setSession] = React.useState<RotationSession | null>(null)
  const [confirmingId, setConfirmingId] = React.useState<string | null>(null)
  const [rotating, setRotating] = React.useState(false)
  const [rotated, setRotated] = React.useState<RotatedLicense | null>(null)

  const loadLicenses = React.useCallback(
    async (identity: VerifiedIdentity): Promise<Either<AppError, void>> => {
      const found = await recoverLicensesApi(
        identity.email,
        identity.verificationToken,
      )
      if (found.isFailure()) return found.forwardFailure()

      // Listing the licenses uses the first token. Only the new one can rotate.
      setSession({
        email: identity.email,
        verificationToken: found.success.verificationToken,
        licenses: found.success.licenses,
      })
      return Either.success()
    },
    [],
  )

  const verification = useEmailVerification({
    flow: 'rotate',
    ready: true,
    onVerified: loadLicenses,
  })
  const verified = verification.step === 'verified'

  const handleRotate = async (licenseId: string) => {
    if (!session?.verificationToken) return

    setRotating(true)
    const result = await rotateLicenseKeyApi(
      session.email,
      licenseId,
      session.verificationToken,
    )
    setRotating(false)
    setConfirmingId(null)

    if (result.isFailure()) {
      setSession(null)
      verification.restart(result.failure.messageKey)
      return
    }

    setRotated(result.success)
  }

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge={t('rotateSection.badge')}
      title={t('rotateSection.title')}
      description={t('rotateSection.desc')}
    >
      <div className="border-border/80 bg-card/60 rounded-lg border p-6 sm:p-8">
        <div className="border-border/60 bg-muted/30 text-muted-foreground mb-6 rounded-lg border p-3.5 text-xs leading-relaxed">
          {t('rotateSection.warning')}
        </div>

        <LicenseError errorCode={verification.errorCode} />

        {!verified && (
          <EmailVerificationForms
            flow="rotate"
            interval={null}
            verification={verification}
            disabled={false}
            initialGoogleConfig={initialGoogleConfig}
            notice={null}
            labels={{
              email: t('verification.purchaseEmailLabel'),
              emailPlaceholder: t('verification.emailPlaceholder'),
              send: t('verification.sendBtn'),
              codeSent: t('verification.codeSent', {
                email: verification.email,
              }),
              verify: t('rotateSection.verifyBtn'),
            }}
          />
        )}

        {verified && !rotated && session?.licenses.length === 0 && (
          <p
            role="status"
            className="border-border/60 bg-muted/20 text-muted-foreground rounded-lg border p-4 text-xs"
          >
            {t('recoverSection.empty')}
          </p>
        )}

        {verified && !rotated && session && session.licenses.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-foreground text-xs font-semibold">
              {t('rotateSection.selectTitle')}
            </h2>

            <ul className="space-y-3">
              {session.licenses.map((license) => (
                <li
                  key={license.licenseId}
                  className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4"
                >
                  {license.activationKey && (
                    <p className="text-foreground font-mono text-xs font-semibold break-all">
                      {license.activationKey}
                    </p>
                  )}

                  {license.activationKey === null && (
                    <p className="text-muted-foreground text-xs">
                      {t('recoverSection.keyUnavailable')}
                    </p>
                  )}

                  {confirmingId !== license.licenseId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      className="gap-1.5 text-xs font-semibold"
                      onClick={() => setConfirmingId(license.licenseId)}
                      disabled={rotating}
                    >
                      <RotateCcw className="size-3" />
                      {t('rotateSection.actionBtn')}
                    </Button>
                  )}

                  {confirmingId === license.licenseId && (
                    <div className="border-destructive/40 bg-destructive/10 space-y-3 rounded-lg border p-3">
                      <p
                        role="alert"
                        className="text-destructive text-xs font-medium"
                      >
                        {t('rotateSection.confirmQuestion')}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          className="gap-1.5 text-xs font-semibold"
                          onClick={() => void handleRotate(license.licenseId)}
                          disabled={rotating}
                        >
                          {rotating && (
                            <Loader2 className="size-3 animate-spin" />
                          )}
                          {t('rotateSection.confirmBtn')}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="text-xs"
                          onClick={() => setConfirmingId(null)}
                          disabled={rotating}
                        >
                          {t('rotateSection.confirmCancel')}
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {rotated && (
          <div className="space-y-4">
            <div
              role="status"
              className="border-border/60 bg-muted/30 space-y-1 rounded-lg border p-4 text-xs"
            >
              <p className="text-foreground font-semibold">
                {t('rotateSection.successTitle')}
              </p>
              <p className="text-muted-foreground">
                {t('rotateSection.successDesc', {
                  count: rotated.revokedDevicesCount,
                })}
              </p>
            </div>

            <div className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4">
              <p className="text-foreground text-xs font-semibold">
                {t('rotateSection.newKeyLabel')}
              </p>
              <LicenseKeyField activationKey={rotated.newActivationKey} />
            </div>
          </div>
        )}
      </div>
    </LicenseFlowShell>
  )
}
