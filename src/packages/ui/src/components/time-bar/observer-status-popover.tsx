'use client'

import type {
  AddonObserverSectionSummary,
  AddonObserverTimelineTrackSummary,
  AddonOperationalActionDefinition,
  AddonOperationalItem,
} from '@rastrokit/application'
import type { AddonManifestViewModel } from '@rastrokit/shared/view-models'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import {
  Activity,
  ArrowUpRight,
  Clock,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'
import {
  OBSERVER_TIMELINE_LIVE_REFETCH_MS,
  useObserverTimelineQuery,
} from '@/pages/monitoring/hooks/use-observer-timeline-query'
import {
  formatDuration,
  groupAddonItemsByLane,
  type MonitoringAddonLane,
  resolveAddonVariant,
} from '@/pages/monitoring/monitoring-utils'
import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import {
  type PendingTimeEntryDraft,
  usePendingTimeEntryDraftStore,
} from '@/stores/pendingTimeEntryDraftStore'

const MAX_LANES_PER_OBSERVER = 4

function statusBadgeClass(
  status: AddonObserverSectionSummary['status'],
): string {
  if (status === 'active') {
    return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
  }

  if (status === 'paused') {
    return 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400'
  }

  if (status === 'error') {
    return 'border-destructive/40 bg-destructive/15 text-destructive'
  }

  return 'border-border bg-muted text-muted-foreground'
}

interface LiveObserverItemRowProps {
  readonly addonId: string
  readonly item: AddonOperationalItem
  readonly executingKey: string | null
  readonly onAction: (
    addonId: string,
    item: AddonOperationalItem,
    action: AddonOperationalActionDefinition,
  ) => void
}

function LiveObserverItemRow({
  addonId,
  item,
  executingKey,
  onAction,
}: LiveObserverItemRowProps) {
  const durationLabel =
    item.durationSeconds !== undefined && item.durationSeconds > 0
      ? formatDuration(item.durationSeconds)
      : null

  return (
    <div className="space-y-2 rounded-md border border-emerald-500/25 bg-emerald-500/5 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {item.iconUrl ? (
            <img
              src={item.iconUrl}
              alt=""
              className="mt-0.5 size-4 shrink-0 rounded-sm object-contain"
            />
          ) : (
            <span className="mt-1.5 size-1.5 shrink-0 animate-pulse rounded-full bg-emerald-500" />
          )}
          <div className="min-w-0 flex-1">
            <div className="text-foreground truncate text-xs font-medium">
              {item.title}
            </div>
            {item.subtitle && (
              <div className="text-muted-foreground truncate text-[11px]">
                {item.subtitle}
              </div>
            )}
          </div>
        </div>

        {durationLabel && (
          <span className="text-muted-foreground flex shrink-0 items-center gap-1 font-mono text-[10px]">
            <Clock className="size-3" />
            {durationLabel}
          </span>
        )}
      </div>

      {item.availableActions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {item.availableActions.map((action) => {
            const actionKey = `${addonId}:${item.itemId}:${action.id}`
            const isExecuting = executingKey === actionKey
            const buttonVariant = action.variant ? action.variant : 'outline'

            return (
              <Button
                key={action.id}
                type="button"
                size="sm"
                variant={buttonVariant}
                disabled={isExecuting}
                className="h-6 rounded-md px-2 text-[11px]"
                onClick={() => onAction(addonId, item, action)}
              >
                {isExecuting && (
                  <Loader2 className="mr-1 size-3 animate-spin" />
                )}
                {action.label}
              </Button>
            )
          })}
        </div>
      )}
    </div>
  )
}

interface UnifiedObserverCard {
  readonly addonId: string
  readonly addonName: string
  readonly addonIconUrl?: string
  readonly status: AddonObserverSectionSummary['status']
  readonly statusLabel: string
  readonly liveItems: readonly AddonOperationalItem[]
  readonly todayTotalSeconds: number
  readonly topLanes: readonly MonitoringAddonLane[]
  readonly totalLaneCount: number
  readonly canConfigure: boolean
}

function buildDraftFromLane(
  lane: MonitoringAddonLane,
): PendingTimeEntryDraft | null {
  if (lane.items.length === 0) return null

  let startMs = Infinity
  let endMs = -Infinity

  for (const item of lane.items) {
    if (item.span.start < startMs) startMs = item.span.start
    if (item.span.end > endMs) endMs = item.span.end
  }

  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return null
  }

  return {
    startDate: new Date(startMs).toISOString(),
    endDate: new Date(endMs).toISOString(),
    durationSeconds: lane.totalSeconds,
    comments: lane.label,
  }
}

export function ObserverStatusPopover({
  isVertical,
  isMini,
}: {
  isVertical: boolean
  isMini?: boolean
}) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { workspace } = useWorkspace()
  const activeWorkspaceId = workspace?.id
  const openAddonSettingsDialog = useAddonSettingsDialogStore((s) => s.open)
  const setPendingTimeEntryDraft = usePendingTimeEntryDraftStore(
    (s) => s.setDraft,
  )

  const [open, setOpen] = useState(false)
  const [executingKey, setExecutingKey] = useState<string | null>(null)
  const todayKey = format(new Date(), 'yyyy-MM-dd')

  const {
    data: sections = [],
    isFetching: isFetchingSnapshots,
    refetch: refetchSnapshots,
  } = useQuery<readonly AddonObserverSectionSummary[]>({
    queryKey: ['observer-snapshots', activeWorkspaceId],
    enabled: Boolean(activeWorkspaceId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: open ? OBSERVER_TIMELINE_LIVE_REFETCH_MS : false,
    refetchIntervalInBackground: false,
    queryFn: async () => {
      if (!activeWorkspaceId || !bridge.addons?.getObserverSnapshots) {
        return []
      }

      const response = await bridge.addons.getObserverSnapshots({
        body: { workspaceId: activeWorkspaceId },
      })
      if (!response?.isSuccess || !Array.isArray(response.data)) {
        return []
      }

      return response.data
    },
  })

  const {
    data: timeline = null,
    isFetching: isFetchingTimeline,
    refetch: refetchTimeline,
  } = useObserverTimelineQuery(activeWorkspaceId, todayKey, {
    isLive: open,
  })

  const { data: installedAddons = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      if (!bridge.addons?.listInstalled) {
        return []
      }

      const response = await bridge.addons.listInstalled()
      if (!response || !response.isSuccess || !response.data) {
        return []
      }

      return response.data
    },
  })

  const installedAddonsById = useMemo(() => {
    const map = new Map<string, AddonManifestViewModel>()
    for (const addon of installedAddons) {
      map.set(addon.id, addon)
    }
    return map
  }, [installedAddons])

  useEffect(() => {
    if (!activeWorkspaceId || !bridge.events?.on) return

    const unsubscribe = bridge.events.on<{ workspaceId?: string }>(
      'addons:observer-updated',
      (payload) => {
        if (payload?.workspaceId && payload.workspaceId !== activeWorkspaceId) {
          return
        }

        void queryClient.invalidateQueries({
          queryKey: ['observer-snapshots', activeWorkspaceId],
        })
      },
    )

    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe()
      }
    }
  }, [activeWorkspaceId, bridge, queryClient])

  useEffect(() => {
    if (!open) return

    void refetchSnapshots()
    void refetchTimeline()

    const handleWindowBlur = () => {
      setOpen(false)
    }

    window.addEventListener('blur', handleWindowBlur)
    return () => {
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [open, refetchSnapshots, refetchTimeline])

  const observerCards = useMemo<readonly UnifiedObserverCard[]>(() => {
    const tracksByAddonId = new Map<string, AddonObserverTimelineTrackSummary>()
    if (timeline) {
      for (const track of timeline.tracks) {
        tracksByAddonId.set(track.addonId, track)
      }
    }

    const orderedAddonIds: string[] = []
    const seen = new Set<string>()

    for (const section of sections) {
      if (!seen.has(section.addonId)) {
        seen.add(section.addonId)
        orderedAddonIds.push(section.addonId)
      }
    }

    if (timeline) {
      for (const track of timeline.tracks) {
        if (!seen.has(track.addonId)) {
          seen.add(track.addonId)
          orderedAddonIds.push(track.addonId)
        }
      }
    }

    const sectionsByAddonId = new Map<string, AddonObserverSectionSummary>()
    for (const section of sections) {
      sectionsByAddonId.set(section.addonId, section)
    }

    return orderedAddonIds.map((addonId, index) => {
      const section = sectionsByAddonId.get(addonId)
      const track = tracksByAddonId.get(addonId)
      const addonName = section
        ? section.addonName
        : track
          ? track.addonName
          : addonId
      const addonIconUrl = section?.addonIconUrl
        ? section.addonIconUrl
        : track?.addonIconUrl

      const lanes = track
        ? groupAddonItemsByLane(
            track.addonId,
            resolveAddonVariant(track.addonId, index),
            track.addonName,
            track.items,
          )
        : []

      return {
        addonId,
        addonName,
        addonIconUrl,
        status: section ? section.status : 'idle',
        statusLabel: section ? section.statusLabel : 'Registrado hoje',
        liveItems: section ? section.items : [],
        todayTotalSeconds: track ? track.totalSeconds : 0,
        topLanes: lanes.slice(0, MAX_LANES_PER_OBSERVER),
        totalLaneCount: lanes.length,
        canConfigure: installedAddonsById.has(addonId),
      }
    })
  }, [sections, timeline, installedAddonsById])

  const activeObservers = useMemo(
    () => observerCards.filter((card) => card.status === 'active'),
    [observerCards],
  )
  const activeCount = activeObservers.length

  const totalObservedTodaySeconds = useMemo(
    () => observerCards.reduce((sum, card) => sum + card.todayTotalSeconds, 0),
    [observerCards],
  )

  const isRefreshing = isFetchingSnapshots || isFetchingTimeline

  const handleRefresh = useCallback(() => {
    void refetchSnapshots()
    void refetchTimeline()
  }, [refetchSnapshots, refetchTimeline])

  const handleAction = useCallback(
    async (
      addonId: string,
      item: AddonOperationalItem,
      action: AddonOperationalActionDefinition,
    ) => {
      if (!activeWorkspaceId || !bridge.addons?.executeOperationalAction) return

      const actionKey = `${addonId}:${item.itemId}:${action.id}`
      setExecutingKey(actionKey)
      try {
        const response = await bridge.addons.executeOperationalAction({
          body: {
            addonId,
            scope: { kind: 'workspace', workspaceId: activeWorkspaceId },
            providerId: 'observer-popover',
            itemId: item.itemId,
            actionId: action.id,
          },
        })

        if (!response?.isSuccess) {
          toast.error(
            response?.error
              ? response.error
              : 'Falha ao executar ação do observador',
          )
          return
        }

        await refetchSnapshots()
        await refetchTimeline()
      } finally {
        setExecutingKey(null)
      }
    },
    [activeWorkspaceId, bridge, refetchSnapshots, refetchTimeline],
  )

  const isWidgetWindow =
    typeof window !== 'undefined' && window.location.hash.includes('/widgets/')

  const handleOpenAddonSettings = useCallback(
    (addonId: string) => {
      const addon = installedAddonsById.get(addonId)
      if (!addon) return
      setOpen(false)

      if (isWidgetWindow) {
        void bridge.system?.navigateMainWindow?.({
          body: {
            openAddonSettings: {
              addonId: addon.id,
              initialCapability: 'observer',
            },
          },
        })
        return
      }

      openAddonSettingsDialog(addon, 'observer')
    },
    [installedAddonsById, isWidgetWindow, bridge, openAddonSettingsDialog],
  )

  const handleCreateTimeEntryFromLane = useCallback(
    (lane: MonitoringAddonLane) => {
      if (!activeWorkspaceId) return
      const draft = buildDraftFromLane(lane)
      if (!draft) return

      setOpen(false)
      const targetPath = `/workspaces/${activeWorkspaceId}/time-entries`

      if (isWidgetWindow) {
        void bridge.system?.navigateMainWindow?.({
          body: {
            path: targetPath,
            pendingTimeEntryDraft: draft,
          },
        })
        return
      }

      setPendingTimeEntryDraft(draft)
      navigate(targetPath)
    },
    [
      activeWorkspaceId,
      isWidgetWindow,
      bridge,
      setPendingTimeEntryDraft,
      navigate,
    ],
  )

  const handleOpenMonitoring = useCallback(() => {
    if (!activeWorkspaceId) return
    setOpen(false)
    const targetPath = `/workspaces/${activeWorkspaceId}/watch`

    if (isWidgetWindow) {
      void bridge.system?.navigateMainWindow?.({
        body: { path: targetPath },
      })
      return
    }

    navigate(targetPath)
  }, [activeWorkspaceId, isWidgetWindow, bridge, navigate])

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <TooltipProvider delayDuration={250}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Observadores em segundo plano"
                data-testid="timerbar-observers-button"
                className={cn(
                  'relative shrink-0 p-0 transition-colors',
                  activeCount > 0
                    ? 'text-emerald-500 hover:bg-emerald-500/15 hover:text-emerald-400'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  isMini ? 'size-4 rounded-[3px]' : 'size-[22px] rounded-md',
                )}
              >
                <Eye className={cn(isMini ? 'size-2.5' : 'size-3.5')} />
                {activeCount > 0 && (
                  <span
                    data-testid="timerbar-observers-active-dot"
                    className={cn(
                      'ring-background absolute rounded-full bg-emerald-500 ring-1',
                      isMini
                        ? 'top-0 right-0 size-1'
                        : 'top-0.5 right-0.5 size-1.5',
                    )}
                  />
                )}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent
            side={isVertical ? 'right' : 'top'}
            className="space-y-1.5"
          >
            <p className="font-medium">
              Observadores ({activeCount}{' '}
              {activeCount === 1 ? 'ativo' : 'ativos'})
            </p>
            {activeObservers.length > 0 && (
              <div className="space-y-1">
                {activeObservers.map((card) => (
                  <div
                    key={card.addonId}
                    className="flex items-center gap-1.5 text-[11px]"
                  >
                    {card.addonIconUrl ? (
                      <img
                        src={card.addonIconUrl}
                        alt=""
                        className="size-3.5 shrink-0 rounded-sm object-contain"
                      />
                    ) : (
                      <Activity className="size-3 shrink-0 opacity-80" />
                    )}
                    <span className="truncate">{card.addonName}</span>
                  </div>
                ))}
              </div>
            )}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <PopoverContent
        side={isVertical ? 'right' : 'top'}
        align="end"
        sideOffset={8}
        onPointerDownOutside={() => setOpen(false)}
        onInteractOutside={() => setOpen(false)}
        onEscapeKeyDown={() => setOpen(false)}
        className="w-96 max-w-[92vw] overflow-hidden rounded-lg p-0 shadow-xl"
      >
        <div className="bg-muted/30 flex items-center justify-between border-b px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Eye className="size-3.5 text-emerald-500" />
            <span>Observadores</span>
            <Badge
              variant="outline"
              className="rounded-md font-mono text-[10px]"
            >
              {activeCount} {activeCount === 1 ? 'ativo' : 'ativos'}
            </Badge>
            {totalObservedTodaySeconds > 0 && (
              <Badge
                variant="outline"
                className="rounded-md font-mono text-[10px] text-sky-700 dark:text-sky-300"
              >
                {formatDuration(totalObservedTodaySeconds)} hoje
              </Badge>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Atualizar observadores"
            className="size-6 rounded-md"
            disabled={isRefreshing}
            onClick={handleRefresh}
          >
            <RefreshCw
              className={cn('size-3', isRefreshing && 'animate-spin')}
            />
          </Button>
        </div>

        <div className="max-h-96 divide-y overflow-y-auto">
          {observerCards.length === 0 && (
            <div className="text-muted-foreground px-3.5 py-5 text-center text-xs">
              <p className="text-foreground font-medium">
                Nenhum observador ativo
              </p>
              <p className="mt-1 text-[11px]">
                Ative ou configure um addon observador nas configurações do
                workspace.
              </p>
            </div>
          )}

          {observerCards.map((card) => (
            <div key={card.addonId} className="space-y-2.5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {card.addonIconUrl ? (
                    <img
                      src={card.addonIconUrl}
                      alt=""
                      className="size-4 shrink-0 rounded-sm object-contain"
                    />
                  ) : (
                    <div className="bg-muted flex size-4 shrink-0 items-center justify-center rounded-sm border">
                      <Activity className="text-muted-foreground size-2.5" />
                    </div>
                  )}
                  <span className="truncate text-xs font-semibold">
                    {card.addonName}
                  </span>

                  {card.canConfigure && (
                    <button
                      type="button"
                      aria-label={`Configurar ${card.addonName}`}
                      onClick={() => handleOpenAddonSettings(card.addonId)}
                      className="group/gear text-muted-foreground/60 hover:bg-muted hover:text-foreground inline-flex size-5 cursor-pointer items-center justify-center rounded-md transition-colors duration-150"
                    >
                      <Settings className="size-3 transition-transform duration-200 group-hover/gear:rotate-45" />
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {card.todayTotalSeconds > 0 && (
                    <span className="text-muted-foreground font-mono text-[10px]">
                      {formatDuration(card.todayTotalSeconds)}
                    </span>
                  )}
                  <span
                    className={cn(
                      'rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                      statusBadgeClass(card.status),
                    )}
                  >
                    {card.statusLabel}
                  </span>
                </div>
              </div>

              {card.liveItems.length > 0 && (
                <div className="space-y-1.5">
                  {card.liveItems.map((item) => (
                    <LiveObserverItemRow
                      key={item.itemId}
                      addonId={card.addonId}
                      item={item}
                      executingKey={executingKey}
                      onAction={handleAction}
                    />
                  ))}
                </div>
              )}

              {card.topLanes.length > 0 && (
                <div className="space-y-1">
                  <p className="text-muted-foreground text-[10px] font-semibold tracking-wider uppercase">
                    Resumo de hoje
                  </p>
                  <div className="space-y-1">
                    {card.topLanes.map((lane) => (
                      <div
                        key={lane.rowId}
                        className="bg-muted/25 border-border/50 flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-1.5">
                          {lane.iconUrl ? (
                            <img
                              src={lane.iconUrl}
                              alt=""
                              className="size-3.5 shrink-0 rounded-sm object-contain"
                            />
                          ) : (
                            <Activity className="text-muted-foreground size-3 shrink-0" />
                          )}
                          <span
                            title={lane.label}
                            className="truncate text-[11px] font-medium"
                          >
                            {lane.label}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-muted-foreground font-mono text-[10px]">
                            {formatDuration(lane.totalSeconds)}
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Apontar ${lane.label}`}
                            className="h-5 gap-0.5 rounded px-1.5 text-[10px]"
                            onClick={() => handleCreateTimeEntryFromLane(lane)}
                          >
                            <Plus className="size-2.5" />
                            Apontar
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {card.totalLaneCount > MAX_LANES_PER_OBSERVER && (
                    <p className="text-muted-foreground text-[10px]">
                      +{card.totalLaneCount - MAX_LANES_PER_OBSERVER} atividades
                      em Observar
                    </p>
                  )}
                </div>
              )}

              {card.liveItems.length === 0 && card.topLanes.length === 0 && (
                <p className="text-muted-foreground text-[11px]">
                  Nenhuma atividade registrada hoje.
                </p>
              )}
            </div>
          ))}
        </div>

        {activeWorkspaceId && (
          <div className="bg-muted/20 border-t px-3 py-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-foreground h-7 w-full justify-between rounded-md px-2 text-xs"
              onClick={handleOpenMonitoring}
            >
              <span>Abrir Observar</span>
              <ArrowUpRight className="size-3.5" />
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
