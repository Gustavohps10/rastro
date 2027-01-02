import type {
  AddonCapability,
  AddonManifestViewModel,
  AddonPackageViewModel,
} from '@rastrokit/sdk'
import {
  compareSemVer,
  hasCapability,
  isApiVersionCompatible,
  parseSemVer,
} from '@rastrokit/shared/helpers'
import type { AddonLoadFailureViewModel } from '@rastrokit/shared/view-models'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  Compass,
  Crown,
  Download,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Lock,
  PuzzleIcon,
  RefreshCw,
  Search,
  Settings2,
  Star,
  Trash2,
} from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FaGithub } from 'react-icons/fa'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { useAddonAutoUpdatePreferences } from '@/hooks/use-addon-auto-update'
import { useAddonLoadFailures } from '@/hooks/use-addon-load-failures'
import { useHostBridge } from '@/hooks/use-host-bridge'
import { useLicensingState } from '@/hooks/use-licensing'
import { cn } from '@/lib/utils'
import { type AddonJobItem, useAddonJobsStore } from '@/stores/addonJobsStore'
import { useAddonsModalStore } from '@/stores/addonsModalStore'
import { useSettingsModalStore } from '@/stores/settingsModalStore'

import { AddonSettingsDialog } from './addon-settings-dialog'
import { AddonsInstalledView } from './addons-installed-view'
import { AddonsManagerSidebarItem } from './addons-manager-sidebar-item'
import { AddonPlusBadge, SafeAddonLogo } from './addons-manager-ui'
import { AddonsQueueView } from './addons-queue-view'
import { AddonsUpdatesView } from './addons-updates-view'

export { SafeAddonLogo }

export type SidebarSection = 'updates' | 'installed' | 'browse' | 'queue'

interface SectionMeta {
  title: string
  description: string
}

const SECTION_META: Record<SidebarSection, SectionMeta> = {
  browse: {
    title: 'Explorar Addons',
    description: 'Catálogo de extensões, integrações de terceiros e temas.',
  },
  installed: {
    title: 'Addons Instalados',
    description:
      'Gerencie suas extensões ativas, diagnósticos de carregamento e configurações.',
  },
  updates: {
    title: 'Atualizações de Addons',
    description:
      'Mantenha seus addons sincronizados com as últimas correções e novidades.',
  },
  queue: {
    title: 'Fila de Instalação',
    description:
      'Acompanhe instalações e atualizações em andamento em tempo real (até 2 em paralelo).',
  },
}

function formatStarCount(stars?: number): string {
  if (typeof stars !== 'number' || stars <= 0) return '17k'
  if (stars >= 1000000) return `${(stars / 1000000).toFixed(1)}M`
  if (stars >= 1000) return `${(stars / 1000).toFixed(1)}k`
  return String(stars)
}

function getAddonPackages(
  addon: AddonManifestViewModel,
): AddonPackageViewModel[] {
  if (addon.packages && addon.packages.length > 0) return addon.packages
  if (!addon.downloadUrl) return []

  return [
    {
      version: addon.version,
      downloadUrl: addon.downloadUrl,
      requiredApiVersion: addon.requiredApiVersion,
      releaseDate: addon.releaseDate,
      changelog: addon.changelog,
    },
  ]
}

export function addonHasCapability(
  addon: Pick<AddonManifestViewModel, 'capabilities'>,
  capabilityId: AddonCapability,
): boolean {
  return hasCapability(addon.capabilities, capabilityId)
}

function BrowseAddonsSkeleton() {
  return (
    <div
      data-testid="addons-browse-skeleton"
      aria-busy="true"
      aria-label="Carregando catálogo de addons"
      className="flex min-h-0 flex-1 overflow-hidden"
    >
      <div className="bg-muted/5 flex min-h-0 w-[320px] shrink-0 flex-col overflow-hidden border-r xl:w-[380px]">
        <div className="shrink-0 border-b p-3">
          <Skeleton className="h-8 w-full rounded-md" />
        </div>

        <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden p-2.5">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="border-border/50 flex items-start gap-3 rounded-lg border p-3"
            >
              <Skeleton className="h-10 w-10 shrink-0 rounded-md" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-10" />
                  </div>
                  <Skeleton className="h-3.5 w-10" />
                </div>
                <Skeleton className="h-3 w-20" />
                <div className="space-y-1">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-background min-h-0 min-w-0 flex-1 overflow-hidden p-6">
        <div className="max-w-xl space-y-6">
          <div className="flex items-start gap-3">
            <Skeleton className="h-14 w-14 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <Skeleton className="h-7 w-44" />
                <Skeleton className="h-5 w-14 rounded-md" />
              </div>
              <Skeleton className="h-3.5 w-48" />
              <div className="flex items-center gap-3 pt-0.5">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3.5 w-24" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-36 rounded-md" />
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>

          <Separator />

          <div className="space-y-2.5">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-3/4" />
          </div>
        </div>
      </div>
    </div>
  )
}

export interface AddonsManagerViewProps {
  activeSection?: SidebarSection
  onSectionChange?: (section: SidebarSection) => void
  focusedFailureAddonId?: string | null
}

export function AddonsManagerView({
  activeSection: controlledSection,
  onSectionChange,
  focusedFailureAddonId = null,
}: AddonsManagerViewProps) {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()
  const { isAutoUpdateEnabled, setAutoUpdateEnabled } =
    useAddonAutoUpdatePreferences()
  const { data: licensingStatus } = useLicensingState()
  const isPlusActive = Boolean(licensingStatus?.isPlusActive)
  const openSettingsModal = useSettingsModalStore((s) => s.openModal)
  const closeAddonsModal = useAddonsModalStore((s) => s.closeModal)
  const jobs = useAddonJobsStore((s) => s.jobs)
  const enqueueJob = useAddonJobsStore((s) => s.enqueueJob)
  const retryJob = useAddonJobsStore((s) => s.retryJob)
  const clearCompletedJobs = useAddonJobsStore((s) => s.clearCompleted)
  const {
    failures,
    isError: isFailureServiceError,
    errorMessage: failureServiceErrorMessage,
  } = useAddonLoadFailures()
  const [internalSection, setInternalSection] =
    useState<SidebarSection>('browse')
  const [selectedAddonId, setSelectedAddonId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [selectedVersions, setSelectedVersions] = useState<
    Record<string, string>
  >({})
  const [isUninstalling, setIsUninstalling] = useState<boolean>(false)
  const [reloadingAddonId, setReloadingAddonId] = useState<string | null>(null)
  const [isReloadingAll, setIsReloadingAll] = useState<boolean>(false)
  const [configuringAddon, setConfiguringAddon] =
    useState<AddonManifestViewModel | null>(null)
  const [isConfiguringOpen, setIsConfiguringOpen] = useState<boolean>(false)
  const [expandedJobLogIds, setExpandedJobLogIds] = useState<
    Record<string, boolean>
  >({})

  const activeSection = controlledSection ?? internalSection

  const handleSelectSection = (section: SidebarSection) => {
    if (onSectionChange) onSectionChange(section)
    if (!onSectionChange) setInternalSection(section)

    setSelectedAddonId(null)
  }

  const { data: sdkVersion = '0.5.0' } = useQuery({
    queryKey: ['sdkVersion'],
    queryFn: () => bridge.system.getSdkVersion(),
    staleTime: Infinity,
  })

  const {
    data: installedList = [],
    isLoading: isLoadingInstalled,
    refetch: refetchInstalled,
  } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      const response = await bridge.addons.listInstalled()
      if (!response.isSuccess) throw new Error(response.error)
      return response.data ?? []
    },
  })

  const {
    data: availableList = [],
    isLoading: isLoadingAvailable,
    refetch: refetchAvailable,
  } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'available'],
    queryFn: async () => {
      const response = await bridge.addons.listAvailable()
      if (!response.isSuccess) throw new Error(response.error)
      return response.data ?? []
    },
  })

  const handleUninstallAddon = async (addonId: string, version?: string) => {
    setIsUninstalling(true)
    const response = await bridge.addons.uninstall({
      body: { addonId, version },
    })
    setIsUninstalling(false)

    if (!response.isSuccess) {
      toast.error(response.error ?? 'Falha ao desinstalar addon.')
      return
    }

    toast.success('Addon desinstalado com sucesso!')
    await queryClient.invalidateQueries({ queryKey: ['plugins'] })
    await queryClient.invalidateQueries({ queryKey: ['addons'] })
    await queryClient.invalidateQueries({ queryKey: ['core', 'connections'] })
    refetchInstalled()
    refetchAvailable()
  }

  const handleReloadInstalledAddon = async (addonId: string) => {
    if (!bridge.addons?.reload) return
    setReloadingAddonId(addonId)
    try {
      const response = await bridge.addons.reload({ body: { addonId } })
      await queryClient.invalidateQueries({ queryKey: ['plugins'] })
      await queryClient.invalidateQueries({ queryKey: ['addons'] })
      await queryClient.invalidateQueries({ queryKey: ['core', 'connections'] })

      if (!response.isSuccess) {
        toast.error(response.error ?? 'Falha ao recarregar addon.')
        return
      }

      if (response.data?.reloaded) {
        toast.success('Addon recarregado com sucesso!')
        return
      }

      toast.warning('Addon apresentou falha ao recarregar.')
    } finally {
      setReloadingAddonId(null)
    }
  }

  const handleReloadAllAddons = async () => {
    if (!bridge.addons?.reloadAll) return

    setIsReloadingAll(true)
    try {
      const response = await bridge.addons.reloadAll()
      await queryClient.invalidateQueries({ queryKey: ['plugins'] })
      await queryClient.invalidateQueries({ queryKey: ['addons'] })
      await queryClient.invalidateQueries({ queryKey: ['core', 'connections'] })

      if (!response.isSuccess) {
        toast.error(response.error ?? 'Falha ao recarregar addons.')
        return
      }

      toast.success('Addons recarregados!')
    } finally {
      setIsReloadingAll(false)
    }
  }

  useEffect(() => {
    if (!bridge.events?.on) {
      return
    }

    const unsubscribeInstalled = bridge.events.on(
      'addons:installed-changed',
      () => {
        void queryClient.invalidateQueries({ queryKey: ['plugins'] })
        void queryClient.invalidateQueries({ queryKey: ['addons'] })
        void queryClient.invalidateQueries({
          queryKey: ['core', 'connections'],
        })
      },
    )

    const unsubscribeFailures = bridge.events.on(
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
  }, [bridge, queryClient])

  const installedAddonsById = useMemo(() => {
    const addonsById = new Map<string, AddonManifestViewModel>()
    installedList.forEach((addon) => {
      const previous = addonsById.get(addon.id)
      const candidateVersion = parseSemVer(addon.version)
      const previousVersion = previous && parseSemVer(previous.version)
      if (
        !previous ||
        (candidateVersion &&
          (!previousVersion ||
            compareSemVer(candidateVersion, previousVersion) > 0))
      )
        addonsById.set(addon.id, addon)
    })
    return addonsById
  }, [installedList])

  const failuresByAddonId = useMemo(() => {
    const map = new Map<string, AddonLoadFailureViewModel>()
    failures.forEach((failure) => {
      map.set(failure.addonId, failure)
    })
    return map
  }, [failures])

  const unindexedFailures = useMemo(() => {
    return failures.filter(
      (failure) => !installedAddonsById.has(failure.addonId),
    )
  }, [failures, installedAddonsById])

  const activeJobsByAddonId = useMemo(() => {
    const map = new Map<string, AddonJobItem>()
    jobs.forEach((job) => {
      if (job.status === 'running' || job.status === 'queued') {
        map.set(job.addonId, job)
      }
    })
    return map
  }, [jobs])

  const activeJobsCount = activeJobsByAddonId.size
  const completedJobsCount = useMemo(() => {
    return jobs.filter((job) => job.status === 'done' || job.status === 'error')
      .length
  }, [jobs])

  const availableAddonsById = useMemo(() => {
    const map = new Map<string, AddonManifestViewModel>()
    availableList.forEach((addon) => {
      map.set(addon.id, addon)
    })
    return map
  }, [availableList])

  const addonsWithUpdates = useMemo(() => {
    return Array.from(installedAddonsById.values())
      .map((installed) => {
        const available = availableAddonsById.get(installed.id)
        if (!available) return null
        if (!isApiVersionCompatible(available.requiredApiVersion, sdkVersion))
          return null
        const parsedRemote = parseSemVer(available.version)
        const parsedLocal = parseSemVer(installed.version)
        const hasUpdate =
          parsedRemote && parsedLocal
            ? compareSemVer(parsedRemote, parsedLocal) > 0
            : false
        return hasUpdate ? { installed, available } : null
      })
      .filter(
        (
          item,
        ): item is {
          installed: AddonManifestViewModel
          available: AddonManifestViewModel
        } => item !== null,
      )
  }, [installedAddonsById, availableAddonsById, sdkVersion])

  const updatesByAddonId = useMemo(() => {
    const map = new Map<
      string,
      {
        installed: AddonManifestViewModel
        available: AddonManifestViewModel
      }
    >()
    addonsWithUpdates.forEach((entry) => {
      map.set(entry.installed.id, entry)
    })
    return map
  }, [addonsWithUpdates])

  const hasNotifiedUpdatesRef = useRef(false)
  useEffect(() => {
    if (addonsWithUpdates.length > 0 && !hasNotifiedUpdatesRef.current) {
      hasNotifiedUpdatesRef.current = true
      const first = addonsWithUpdates[0]
      toast.info(
        `Atualização disponível para ${first.available.name} (v${first.available.version})!`,
      )
    }
  }, [addonsWithUpdates])

  const handleUpdateAddon = (addonId: string, downloadUrl?: string) => {
    if (!downloadUrl) {
      toast.error('URL de download da nova versão não encontrada.')
      return
    }

    if (activeJobsByAddonId.has(addonId)) return

    const available = availableList.find((item) => item.id === addonId)
    if (!available) return

    enqueueJob({
      addonId,
      addonName: available.name,
      version: available.version,
      logo: available.logo,
      operation: 'update',
      source: 'manual',
      downloadUrl,
      expectedSha256: available.sha256,
      requiredApiVersion: available.requiredApiVersion,
    })
  }

  const handleOpenInstall = (
    addon: AddonManifestViewModel,
    selectedPackage: AddonPackageViewModel,
  ) => {
    if (activeJobsByAddonId.has(addon.id)) return

    enqueueJob({
      addonId: addon.id,
      addonName: addon.name,
      version: selectedPackage.version,
      logo: addon.logo,
      operation: 'install',
      source: 'manual',
      downloadUrl: selectedPackage.downloadUrl,
      expectedSha256: addon.sha256,
      requiredApiVersion: selectedPackage.requiredApiVersion,
    })
  }

  const toggleJobLogs = (jobId: string) => {
    setExpandedJobLogIds((previous) => ({
      ...previous,
      [jobId]: !previous[jobId],
    }))
  }

  const filteredAvailableList = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    if (!query) return availableList

    return availableList.filter(
      (addon) =>
        addon.name.toLowerCase().includes(query) ||
        (addon.description &&
          addon.description.toLowerCase().includes(query)) ||
        (addon.tags &&
          addon.tags.some((tag) => tag.toLowerCase().includes(query))),
    )
  }, [availableList, searchQuery])

  const activeBrowseAddon = useMemo(() => {
    if (selectedAddonId) {
      const found = filteredAvailableList.find(
        (addon) => addon.id === selectedAddonId,
      )
      if (found) return found
    }
    return filteredAvailableList[0] || null
  }, [filteredAvailableList, selectedAddonId])

  const activeInstalledAddon = activeBrowseAddon
    ? installedAddonsById.get(activeBrowseAddon.id)
    : undefined

  const activeAddonPackages = useMemo(() => {
    if (!activeBrowseAddon) return []
    return getAddonPackages(activeBrowseAddon)
  }, [activeBrowseAddon])

  const selectedPackage = activeBrowseAddon
    ? (activeAddonPackages.find(
        (pkg) => pkg.version === selectedVersions[activeBrowseAddon.id],
      ) ??
      activeAddonPackages.find(
        (pkg) => pkg.version === activeBrowseAddon.version,
      ))
    : undefined

  const isSelectedPackageCompatible = selectedPackage
    ? isApiVersionCompatible(selectedPackage.requiredApiVersion, sdkVersion)
    : false

  const currentSectionMeta = SECTION_META[activeSection]

  return (
    <>
      <div className="flex h-full min-h-0 flex-1 flex-row overflow-hidden">
        {/* Sidebar esquerda — mesmo padrão visual do GlobalSettingsDialog */}
        <aside className="border-border/60 bg-muted/20 flex min-h-0 w-60 shrink-0 flex-col border-r select-none">
          <div className="border-border/40 flex h-14 shrink-0 items-center gap-2 border-b px-4">
            <PuzzleIcon className="text-primary size-4 shrink-0" />
            <h2 className="text-foreground text-sm font-semibold tracking-tight">
              Addons
            </h2>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-2">
            <div className="space-y-4">
              <div className="space-y-1">
                <h3 className="text-muted-foreground/70 px-2 py-1 text-[11px] font-bold tracking-wider uppercase">
                  Gerenciador
                </h3>
                <AddonsManagerSidebarItem
                  id="browse"
                  label="Explorar"
                  icon={Compass}
                  isSelected={activeSection === 'browse'}
                  isFailureServiceError={isFailureServiceError}
                  failuresCount={failures.length}
                  updatesCount={addonsWithUpdates.length}
                  activeJobsCount={activeJobsCount}
                  onSelect={handleSelectSection}
                />
                <AddonsManagerSidebarItem
                  id="installed"
                  label="Instalados"
                  icon={PuzzleIcon}
                  isSelected={activeSection === 'installed'}
                  isFailureServiceError={isFailureServiceError}
                  failuresCount={failures.length}
                  updatesCount={addonsWithUpdates.length}
                  activeJobsCount={activeJobsCount}
                  onSelect={handleSelectSection}
                />
                <AddonsManagerSidebarItem
                  id="updates"
                  label="Atualizações"
                  icon={Download}
                  isSelected={activeSection === 'updates'}
                  isFailureServiceError={isFailureServiceError}
                  failuresCount={failures.length}
                  updatesCount={addonsWithUpdates.length}
                  activeJobsCount={activeJobsCount}
                  onSelect={handleSelectSection}
                />
                <AddonsManagerSidebarItem
                  id="queue"
                  label="Fila"
                  icon={Layers}
                  isSelected={activeSection === 'queue'}
                  isFailureServiceError={isFailureServiceError}
                  failuresCount={failures.length}
                  updatesCount={addonsWithUpdates.length}
                  activeJobsCount={activeJobsCount}
                  onSelect={handleSelectSection}
                />
              </div>
            </div>
          </div>
        </aside>

        {/* Coluna 2: Área de Conteúdo com header unificado (pr-12 protege botão X) */}
        <main className="bg-background flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header className="border-border/40 flex shrink-0 items-center justify-between gap-4 border-b px-8 pt-5 pr-12 pb-4">
            <div className="min-w-0">
              <h2 className="text-foreground text-lg font-bold tracking-tight">
                {currentSectionMeta.title}
              </h2>
              <p className="text-muted-foreground mt-0.5 text-xs">
                {currentSectionMeta.description}
              </p>
            </div>

            {activeSection === 'installed' && (
              <div className="flex shrink-0 items-center gap-2">
                {failures.length > 0 && (
                  <Badge
                    variant="destructive"
                    className="gap-1 font-mono text-xs"
                  >
                    <AlertTriangle className="size-3" />
                    {failures.length}{' '}
                    {failures.length === 1 ? 'falha' : 'falhas'}
                  </Badge>
                )}

                {installedList.length > 0 && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {installedList.length}{' '}
                    {installedList.length === 1 ? 'instalado' : 'instalados'}
                  </Badge>
                )}

                {(installedList.length > 0 ||
                  failures.length > 0 ||
                  isFailureServiceError) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="addons-reload-all-btn"
                    disabled={isReloadingAll || reloadingAddonId !== null}
                    onClick={handleReloadAllAddons}
                    className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs font-medium"
                  >
                    <RefreshCw
                      className={cn(
                        'size-3.5',
                        isReloadingAll && 'animate-spin',
                      )}
                    />
                    {isReloadingAll ? 'Recarregando...' : 'Recarregar todos'}
                  </Button>
                )}
              </div>
            )}

            {activeSection === 'updates' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  refetchInstalled()
                  refetchAvailable()
                }}
                className="h-7 shrink-0 cursor-pointer gap-1.5 px-2.5 text-xs font-medium"
              >
                <RefreshCw className="size-3.5" />
                Verificar novamente
              </Button>
            )}

            {activeSection === 'queue' && (
              <div className="flex shrink-0 items-center gap-2">
                {activeJobsCount > 0 && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    {activeJobsCount}{' '}
                    {activeJobsCount === 1
                      ? 'operação em andamento'
                      : 'operações em andamento'}
                  </Badge>
                )}

                {completedJobsCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="addons-queue-clear-btn"
                    onClick={clearCompletedJobs}
                    className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs font-medium"
                  >
                    Limpar concluídos
                  </Button>
                )}
              </div>
            )}
          </header>

          {activeSection === 'installed' && (
            <AddonsInstalledView
              installedList={installedList}
              isLoadingInstalled={isLoadingInstalled}
              failures={failures}
              failuresByAddonId={failuresByAddonId}
              unindexedFailures={unindexedFailures}
              isFailureServiceError={isFailureServiceError}
              failureServiceErrorMessage={failureServiceErrorMessage}
              isPlusActive={isPlusActive}
              focusedFailureAddonId={focusedFailureAddonId}
              reloadingAddonId={reloadingAddonId}
              isReloadingAll={isReloadingAll}
              isUninstalling={isUninstalling}
              isAutoUpdateEnabled={isAutoUpdateEnabled}
              onToggleAutoUpdate={setAutoUpdateEnabled}
              onReload={handleReloadInstalledAddon}
              onConfigure={(addon) => {
                setConfiguringAddon(addon)
                setIsConfiguringOpen(true)
              }}
              onUninstall={handleUninstallAddon}
              onActivatePlus={() => {
                closeAddonsModal()
                openSettingsModal('license')
              }}
            />
          )}
          {activeSection === 'browse' &&
            (isLoadingAvailable && availableList.length === 0 ? (
              <BrowseAddonsSkeleton />
            ) : (
              <div className="flex min-h-0 flex-1 overflow-hidden">
                {/* Seção do Meio: Lista de cards */}
                <div className="bg-muted/5 flex min-h-0 w-[320px] shrink-0 flex-col overflow-hidden border-r xl:w-[380px]">
                  <div className="shrink-0 border-b p-3">
                    <div className="relative">
                      <Search className="text-muted-foreground absolute top-2.5 left-2.5 h-3.5 w-3.5" />
                      <Input
                        placeholder="Buscar Addons..."
                        className="h-8 pl-8 text-xs"
                        value={searchQuery}
                        onChange={(event) => setSearchQuery(event.target.value)}
                      />
                    </div>
                  </div>

                  <div
                    data-testid="addons-browse-list-scroll"
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                  >
                    <div className="space-y-1.5 p-2.5">
                      {filteredAvailableList.map((addon) => {
                        const isSelected = activeBrowseAddon?.id === addon.id
                        const installedAddon = installedAddonsById.get(addon.id)

                        return (
                          <button
                            key={addon.id}
                            data-testid={`addon-browse-card-${addon.id}`}
                            onClick={() => setSelectedAddonId(addon.id)}
                            className={cn(
                              'flex w-full cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-all',
                              isSelected
                                ? 'border-primary/40 bg-primary/10 shadow-sm'
                                : 'border-border/50 hover:border-border hover:bg-muted/40',
                            )}
                          >
                            <div className="bg-background flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1 shadow-2xs">
                              <SafeAddonLogo
                                src={addon.logo}
                                alt={addon.name}
                                className="h-full w-full rounded-sm object-contain"
                                fallbackIconClassName="h-5 w-5 text-muted-foreground/60"
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className="text-foreground truncate text-sm font-bold">
                                    {addon.name}
                                  </span>
                                  {addon.tier === 'plus' && (
                                    <AddonPlusBadge
                                      compact
                                      testId={`addon-plus-badge-${addon.id}`}
                                    />
                                  )}
                                  <span className="bg-muted text-muted-foreground shrink-0 rounded-sm px-1.5 py-0.5 font-mono text-[10px]">
                                    v{addon.version}
                                  </span>
                                </div>

                                <div className="text-muted-foreground flex shrink-0 items-center gap-1 text-[11px] font-medium opacity-80">
                                  <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                                  <span>{formatStarCount(addon.stars)}</span>
                                </div>
                              </div>

                              <p className="text-muted-foreground text-[11px]">
                                por {addon.creator || 'Autor desconhecido'}
                              </p>

                              <p className="text-muted-foreground/90 mt-1 line-clamp-2 text-xs leading-snug">
                                {addon.description}
                              </p>

                              {addon.tier === 'plus' && !installedAddon && (
                                <div
                                  data-testid={`addon-plus-hint-${addon.id}`}
                                  className="text-primary mt-2 flex items-center gap-1 text-[10px] font-medium"
                                >
                                  <Lock className="h-3 w-3 shrink-0" />
                                  <span>Requer Rastro Plus para usar</span>
                                </div>
                              )}

                              {installedAddon && (
                                <div className="mt-2 flex items-center justify-between">
                                  <div className="flex items-center gap-1 text-[10px] font-semibold text-emerald-500">
                                    <Check className="h-3 w-3" />
                                    <span>
                                      Instalado · v{installedAddon.version}
                                    </span>
                                  </div>
                                  {updatesByAddonId.has(addon.id) && (
                                    <Badge
                                      variant="secondary"
                                      data-testid={`addon-update-badge-${addon.id}`}
                                      className="border-primary/20 bg-primary/10 text-primary border px-1.5 py-0 text-[9px] font-medium"
                                    >
                                      Atualização
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </div>
                          </button>
                        )
                      })}

                      {filteredAvailableList.length === 0 && (
                        <div className="text-muted-foreground py-10 text-center text-xs">
                          Nenhum addon encontrado com este termo.
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Detalhes / Instalação */}
                <div
                  data-testid="addons-browse-details-scroll"
                  className="bg-background flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto overscroll-contain p-6"
                >
                  {activeBrowseAddon ? (
                    <div className="max-w-xl space-y-6">
                      <div className="flex items-start gap-3">
                        <div className="bg-muted/40 flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-2 shadow-sm">
                          <SafeAddonLogo
                            src={activeBrowseAddon.logo}
                            alt={activeBrowseAddon.name}
                            className="h-full w-full rounded-sm object-contain"
                            fallbackIconClassName="h-10 w-10 text-muted-foreground/60"
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-foreground truncate text-2xl font-bold">
                              {activeBrowseAddon.name}
                            </h2>
                            {activeBrowseAddon.tier === 'plus' && (
                              <AddonPlusBadge
                                testId={`addon-details-plus-badge-${activeBrowseAddon.id}`}
                              />
                            )}
                            {activeInstalledAddon && (
                              <Badge
                                variant="outline"
                                className="border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-500"
                              >
                                <Check className="mr-1 h-3 w-3" /> Instalado · v
                                {activeInstalledAddon.version}
                              </Badge>
                            )}
                            {updatesByAddonId.has(activeBrowseAddon.id) && (
                              <Badge
                                variant="secondary"
                                data-testid={`addon-update-badge-${activeBrowseAddon.id}`}
                                className="border-primary/20 bg-primary/10 text-primary border px-2 py-0.5 text-xs font-medium"
                              >
                                Atualização
                              </Badge>
                            )}
                          </div>

                          <p className="text-muted-foreground mt-0.5 text-xs">
                            por{' '}
                            <span className="text-foreground font-medium">
                              {activeBrowseAddon.creator}
                            </span>{' '}
                            •{' '}
                            <span data-testid="addon-details-version-label">
                              Mais recente: {activeBrowseAddon.version}
                            </span>
                          </p>

                          <div className="mt-2.5 flex flex-wrap items-center gap-3">
                            {activeBrowseAddon.sourceUrl && (
                              <a
                                href={activeBrowseAddon.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary hover:text-primary/80 flex items-center gap-1 text-xs transition-colors"
                              >
                                <FaGithub
                                  aria-hidden="true"
                                  className="h-3.5 w-3.5"
                                />
                                <span>GitHub</span>
                                <ExternalLink className="h-3 w-3 opacity-60" />
                              </a>
                            )}

                            {activeBrowseAddon.homepage && (
                              <a
                                href={activeBrowseAddon.homepage}
                                target="_blank"
                                rel="noreferrer"
                                className="text-primary hover:text-primary/80 flex items-center gap-1 text-xs transition-colors"
                              >
                                <Globe className="h-3.5 w-3.5" />
                                <span>Documentação</span>
                                <ExternalLink className="h-3 w-3 opacity-60" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Aviso de requisito Plus */}
                      {activeBrowseAddon.tier === 'plus' &&
                        !activeInstalledAddon && (
                          <div
                            data-testid={`addon-plus-required-notice-${activeBrowseAddon.id}`}
                            className="border-primary/25 bg-primary/10 text-foreground flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs"
                          >
                            <Crown className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                            <div className="space-y-0.5">
                              <p className="text-primary font-semibold">
                                Requer assinatura Rastro Plus
                              </p>
                              <p className="text-muted-foreground">
                                Este addon oficial faz parte do pacote Plus e
                                exige uma licença Rastro Plus ativa para
                                instalar e usar.
                              </p>
                            </div>
                          </div>
                        )}

                      {/* Botões de Ação */}
                      <div
                        data-testid="addon-details-actions"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        {activeInstalledAddon ? (
                          <>
                            {(() => {
                              const activeJob = activeJobsByAddonId.get(
                                activeBrowseAddon.id,
                              )
                              const isBusy = Boolean(activeJob)

                              return (
                                <>
                                  {updatesByAddonId.has(
                                    activeBrowseAddon.id,
                                  ) && (
                                    <Button
                                      data-testid={`addon-update-btn-${activeBrowseAddon.id}`}
                                      size="sm"
                                      disabled={isBusy}
                                      onClick={() => {
                                        const updateInfo = updatesByAddonId.get(
                                          activeBrowseAddon.id,
                                        )
                                        handleUpdateAddon(
                                          activeBrowseAddon.id,
                                          updateInfo?.available.downloadUrl ||
                                            activeBrowseAddon.downloadUrl,
                                        )
                                      }}
                                      className="h-8 cursor-pointer gap-1 px-2.5 text-xs font-semibold"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="size-3.5 animate-spin" />
                                      ) : (
                                        <ArrowUpCircle className="size-3.5" />
                                      )}
                                      {activeJob?.status === 'queued'
                                        ? 'Na fila...'
                                        : activeJob?.status === 'running'
                                          ? `Atualizando ${activeJob.progress}%`
                                          : 'Atualizar'}
                                    </Button>
                                  )}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    data-testid={`addon-details-configure-btn-${activeBrowseAddon.id}`}
                                    disabled={isBusy}
                                    onClick={() => {
                                      const full =
                                        installedList.find(
                                          (a) => a.id === activeBrowseAddon.id,
                                        ) || activeBrowseAddon
                                      setConfiguringAddon(full)
                                      setIsConfiguringOpen(true)
                                    }}
                                    className="h-8 cursor-pointer gap-1 px-2.5 text-xs"
                                  >
                                    <Settings2 className="size-3.5" />
                                    Configurar
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={isUninstalling || isBusy}
                                    onClick={() =>
                                      handleUninstallAddon(activeBrowseAddon.id)
                                    }
                                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive h-8 cursor-pointer gap-1 px-2 text-xs"
                                  >
                                    <Trash2 className="size-3.5" />
                                    {isUninstalling
                                      ? 'Desinstalando...'
                                      : 'Desinstalar'}
                                  </Button>
                                  <label className="text-muted-foreground hover:text-foreground ml-1 inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 text-xs whitespace-nowrap transition-colors select-none">
                                    <Checkbox
                                      data-testid={`addon-details-auto-update-switch-${activeBrowseAddon.id}`}
                                      aria-label={`Auto-atualizar ${activeBrowseAddon.name}`}
                                      className="size-3.5"
                                      checked={isAutoUpdateEnabled(
                                        activeBrowseAddon.id,
                                      )}
                                      onCheckedChange={(checked) =>
                                        setAutoUpdateEnabled(
                                          activeBrowseAddon.id,
                                          checked === true,
                                        )
                                      }
                                    />
                                    <span>Auto-atualizar</span>
                                  </label>
                                  {isBusy && (
                                    <Button
                                      type="button"
                                      variant="link"
                                      size="sm"
                                      onClick={() =>
                                        handleSelectSection('queue')
                                      }
                                      className="h-8 cursor-pointer px-1.5 text-xs"
                                    >
                                      Ver fila
                                    </Button>
                                  )}
                                </>
                              )
                            })()}
                          </>
                        ) : (
                          <div className="flex flex-col items-start gap-1.5">
                            {(() => {
                              const activeJob = activeJobsByAddonId.get(
                                activeBrowseAddon.id,
                              )
                              const isBusy = Boolean(activeJob)

                              return (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Select
                                    value={selectedPackage?.version ?? ''}
                                    onValueChange={(version) =>
                                      setSelectedVersions((versions) => ({
                                        ...versions,
                                        [activeBrowseAddon.id]: version,
                                      }))
                                    }
                                  >
                                    <SelectTrigger
                                      data-testid="addon-details-version-select"
                                      aria-label={`Versão do addon ${activeBrowseAddon.name}`}
                                      className="h-8 w-36 text-xs"
                                    >
                                      <SelectValue placeholder="Selecionar versão" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {activeAddonPackages.map((pkg) => (
                                        <SelectItem
                                          key={pkg.version}
                                          data-testid={`addon-version-option-${pkg.version}`}
                                          value={pkg.version}
                                          disabled={
                                            !isApiVersionCompatible(
                                              pkg.requiredApiVersion,
                                              sdkVersion,
                                            )
                                          }
                                        >
                                          v{pkg.version}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <Button
                                    data-testid="addon-details-install-btn"
                                    size="sm"
                                    disabled={
                                      isBusy ||
                                      !selectedPackage?.downloadUrl ||
                                      !isSelectedPackageCompatible
                                    }
                                    onClick={() => {
                                      if (!selectedPackage) return
                                      handleOpenInstall(
                                        activeBrowseAddon,
                                        selectedPackage,
                                      )
                                    }}
                                    className="h-8 cursor-pointer gap-1.5 px-4 text-xs font-semibold"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="size-3.5 animate-spin" />
                                    ) : (
                                      <Download className="size-3.5" />
                                    )}
                                    {activeJob?.status === 'queued'
                                      ? 'Na fila...'
                                      : activeJob?.status === 'running'
                                        ? `Instalando ${activeJob.progress}%`
                                        : 'Instalar'}
                                  </Button>
                                  {isBusy && (
                                    <Button
                                      type="button"
                                      variant="link"
                                      size="sm"
                                      onClick={() =>
                                        handleSelectSection('queue')
                                      }
                                      className="h-8 cursor-pointer px-1.5 text-xs"
                                    >
                                      Ver fila
                                    </Button>
                                  )}
                                </div>
                              )
                            })()}
                            {selectedPackage?.requiredApiVersion && (
                              <span className="text-muted-foreground font-mono text-[11px]">
                                Requer SDK: {selectedPackage.requiredApiVersion}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <Separator />

                      {activeBrowseAddon.screenshots &&
                        activeBrowseAddon.screenshots.length > 0 && (
                          <div className="space-y-3">
                            <h3 className="text-foreground text-sm font-bold tracking-wide uppercase">
                              Capturas de Tela
                            </h3>
                            <div className="space-y-4">
                              {activeBrowseAddon.screenshots.map(
                                (screen, idx) => (
                                  <div
                                    key={idx}
                                    className="bg-card overflow-hidden rounded-lg border shadow-sm"
                                  >
                                    <img
                                      src={screen.url}
                                      alt={
                                        screen.caption ||
                                        `Screenshot ${idx + 1}`
                                      }
                                      className="h-auto max-h-64 w-full object-cover"
                                    />
                                    {screen.caption && (
                                      <p className="bg-muted/40 text-muted-foreground border-t px-3 py-1.5 text-xs">
                                        {screen.caption}
                                      </p>
                                    )}
                                  </div>
                                ),
                              )}
                            </div>
                            <Separator />
                          </div>
                        )}

                      <div className="space-y-2">
                        <h3 className="text-foreground text-sm font-bold tracking-wide uppercase">
                          Descrição
                        </h3>
                        <p className="text-muted-foreground text-sm leading-relaxed whitespace-pre-wrap">
                          {activeBrowseAddon.description}
                        </p>
                      </div>

                      {activeBrowseAddon.changelog &&
                        activeBrowseAddon.changelog.length > 0 && (
                          <div className="space-y-2">
                            <Separator />
                            <h3 className="text-foreground text-sm font-bold tracking-wide uppercase">
                              Notas da Versão
                            </h3>
                            <ul className="text-muted-foreground list-disc space-y-1 pl-4 text-xs">
                              {activeBrowseAddon.changelog.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                    </div>
                  ) : (
                    <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
                      Selecione um Addon para ver detalhes
                    </div>
                  )}
                </div>
              </div>
            ))}
          {activeSection === 'updates' && (
            <AddonsUpdatesView
              addonsWithUpdates={addonsWithUpdates}
              isPlusActive={isPlusActive}
              activeJobsByAddonId={activeJobsByAddonId}
              onUpdate={handleUpdateAddon}
              onActivatePlus={() => {
                closeAddonsModal()
                openSettingsModal('license')
              }}
            />
          )}
          {activeSection === 'queue' && (
            <AddonsQueueView
              jobs={jobs}
              expandedJobLogIds={expandedJobLogIds}
              onToggleJobLogs={toggleJobLogs}
              onRetryJob={retryJob}
            />
          )}
        </main>
      </div>

      <AddonSettingsDialog
        addon={configuringAddon}
        open={isConfiguringOpen}
        onOpenChange={setIsConfiguringOpen}
      />
    </>
  )
}
