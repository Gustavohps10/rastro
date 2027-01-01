import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'

import { useQualityGate } from './use-quality-gate'

describe('useQualityGate', () => {
  it('conta como carregando enquanto o banco do espaço não abriu', () => {
    const client = new QueryClient()
    const { result } = renderHook(() => useQualityGate(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    })

    expect(result.current.isLoading).toBe(true)
  })
})
