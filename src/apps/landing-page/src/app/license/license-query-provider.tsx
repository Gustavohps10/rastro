'use client'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import * as React from 'react'

const PUBLIC_DATA_STALE_MS = 5 * 60 * 1000

export function LicenseQueryProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: PUBLIC_DATA_STALE_MS, retry: false },
        },
      }),
  )

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}
