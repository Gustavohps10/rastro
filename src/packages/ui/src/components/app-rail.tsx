'use client'

import type { AddonManifestViewModel } from '@rastrokit/shared/view-models'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Compass,
  Database,
  HomeIcon,
  PuzzleIcon,
  Search,
  Settings,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { toast } from 'sonner'

import { SafeAddonLogo } from '@/components/addons-manager/addons-manager-view'
import { AddonsDiagnosticsDrawer } from '@/components/addons-trail-dock/AddonsDiagnosticsDrawer'
import {
  resolveTrailStatus,
  TrailStatus,
} from '@/components/addons-trail-dock/resolve-trail-status'
import { LottieJumpArrow } from '@/components/lottie-jump-arrow'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useAddonLoadFailures } from '@/hooks/use-addon-load-failures'
import { useGlobalSyncState } from '@/hooks/use-global-sync-state'
import { useHostBridge } from '@/hooks/use-host-bridge'
import { cn } from '@/lib/utils'
import { useAddonJobsStore } from '@/stores/addonJobsStore'
import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import { useAddonsModalStore } from '@/stores/addonsModalStore'
import { useConnectionsWithSync } from '@/stores/syncStore'

const railIconButtonClass =
  'group border-border/50 bg-card/60 text-muted-foreground hover:border-border/90 hover:bg-accent/80 hover:text-foreground focus-visible:ring-ring/60 relative flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border shadow-2xs backdrop-blur-xs transition-all duration-150 focus-visible:ring-2 focus-visible:outline-none hover:scale-[1.04] active:scale-[0.98] [-webkit-tap-highlight-color:transparent]'

const railIconButtonActiveClass =
  'border-border/80 bg-accent/70 text-foreground hover:border-border hover:bg-accent hover:text-foreground'

const TRAIL_STATUS_LABELS: Record<TrailStatus, string> = {
  load_failure: 'Falha ao carregar',
  auth_error: 'Erro de autenticação',
  sync_error: 'Erro de sincronização',
  disabled: 'Desativado',
  syncing: 'Sincronizando',
  connected: 'Conectado',
  no_connection: 'Sem conexão',
}

interface AppRailStatusDotProps {
  status: TrailStatus
}

function AppRailStatusDot({ status }: AppRailStatusDotProps) {
  if (status === 'load_failure') {
    return (
      <span
        data-testid="status-dot"
        className="bg-destructive text-destructive-foreground ring-background absolute -top-1 -right-1 z-10 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8.5px] font-bold shadow-xs ring-2"
      >
        !
      </span>
    )
  }

  if (status === 'auth_error' || status === 'sync_error') {
    return (
      <span
        data-testid="status-dot"
        className="bg-destructive ring-background absolute -top-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full shadow-xs ring-2"
      />
    )
  }

  if (status === 'disabled') {
    return (
      <span
        data-testid="status-dot"
        className="bg-muted-foreground ring-background absolute -top-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full shadow-xs ring-2"
      />
    )
  }

  if (status === 'syncing') {
    return (
      <span
        data-testid="status-dot"
        className="ring-background absolute -top-0.5 -right-0.5 z-10 h-2.5 w-2.5 animate-pulse rounded-full bg-amber-500 shadow-xs ring-2"
      />
    )
  }

  if (status === 'connected') {
    return (
      <span
        data-testid="status-dot"
        className="ring-background absolute -top-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full bg-emerald-500 shadow-xs ring-2"
      />
    )
  }

  return null
}

export interface AppRailProps {
  onSettingsClick: () => void
  onSearchClick?: () => void
}

export function AppRail({ onSettingsClick, onSearchClick }: AppRailProps) {
  const hostBridge = useHostBridge()
  const queryClient = useQueryClient()
  const isHomeActive = Boolean(useMatch({ path: '/workspaces', end: true }))
  const connectionsWithSync = useConnectionsWithSync()
  const globalSync = useGlobalSyncState()
  const openSettingsDialog = useAddonSettingsDialogStore((s) => s.open)
  const openAddonsModal = useAddonsModalStore((s) => s.openModal)
  const activeJobsCount = useAddonJobsStore((s) => {
    let count = 0
    for (const job of s.jobs) {
      if (job.status === 'running' || job.status === 'queued') count += 1
    }
    return count
  })
  const {
    failures,
    isError: isFailureServiceError,
    errorMessage: failureServiceErrorMessage,
  } = useAddonLoadFailures()

  const [dbDrawerOpen, setDbDrawerOpen] = useState(false)

  const { data: installedAddons = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      if (!hostBridge.addons?.listInstalled) {
        return []
      }

      const response = await hostBridge.addons.listInstalled()
      if (!response || !response.isSuccess) {
        return []
      }

      return response.data ?? []
    },
  })

  useEffect(() => {
    if (!hostBridge.events?.on) {
      return
    }

    const unsubscribeInstalled = hostBridge.events.on(
      'addons:installed-changed',
      () => {
        void queryClient.invalidateQueries({ queryKey: ['plugins'] })
      },
    )

    const unsubscribeFailures = hostBridge.events.on(
      'addons:load-failures-changed',
      () => {
        void queryClient.invalidateQueries({ queryKey: ['plugins'] })
      },
    )

    return () => {
      if (unsubscribeInstalled) {
        unsubscribeInstalled()
      }

      if (unsubscribeFailures) {
        unsubscribeFailures()
      }
    }
  }, [hostBridge, queryClient])

  const failedAddonIds = useMemo(() => {
    return new Set(failures.map((failure) => failure.addonId))
  }, [failures])

  const installedAddonIds = useMemo(() => {
    return new Set(installedAddons.map((addon) => addon.id))
  }, [installedAddons])

  const unindexedFailures = useMemo(() => {
    return failures.filter((failure) => !installedAddonIds.has(failure.addonId))
  }, [failures, installedAddonIds])

  const connectionsByAddonId = useMemo(() => {
    const grouped = new Map<string, typeof connectionsWithSync>()

    connectionsWithSync.forEach((connection) => {
      const keys = new Set<string>()
      if (connection.addon?.id) keys.add(connection.addon.id)
      if (connection.dataSourceId) keys.add(connection.dataSourceId)

      keys.forEach((key) => {
        const list = grouped.get(key)
        if (list) {
          list.push(connection)
          return
        }

        grouped.set(key, [connection])
      })
    })

    return grouped
  }, [connectionsWithSync])

  const handleSearchClick = () => {
    if (onSearchClick) {
      onSearchClick()
      return
    }

    toast.info('Pesquisa rápida disponível em breve.')
  }

  const openInstalledAddons = (addonId?: string) => {
    openAddonsModal('installed', addonId ?? null)
  }

  const handleAddonClick = (addon: AddonManifestViewModel) => {
    if (failedAddonIds.has(addon.id)) {
      openInstalledAddons(addon.id)
      return
    }

    openSettingsDialog(addon)
  }

  const hasDiagnosticsAlert = isFailureServiceError || failures.length > 0

  return (
    <TooltipProvider delayDuration={200}>
      <nav
        data-testid="app-rail"
        aria-label="Navegação principal"
        className="bg-background/95 z-30 flex h-full w-16 shrink-0 flex-col items-center py-3 backdrop-blur-sm select-none"
      >
        {/* Grupo 1 — Navegação e Sistema: Casa, Pesquisa, Banco */}
        <div className="flex w-full shrink-0 flex-col items-center gap-2">
          {/* 1. Casa (Início) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                to="/workspaces"
                aria-label="Início"
                aria-current={isHomeActive ? 'page' : undefined}
                data-testid="app-rail-home-btn"
                className={cn(
                  railIconButtonClass,
                  isHomeActive && railIconButtonActiveClass,
                )}
              >
                <HomeIcon
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Início
            </TooltipContent>
          </Tooltip>

          {/* 2. Pesquisa */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Pesquisa rápida"
                data-testid="app-rail-search-btn"
                onClick={handleSearchClick}
                className={railIconButtonClass}
              >
                <Search
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              {onSearchClick ? 'Pesquisa rápida' : 'Pesquisa rápida (em breve)'}
            </TooltipContent>
          </Tooltip>

          {/* 3. Banco de Dados Local & Sync */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="sync-status-indicator"
                data-status={globalSync.status}
                aria-label={`Local Database: ${globalSync.label}`}
                onClick={() => setDbDrawerOpen(true)}
                className={cn(
                  railIconButtonClass,
                  dbDrawerOpen && railIconButtonActiveClass,
                )}
              >
                <Database
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />

                {(globalSync.isAnyPulling || globalSync.isAnyPushing) && (
                  <div className="bg-background/95 border-border/40 absolute -right-1 -bottom-1 flex items-center rounded-xs border px-0.5 shadow-2xs">
                    <LottieJumpArrow
                      direction="down"
                      animating={globalSync.isAnyPulling}
                      style={{ width: 6, height: 9 }}
                      className={cn(
                        globalSync.isAnyPulling
                          ? 'text-blue-500'
                          : 'text-muted-foreground/30',
                      )}
                    />
                    <LottieJumpArrow
                      direction="up"
                      animating={globalSync.isAnyPushing}
                      style={{ width: 6, height: 9 }}
                      className={cn(
                        globalSync.isAnyPushing
                          ? 'text-amber-500'
                          : 'text-muted-foreground/30',
                      )}
                    />
                  </div>
                )}

                <span
                  data-testid="database-status-dot"
                  className={cn(
                    'ring-background absolute -top-0.5 -right-0.5 z-10 h-2.5 w-2.5 rounded-full shadow-xs ring-2',
                    globalSync.color,
                  )}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Local Database ({globalSync.label})
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Grupo 2 — Central de Addons: Discover e Puzzle (separado por respiro espacial 2x: 16px vs 8px) */}
        <div className="mt-4 flex w-full shrink-0 flex-col items-center gap-2">
          {/* 4. Discover (Explorar Addons) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="Explorar Addons"
                data-testid="trail-explore-addons-btn"
                onClick={() => openAddonsModal('browse')}
                className={railIconButtonClass}
              >
                <Compass
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Explorar Addons
            </TooltipContent>
          </Tooltip>

          {/* 5. Puzzle (Addons Instalados e Diagnóstico) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid="addons-diagnostics-trigger"
                aria-label="Addons Instalados"
                onClick={() => {
                  if (!hasDiagnosticsAlert && activeJobsCount > 0) {
                    openAddonsModal('queue')
                    return
                  }

                  openInstalledAddons()
                }}
                className={cn(
                  railIconButtonClass,
                  hasDiagnosticsAlert &&
                    'border-destructive/50 bg-destructive/10 text-destructive hover:border-destructive/70 hover:bg-destructive/20 hover:text-destructive',
                )}
              >
                <PuzzleIcon
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />

                {isFailureServiceError && (
                  <span
                    data-testid="service-error-dot"
                    className="bg-destructive text-destructive-foreground ring-background absolute -top-1 -right-1 z-10 flex h-3.5 w-3.5 items-center justify-center rounded-full text-[8.5px] font-bold shadow-xs ring-2"
                  >
                    !
                  </span>
                )}

                {!isFailureServiceError && failures.length > 0 && (
                  <span className="bg-destructive text-destructive-foreground ring-background absolute -top-1 -right-1 z-10 flex h-3.5 min-w-3.5 items-center justify-center rounded-full px-1 text-[8.5px] font-bold shadow-xs ring-2">
                    {failures.length}
                  </span>
                )}

                {!hasDiagnosticsAlert && activeJobsCount > 0 && (
                  <span
                    data-testid="addons-active-jobs-badge"
                    className="bg-primary text-primary-foreground ring-background absolute -top-1 -right-1 z-10 flex h-3.5 min-w-3.5 animate-pulse items-center justify-center rounded-full px-1 text-[8.5px] font-bold shadow-xs ring-2"
                  >
                    {activeJobsCount}
                  </span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              {isFailureServiceError
                ? `Addons Instalados — diagnóstico indisponível: ${failureServiceErrorMessage || 'Falha na consulta'}`
                : failures.length > 0
                  ? `Addons Instalados (${failures.length} falha${failures.length > 1 ? 's' : ''})`
                  : activeJobsCount > 0
                    ? `Addons (${activeJobsCount} em andamento na fila)`
                    : 'Addons Instalados'}
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="bg-border/50 my-3 h-px w-6 shrink-0" />

        {/* Grupo 3 — Lista rolável de Addons instalados e falhas com ScrollArea shadcn */}
        <ScrollArea className="min-h-0 w-full flex-1 [&_[data-slot=scroll-area-scrollbar]]:w-1.5 [&_[data-slot=scroll-area-viewport]]:overscroll-contain [&_[data-slot=scroll-area-viewport]]:[mask-image:linear-gradient(to_bottom,transparent_0,black_8px,black_calc(100%-8px),transparent_100%)]">
          <div className="flex w-full flex-col items-center gap-2 pt-2 pb-2.5">
            {unindexedFailures.map((failure) => (
              <Tooltip key={failure.addonId}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label={failure.addonName || failure.addonId}
                    data-addon-id={failure.addonId}
                    onClick={() => openInstalledAddons(failure.addonId)}
                    className={cn(
                      railIconButtonClass,
                      'border-destructive/50 bg-destructive/10 text-destructive hover:border-destructive/70 hover:bg-destructive/20 hover:text-destructive',
                    )}
                  >
                    <AlertTriangle
                      className="size-4 transition-transform duration-150 group-hover:scale-105"
                      strokeWidth={1.75}
                    />
                    <span className="sr-only">
                      {failure.addonName || failure.addonId}
                    </span>
                    <AppRailStatusDot status="load_failure" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right" className="max-w-[200px] text-xs">
                  <p className="text-destructive font-semibold">
                    {failure.addonName || failure.addonId}
                  </p>
                  <p className="text-muted-foreground text-[11px]">
                    {failure.reason}
                  </p>
                </TooltipContent>
              </Tooltip>
            ))}

            {installedAddons.map((addon) => {
              const hasFailure = failedAddonIds.has(addon.id)
              const addonConnections = connectionsByAddonId.get(addon.id) ?? []
              const hasActive = addonConnections.length > 0

              const hasAuthErr = addonConnections.some(
                (c) => c.status === 'disconnected',
              )
              const isDisabled =
                addonConnections.length > 0 &&
                addonConnections.some(
                  (c) => c.status === 'disabled' || c.status === 'archived',
                )

              const hasSyncErr = addonConnections.some((c) => {
                const metaErr = Boolean(
                  c.sync.metadata?.error ||
                  c.sync.metadata?.lastPullResult === 'error',
                )
                const tasksErr = Boolean(
                  c.sync.tasks?.error ||
                  c.sync.tasks?.lastPullResult === 'error' ||
                  c.sync.tasks?.lastPushResult === 'error',
                )
                const timeErr = Boolean(
                  c.sync.timeEntries?.error ||
                  c.sync.timeEntries?.lastPullResult === 'error' ||
                  c.sync.timeEntries?.lastPushResult === 'error',
                )
                return metaErr || tasksErr || timeErr
              })

              const isSyncing = addonConnections.some((c) => {
                const metaSync = Boolean(
                  c.sync.metadata?.isPulling ||
                  c.sync.metadata?.isPushing ||
                  c.sync.metadata?.isReconciling,
                )
                const tasksSync = Boolean(
                  c.sync.tasks?.isPulling ||
                  c.sync.tasks?.isPushing ||
                  c.sync.tasks?.isReconciling,
                )
                const timeSync = Boolean(
                  c.sync.timeEntries?.isPulling ||
                  c.sync.timeEntries?.isPushing ||
                  c.sync.timeEntries?.isReconciling,
                )
                return metaSync || tasksSync || timeSync
              })

              const status = resolveTrailStatus({
                hasLoadFailure: hasFailure,
                hasAuthError: hasAuthErr,
                isDisabled,
                hasSyncError: hasSyncErr,
                isSyncing,
                hasActiveConnections: hasActive,
              })

              return (
                <Tooltip key={addon.id}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={addon.name}
                      data-addon-id={addon.id}
                      onClick={() => handleAddonClick(addon)}
                      className={cn(
                        railIconButtonClass,
                        'p-1.5',
                        hasActive && 'border-border/70 shadow-xs',
                        hasFailure &&
                          'border-destructive/50 bg-destructive/10 text-destructive hover:border-destructive/70 hover:bg-destructive/20 hover:text-destructive',
                      )}
                    >
                      <SafeAddonLogo
                        src={addon.logo}
                        alt={addon.name}
                        className="size-4 rounded-xs object-contain transition-transform duration-150 group-hover:scale-105"
                        fallbackIconClassName="size-4 text-muted-foreground"
                      />
                      <span className="sr-only">{addon.name}</span>
                      <AppRailStatusDot status={status} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right" className="text-xs">
                    <p className="font-semibold">{addon.name}</p>
                    <p className="text-muted-foreground text-[11px]">
                      Status: {TRAIL_STATUS_LABELS[status]}
                    </p>
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        </ScrollArea>

        {/* Rodapé fixo: Configurações */}
        <div className="flex w-full shrink-0 flex-col items-center gap-2 pt-1">
          <div className="bg-border/50 mb-1 h-px w-6 shrink-0" />

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onSettingsClick}
                aria-label="Configurações"
                data-testid="app-rail-settings-btn"
                className={railIconButtonClass}
              >
                <Settings
                  className="size-4 transition-transform duration-150 group-hover:scale-105"
                  strokeWidth={1.75}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right" className="text-xs">
              Configurações
            </TooltipContent>
          </Tooltip>
        </div>

        {dbDrawerOpen && (
          <AddonsDiagnosticsDrawer
            open={dbDrawerOpen}
            onOpenChange={setDbDrawerOpen}
          />
        )}
      </nav>
    </TooltipProvider>
  )
}
