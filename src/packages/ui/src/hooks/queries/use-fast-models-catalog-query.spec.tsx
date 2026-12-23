import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  MODELS_DEV_CACHE_KEY,
  resetFastModelsCatalogCacheForTests,
} from '@/components/time-bar/agent-fast-model-catalog'

const mockRunLocalCommand = vi.fn()

vi.mock('@/hooks', () => ({
  useHostBridge: () => ({
    localCommands: {
      run: mockRunLocalCommand,
    },
  }),
}))

import { useFastModelsCatalogQuery } from './use-fast-models-catalog-query'

function createWrapper(client: QueryClient) {
  return function Wrapper({ children }: { readonly children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}

describe('useFastModelsCatalogQuery', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetFastModelsCatalogCacheForTests()
    vi.restoreAllMocks()
    mockRunLocalCommand.mockReset()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('loads models.dev and agy models via useQuery and deduplicates shared cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        anthropic: {
          models: {
            'claude-haiku-5-5': {
              id: 'claude-haiku-5-5',
              family: 'claude-haiku',
              release_date: '2026-10-07',
              tool_call: true,
              structured_output: true,
              cost: { input: 0.1, output: 0.5 },
            },
          },
        },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    mockRunLocalCommand.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        exitCode: 0,
        stdout: 'gemini-4-hydrogen-low\tGemini Hydrogen (Low)',
        stderr: '',
      },
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const wrapper = createWrapper(queryClient)

    const first = renderHook(() => useFastModelsCatalogQuery(), { wrapper })
    const second = renderHook(() => useFastModelsCatalogQuery(), { wrapper })

    await waitFor(() => {
      expect(first.result.current?.['anthropic']?.[0]?.id).toBe(
        'claude-haiku-5-5',
      )
      expect(first.result.current?.['antigravity']?.[0]?.id).toBe(
        'gemini-4-hydrogen-low',
      )
      expect(second.result.current?.['antigravity']?.[0]?.id).toBe(
        'gemini-4-hydrogen-low',
      )
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(mockRunLocalCommand).toHaveBeenCalledTimes(1)
  })

  it('refreshes stale initialData in background when cached providers lack antigravity', async () => {
    window.localStorage.setItem(
      MODELS_DEV_CACHE_KEY,
      JSON.stringify({
        fetchedAt: Date.now(),
        providers: {
          openai: [
            {
              id: 'gpt-6-luna',
              family: 'gpt-luna',
              releaseDate: '2026-09-22',
              status: '',
              toolCall: true,
              structuredOutput: true,
              costInput: 0.1,
              costOutput: 0.5,
            },
          ],
        },
      }),
    )

    vi.stubGlobal('fetch', vi.fn())
    mockRunLocalCommand.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        exitCode: 0,
        stdout: 'gemini-4-hydrogen-low\tGemini Hydrogen (Low)',
        stderr: '',
      },
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const wrapper = createWrapper(queryClient)

    const { result } = renderHook(() => useFastModelsCatalogQuery(), {
      wrapper,
    })

    // Immediately available via initialData before async discovery completes
    expect(result.current?.['openai']?.[0]?.id).toBe('gpt-6-luna')

    await waitFor(() => {
      expect(result.current?.['antigravity']?.[0]?.id).toBe(
        'gemini-4-hydrogen-low',
      )
    })
  })
})
