'use client'

import { useQuery } from '@tanstack/react-query'

import {
  ensureFastModelsCatalog,
  FAST_MODELS_CATALOG_QUERY_KEY,
  type FastModelsCatalog,
  getCachedFastModelsCatalog,
  getCachedFastModelsCatalogUpdatedAt,
  MODELS_DEV_CACHE_TTL_MS,
} from '@/components/time-bar/agent-fast-model-catalog'
import { useHostBridge } from '@/hooks'

export interface UseFastModelsCatalogQueryOptions {
  readonly enabled?: boolean
}

export function useFastModelsCatalogQuery(
  options: UseFastModelsCatalogQueryOptions = {},
): FastModelsCatalog | null {
  const { enabled = true } = options
  const bridge = useHostBridge()

  const { data } = useQuery<FastModelsCatalog | null>({
    queryKey: FAST_MODELS_CATALOG_QUERY_KEY,
    queryFn: () =>
      ensureFastModelsCatalog({
        runLocalCommand: (request) => bridge.localCommands.run(request),
      }),
    initialData: () => getCachedFastModelsCatalog(),
    initialDataUpdatedAt: () => getCachedFastModelsCatalogUpdatedAt(),
    staleTime: MODELS_DEV_CACHE_TTL_MS,
    gcTime: MODELS_DEV_CACHE_TTL_MS,
    enabled,
  })

  if (!data) {
    return null
  }

  return data
}
