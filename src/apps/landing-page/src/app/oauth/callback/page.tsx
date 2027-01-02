import { Button } from '@rastrokit/ui/button'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react'
import { headers } from 'next/headers'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

import { Footer } from '@/app/components/footer'
import { Navbar } from '@/app/components/navbar'
import { createOAuthDesktopCallbackUrl } from '@/lib/desktop-links'
import { WEB_LICENSE_OAUTH_STATE_PREFIX } from '@/lib/google-web-oauth'

import { OAuthAutoRedirect } from './oauth-auto-redirect'
import {
  readSingleParam,
  resolveOAuthCallbackOutcome,
} from './oauth-callback-outcome'
import { WebLicenseOAuthCallback } from './web-license-oauth-callback'

async function resolveOAuthLocale(): Promise<'pt-br' | 'en'> {
  const headerList = await headers()
  const acceptLanguage = headerList.get('accept-language')

  if (acceptLanguage && acceptLanguage.toLowerCase().includes('pt')) {
    return 'pt-br'
  }

  return 'en'
}

export default async function OAuthCallbackPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const locale = await resolveOAuthLocale()
  const t = await getTranslations({ locale, namespace: 'oauthCallback' })
  const params = await searchParams

  const outcome = resolveOAuthCallbackOutcome(params)
  const state = readSingleParam(params.state)

  const isWebLicenseFlow =
    state !== null && state.startsWith(WEB_LICENSE_OAUTH_STATE_PREFIX)

  const urlSearchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) {
      if (Array.isArray(value)) {
        value.forEach((v) => urlSearchParams.append(key, v))
        continue
      }
      urlSearchParams.append(key, value)
    }
  }

  const query = urlSearchParams.toString()
  const deepLinkUrl = createOAuthDesktopCallbackUrl(
    query,
    process.env.NODE_ENV === 'development',
  )

  // The app keeps waiting until it hears back, so a refusal is returned too.
  const canReturnToDesktop = state !== null
  const homeHref = `/${locale}`

  return (
    <div className="bg-background text-foreground selection:bg-primary/30 relative flex min-h-screen flex-col antialiased">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[360px] bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(120,120,140,0.12),transparent)] dark:bg-[radial-gradient(ellipse_60%_50%_at_50%_-10%,rgba(180,180,210,0.08),transparent)]"
      />
      <Navbar />

      <main className="flex flex-1 items-center justify-center px-6 pt-28 pb-20 sm:pt-32">
        <div className="w-full max-w-lg">
          <div className="border-border/80 bg-card/60 overflow-hidden rounded-lg border">
            {isWebLicenseFlow && (
              <WebLicenseOAuthCallback
                outcome={outcome}
                state={state}
                fallbackLocale={locale}
              />
            )}

            {!isWebLicenseFlow && outcome.kind !== 'authorized' && (
              <>
                <div className="p-7 sm:p-8">
                  <div className="border-destructive/30 bg-destructive/10 text-destructive inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium">
                    <AlertTriangle className="size-3.5" />
                    {t('errorBadge')}
                  </div>

                  <h1 className="text-foreground mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                    {t('errorTitle')}
                  </h1>

                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {outcome.kind === 'denied' && t('errorDenied')}
                    {outcome.kind === 'failed' && t('errorFallback')}
                  </p>
                </div>

                <div className="border-border/70 bg-card/40 flex flex-wrap justify-end gap-3 border-t px-7 py-4 sm:px-8">
                  {canReturnToDesktop && (
                    <Button
                      asChild
                      size="sm"
                      className="bg-foreground text-background hover:bg-foreground/90 gap-2 text-xs font-medium"
                    >
                      <a href={deepLinkUrl}>
                        <ExternalLink className="size-3.5" />
                        {t('openDesktop')}
                      </a>
                    </Button>
                  )}

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="gap-2 text-xs font-medium"
                  >
                    <Link href={homeHref}>
                      <ArrowLeft className="size-3.5" />
                      {t('backHome')}
                    </Link>
                  </Button>
                </div>

                {canReturnToDesktop && (
                  <OAuthAutoRedirect deepLinkUrl={deepLinkUrl} />
                )}
              </>
            )}

            {!isWebLicenseFlow && outcome.kind === 'authorized' && (
              <>
                <div className="p-7 sm:p-8">
                  <div className="border-border/80 bg-muted/50 text-muted-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-medium">
                    <CheckCircle2 className="size-3.5 text-emerald-500" />
                    {t('successBadge')}
                  </div>

                  <h1 className="text-foreground mt-4 text-xl font-semibold tracking-tight sm:text-2xl">
                    {t('successTitle')}
                  </h1>

                  <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                    {t('successDesc')}
                  </p>
                </div>

                <div className="border-border/70 bg-card/40 flex flex-col gap-3 border-t px-7 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
                  <Button
                    asChild
                    size="sm"
                    className="bg-foreground text-background hover:bg-foreground/90 w-full gap-2 text-xs font-medium sm:w-auto"
                  >
                    <a href={deepLinkUrl}>
                      <ExternalLink className="size-3.5" />
                      {t('openDesktop')}
                    </a>
                  </Button>

                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="w-full gap-2 text-xs font-medium sm:w-auto"
                  >
                    <Link href={homeHref}>
                      <ArrowLeft className="size-3.5" />
                      {t('backHome')}
                    </Link>
                  </Button>
                </div>

                <OAuthAutoRedirect deepLinkUrl={deepLinkUrl} />
              </>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  )
}
