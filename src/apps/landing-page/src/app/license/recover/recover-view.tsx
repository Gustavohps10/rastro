'use client'

import { type AppError, Either } from '@rastrokit/shared/helpers'
import { Button } from '@rastrokit/ui/button'
import { useTranslations } from 'next-intl'
import * as React from 'react'

import { Link } from '@/i18n/navigation'
import {
  type GoogleAuthPublicConfig,
  type RecoveredLicenses,
  recoverLicensesApi,
} from '@/lib/billing'

import { EmailVerificationForms } from '../email-verification-forms'
import { FlowSteps } from '../flow-steps'
import { LicenseError } from '../license-error'
import { LicenseFlowShell } from '../license-flow-shell'
import { LicenseKeyField } from '../license-key-field'
import {
  useEmailVerification,
  type VerifiedIdentity,
} from '../use-email-verification'

const STEP_NUMBERS = { email: 1, code: 2, verified: 3 }

export interface RecoverViewProps {
  navbar: React.ReactNode
  initialGoogleConfig: GoogleAuthPublicConfig | null
}

export default function RecoverView({
  navbar,
  initialGoogleConfig,
}: RecoverViewProps) {
  const t = useTranslations('licensePage')
  const [recovered, setRecovered] = React.useState<RecoveredLicenses | null>(
    null,
  )

  const loadLicenses = React.useCallback(
    async (identity: VerifiedIdentity): Promise<Either<AppError, void>> => {
      const found = await recoverLicensesApi(
        identity.email,
        identity.verificationToken,
      )
      if (found.isFailure()) return found.forwardFailure()

      setRecovered(found.success)
      return Either.success()
    },
    [],
  )

  const verification = useEmailVerification({
    flow: 'recover',
    ready: true,
    onVerified: loadLicenses,
  })
  const showingResults = verification.step === 'verified'
  const hasReadableKey = recovered?.licenses.some(
    (license) => license.activationKey !== null,
  )

  return (
    <LicenseFlowShell
      navbar={navbar}
      backLabel={t('backToPlans')}
      badge={t('recoverSection.badge')}
      title={t('recoverSection.title')}
      description={t('recoverSection.desc')}
    >
      <div className="border-border/80 bg-card/60 rounded-lg border p-6 sm:p-8">
        <FlowSteps
          label={t('verification.stepsLabel')}
          current={STEP_NUMBERS[verification.step]}
          steps={[
            t('verification.emailStep'),
            t('verification.codeStep'),
            t('recoverSection.keyLabel'),
          ]}
        />

        <LicenseError errorCode={verification.errorCode} />

        {!showingResults && (
          <EmailVerificationForms
            flow="recover"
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
              verify: t('recoverSection.verifyBtn'),
            }}
          />
        )}

        {showingResults && recovered?.licenses.length === 0 && (
          <p
            role="status"
            className="border-border/60 bg-muted/20 text-muted-foreground rounded-lg border p-4 text-xs"
          >
            {t('recoverSection.empty')}
          </p>
        )}

        {showingResults && recovered && recovered.licenses.length > 0 && (
          <div className="space-y-4">
            {hasReadableKey && (
              <p role="status" className="text-muted-foreground text-xs">
                {recovered.emailDispatched && t('recoverSection.emailSent')}
                {!recovered.emailDispatched && t('recoverSection.emailNotSent')}
              </p>
            )}

            <ul className="space-y-3">
              {recovered.licenses.map((license) => (
                <li
                  key={license.licenseId}
                  className="border-border/60 bg-muted/20 space-y-3 rounded-lg border p-4"
                >
                  <p className="text-foreground text-xs font-semibold">
                    Rastro Plus
                  </p>

                  {license.activationKey && (
                    <LicenseKeyField activationKey={license.activationKey} />
                  )}

                  {license.activationKey === null && (
                    <div role="status" className="space-y-3">
                      <p className="text-muted-foreground text-xs">
                        {t('recoverSection.keyUnavailable')}
                      </p>
                      <Button
                        asChild
                        size="sm"
                        variant="outline"
                        className="text-xs font-semibold"
                      >
                        <Link href="/license/rotate">
                          {t('recoverSection.generateNewKey')}
                        </Link>
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </LicenseFlowShell>
  )
}
