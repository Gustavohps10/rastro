import type { AppSettings } from '@rastrokit/application'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useHostBridge } from '@/hooks/use-host-bridge'

export const SYSTEM_SETTINGS_QUERY_KEY = ['system', 'settings'] as const

const EMPTY_AUTO_UPDATE_MAP: Record<string, boolean> = {}

export function useAddonAutoUpdatePreferences() {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()

  const { data: settings } = useQuery<AppSettings>({
    queryKey: SYSTEM_SETTINGS_QUERY_KEY,
    queryFn: () => bridge.system.getSettings(),
    staleTime: 60_000,
  })

  const autoUpdateMap = settings?.addonAutoUpdate ?? EMPTY_AUTO_UPDATE_MAP

  const toggleMutation = useMutation({
    mutationFn: async (input: { addonId: string; enabled: boolean }) => {
      const current = await bridge.system.getSettings()
      const nextAutoUpdate: Record<string, boolean> = {
        ...(current.addonAutoUpdate ?? {}),
        [input.addonId]: input.enabled,
      }

      const nextSettings: AppSettings = {
        ...current,
        addonAutoUpdate: nextAutoUpdate,
      }

      await bridge.system.saveSettings(nextSettings)
      return nextSettings
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: SYSTEM_SETTINGS_QUERY_KEY })
      const previous = queryClient.getQueryData<AppSettings>(
        SYSTEM_SETTINGS_QUERY_KEY,
      )

      const nextSettings: AppSettings = {
        ...(previous ?? {}),
        addonAutoUpdate: {
          ...(previous?.addonAutoUpdate ?? {}),
          [input.addonId]: input.enabled,
        },
      }

      queryClient.setQueryData<AppSettings>(
        SYSTEM_SETTINGS_QUERY_KEY,
        nextSettings,
      )

      return { previous }
    },
    onError: (error, input, context) => {
      void error
      void input
      if (context?.previous)
        queryClient.setQueryData(SYSTEM_SETTINGS_QUERY_KEY, context.previous)

      toast.error('Não foi possível salvar a preferência de auto-atualização.')
    },
    onSuccess: (savedSettings) => {
      queryClient.setQueryData<AppSettings>(
        SYSTEM_SETTINGS_QUERY_KEY,
        savedSettings,
      )
    },
  })

  const isAutoUpdateEnabled = (addonId: string): boolean => {
    return autoUpdateMap[addonId] !== false
  }

  const setAutoUpdateEnabled = (addonId: string, enabled: boolean) => {
    toggleMutation.mutate({ addonId, enabled })
  }

  return {
    autoUpdateMap,
    isLoaded: settings !== undefined,
    isAutoUpdateEnabled,
    setAutoUpdateEnabled,
    isSaving: toggleMutation.isPending,
  }
}
