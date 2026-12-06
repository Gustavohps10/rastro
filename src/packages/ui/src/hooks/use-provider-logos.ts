import type { AddonManifestViewModel } from '@rastrokit/shared/view-models'
import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'

import { useHostBridge } from '@/hooks/use-host-bridge'

export function useProviderLogos(): ReadonlyMap<string, string> {
  const bridge = useHostBridge()

  const { data: installedAddons = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      const response = await bridge.addons.listInstalled()
      if (!response.isSuccess) return []
      return response.data ?? []
    },
    staleTime: 60_000,
  })

  return useMemo(() => {
    const map = new Map<string, string>()

    for (const addon of installedAddons) {
      if (addon.logo) {
        map.set(addon.id, addon.logo)
      }
    }

    return map
  }, [installedAddons])
}
