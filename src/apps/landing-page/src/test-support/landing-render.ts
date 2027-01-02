import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import * as React from 'react'
import { vi } from 'vitest'

import en from '../../messages/en.json'
import ptBr from '../../messages/pt-br.json'

export const messages = { en, 'pt-br': ptBr }

export const catalogBody = {
  recommendedCurrency: 'brl',
  countryCode: 'BR',
  trialDays: 7,
  plans: [
    {
      priceId: 'price_year',
      productId: 'prod_plus',
      name: 'Rastro Plus',
      description: null,
      interval: 'year',
      intervalCount: 1,
      defaultCurrency: 'usd',
      currencyOptions: [
        { currency: 'usd', unitAmount: 9000 },
        { currency: 'brl', unitAmount: 39000 },
      ],
    },
    {
      priceId: 'price_month',
      productId: 'prod_plus',
      name: 'Rastro Plus',
      description: null,
      interval: 'month',
      intervalCount: 1,
      defaultCurrency: 'usd',
      currencyOptions: [
        { currency: 'usd', unitAmount: 900 },
        { currency: 'brl', unitAmount: 3900 },
      ],
    },
  ],
}

export interface ApiReply {
  status: number
  body: object
}

/** Same bodies as the response schemas of the API (PaymentWebhookController). */
export const emailCodeReplies: Record<string, ApiReply> = {
  '/billing/auth/send-code': {
    status: 200,
    body: { status: 'sent', email: 'ana@example.com' },
  },
  '/billing/auth/verify-code': {
    status: 200,
    body: {
      status: 'verified',
      email: 'ana@example.com',
      verificationToken: 'token-1',
    },
  },
}

export interface RecordedRequest {
  path: string
  body: Record<string, string>
}

/** Replaces fetch with fixed replies per API path and records what was sent. */
export function stubRastroApi(
  replies: Record<string, ApiReply>,
): RecordedRequest[] {
  const requests: RecordedRequest[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      const path = new URL(input).pathname
      const sent = init?.body ? JSON.parse(String(init.body)) : {}
      requests.push({ path, body: sent })
      const reply = replies[path]
      if (!reply) return new Response('{}', { status: 503 })
      return new Response(JSON.stringify(reply.body), { status: reply.status })
    }),
  )

  return requests
}

export function renderLanding(
  element: React.ReactElement,
  locale: keyof typeof messages = 'pt-br',
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(element, {
    wrapper: ({ children }) =>
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(NextIntlClientProvider, {
          locale,
          messages: messages[locale],
          children,
        }),
      ),
  })
}
