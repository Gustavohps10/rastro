import type { AddonViewDescriptor } from '@rastrokit/application'
import type { SidebarMenuItem } from '@rastrokit/sdk'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { useHostBridge } from '@/hooks/use-host-bridge'

const ADDON_UI_QUERY_KEY = 'addon-ui'

/** Os addons podem entrar, sair ou recarregar com o app aberto. */
function useRefreshOnAddonChange(): void {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()

  useEffect(() => {
    const refresh = (): void => {
      void queryClient.invalidateQueries({ queryKey: [ADDON_UI_QUERY_KEY] })
    }

    const unsubscribeInstalled = bridge.events?.on(
      'addons:installed-changed',
      refresh,
    )
    const unsubscribeFailures = bridge.events?.on(
      'addons:load-failures-changed',
      refresh,
    )

    return () => {
      unsubscribeInstalled?.()
      unsubscribeFailures?.()
    }
  }, [bridge, queryClient])
}

export function useAddonViews() {
  const bridge = useHostBridge()
  useRefreshOnAddonChange()

  return useQuery<readonly AddonViewDescriptor[]>({
    queryKey: [ADDON_UI_QUERY_KEY, 'views'],
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const response = await bridge.addons.listViews()
      if (!response.isSuccess || response.data === undefined)
        return Promise.reject(new Error('ADDON_VIEWS_UNAVAILABLE'))
      return response.data
    },
  })
}

export function useAddonSidebarMenus() {
  const bridge = useHostBridge()
  useRefreshOnAddonChange()

  return useQuery<readonly SidebarMenuItem[]>({
    queryKey: [ADDON_UI_QUERY_KEY, 'sidebar-menus'],
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    queryFn: async () => {
      const response = await bridge.addons.getSidebarMenus()
      if (!response.isSuccess || response.data === undefined)
        return Promise.reject(new Error('ADDON_MENUS_UNAVAILABLE'))
      return response.data
    },
  })
}
