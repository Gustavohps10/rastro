import type { AddonObserverTimelineSnapshot } from '@rastrokit/application'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'

import { useHostBridge } from '@/hooks'

export const OBSERVER_TIMELINE_UPDATED_CHANNEL = 'addons:observer-updated'
export const OBSERVER_TIMELINE_LIVE_REFETCH_MS = 15_000

export interface ObserverTimelineUpdatedEvent {
  readonly workspaceId?: string
  readonly date?: string
}

export interface UseObserverTimelineQueryOptions {
  readonly isLive?: boolean
  readonly refetchIntervalMs?: number
}

export function getObserverTimelineQueryKey(
  workspaceId: string | undefined,
  dateKey: string,
): readonly [string, string | undefined, string] {
  return ['observer-timeline', workspaceId, dateKey]
}

export function useObserverTimelineQuery(
  workspaceId: string | undefined,
  dateKey: string,
  options?: UseObserverTimelineQueryOptions,
) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const forceRefreshRef = useRef(false)
  const isLive = options?.isLive === true
  const refetchIntervalMs =
    options?.refetchIntervalMs !== undefined
      ? options.refetchIntervalMs
      : OBSERVER_TIMELINE_LIVE_REFETCH_MS

  const query = useQuery<AddonObserverTimelineSnapshot | null>({
    queryKey: getObserverTimelineQueryKey(workspaceId, dateKey),
    enabled: Boolean(workspaceId),
    networkMode: 'always',
    staleTime: 0,
    gcTime: 10 * 60_000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (!workspaceId) return null

      const response = await bridge.addons.getObserverTimeline({
        body: { workspaceId, date: dateKey, localOnly: true },
      })

      if (!response?.isSuccess || !response.data) {
        return null
      }

      return response.data
    },
  })

  const refresh = useQuery({
    queryKey: ['observer-timeline-refresh', workspaceId, dateKey],
    enabled: Boolean(workspaceId) && query.isFetched,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchInterval: isLive ? refetchIntervalMs : false,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      const forceRefresh = forceRefreshRef.current
      forceRefreshRef.current = false
      if (!workspaceId) return null
      const response = await bridge.addons.getObserverTimeline({
        body: {
          workspaceId,
          date: dateKey,
          ...(forceRefresh ? { forceRefresh: true } : {}),
        },
      })
      if (response?.isSuccess && response.data) {
        const hasLiveItems = response.data.tracks.some((track) =>
          track.items.some(
            (item) =>
              item.metadata?.isLive === true || item.itemId.startsWith('live-'),
          ),
        )
        if (hasLiveItems || forceRefresh) {
          queryClient.setQueryData(
            getObserverTimelineQueryKey(workspaceId, dateKey),
            response.data,
          )
        }
      }
      return null
    },
  })

  useEffect(() => {
    if (!workspaceId || !bridge.events?.on) return

    const unsubscribe = bridge.events.on<ObserverTimelineUpdatedEvent>(
      OBSERVER_TIMELINE_UPDATED_CHANNEL,
      (payload) => {
        if (payload?.workspaceId && payload.workspaceId !== workspaceId) {
          return
        }
        if (payload?.date && payload.date !== dateKey) {
          void queryClient.invalidateQueries({
            queryKey: getObserverTimelineQueryKey(workspaceId, payload.date),
            refetchType: 'none',
          })
          return
        }

        void queryClient.invalidateQueries({
          queryKey: getObserverTimelineQueryKey(workspaceId, dateKey),
        })
      },
    )

    return () => {
      unsubscribe()
    }
  }, [bridge, workspaceId, dateKey, queryClient])

  const manualRefetch = useCallback(() => {
    forceRefreshRef.current = true
    return refresh.refetch()
  }, [refresh])

  return {
    ...query,
    isFetching: query.isFetching || refresh.isFetching,
    refetch: manualRefetch,
  }
}
