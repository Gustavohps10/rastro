import { headers } from 'next/headers'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages } from 'next-intl/server'

import { PageShell } from '@/app/components/page-shell'

async function resolveOAuthLocale(): Promise<'pt-br' | 'en'> {
  const headerList = await headers()
  const acceptLanguage = headerList.get('accept-language')

  if (acceptLanguage && acceptLanguage.toLowerCase().includes('pt')) {
    return 'pt-br'
  }

  return 'en'
}

export default async function OAuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const locale = await resolveOAuthLocale()
  const messages = await getMessages({ locale })

  return (
    <PageShell locale={locale}>
      <NextIntlClientProvider locale={locale} messages={messages}>
        {children}
      </NextIntlClientProvider>
    </PageShell>
  )
}
