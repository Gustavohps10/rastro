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
  CheckCircle,
  ChevronDown,
  ChevronRight,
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
  RotateCcw,
  Search,
  Settings2,
  Star,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FaGithub } from 'react-icons/fa'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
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
import { cn } from '@/lib/utils'
import { type AddonJobItem, useAddonJobsStore } from '@/stores/addonJobsStore'

import { AddonSettingsDialog } from './addon-settings-dialog'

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

export function SafeAddonLogo({
  src,
  alt = '',
  className = 'h-full w-full object-cover',
  fallbackIconClassName = 'h-5 w-5 text-muted-foreground',
}: {
  src?: string
  alt?: string
  className?: string
  fallbackIconClassName?: string
}) {
  const [hasError, setHasError] = useState(false)

  if (!src || hasError) {
    return <PuzzleIcon className={fallbackIconClassName} />
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setHasError(true)}
    />
  )
}

function AddonPlusBadge({
  compact = false,
  testId,
}: {
  compact?: boolean
  testId?: string
}) {
  return (
    <Badge
      variant="secondary"
      data-testid={testId}
      className={cn(
        'bg-primary/15 text-primary shrink-0 rounded-full border-transparent font-semibold',
        compact ? 'gap-1 px-2 py-0 text-[10px]' : 'gap-1 px-2.5 py-0.5 text-xs',
      )}
    >
      <Crown className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      Plus
    </Badge>
  )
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

function InstalledAddonsSkeleton() {
  return (
    <div
      data-testid="addons-installed-skeleton"
      aria-busy="true"
      aria-label="Carregando addons instalados"
      className="min-h-0 flex-1 overflow-hidden p-6"
    >
      <div className="mb-6 flex items-center justify-between">
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <Skeleton className="h-5 w-20 rounded-md" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="bg-card flex gap-4 rounded-lg border p-4 shadow-xs"
          >
            <Skeleton className="size-12 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-4 w-12" />
              </div>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-3 w-full" />
              <div className="border-border/50 flex justify-end gap-2 border-t pt-2.5">
                <Skeleton className="h-7 w-24 rounded-md" />
                <Skeleton className="h-7 w-24 rounded-md" />
              </div>
            </div>
          </div>
        ))}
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

  const renderManagerSidebarItem = (
    id: SidebarSection,
    label: string,
    IconComponent: React.ComponentType<{ className?: string }>,
  ) => {
    const isSelected = activeSection === id
    return (
      <button
        type="button"
        data-testid={`addons-manager-tab-${id}`}
        onClick={() => handleSelectSection(id)}
        className={cn(
          'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors',
          isSelected
            ? 'bg-accent text-accent-foreground font-semibold shadow-xs'
            : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <IconComponent
            className={cn(
              'size-4 shrink-0',
              isSelected ? 'text-primary' : 'opacity-70',
            )}
          />
          <span className="truncate">{label}</span>
        </div>
        {id === 'installed' && isFailureServiceError && (
          <Badge
            variant="destructive"
            className="h-4 px-1.5 py-0 text-[10px] font-bold"
          >
            !
          </Badge>
        )}
        {id === 'installed' &&
          !isFailureServiceError &&
          failures.length > 0 && (
            <Badge
              variant="destructive"
              className="h-4 px-1.5 py-0 text-[10px] font-bold"
            >
              {failures.length}
            </Badge>
          )}
        {id === 'updates' && addonsWithUpdates.length > 0 && (
          <Badge
            variant="secondary"
            className="border-primary/20 bg-primary/10 text-primary h-4 px-1.5 py-0 text-[10px] font-bold"
          >
            {addonsWithUpdates.length}
          </Badge>
        )}
        {id === 'queue' && activeJobsCount > 0 && (
          <Badge
            variant="secondary"
            data-testid="addons-queue-active-badge"
            className="border-primary/20 bg-primary/10 text-primary h-4 gap-1 px-1.5 py-0 text-[10px] font-bold"
          >
            <Loader2 className="size-2.5 animate-spin" />
            {activeJobsCount}
          </Badge>
        )}
      </button>
    )
  }

  const renderInstalledView = () => {
    if (isLoadingInstalled && installedList.length === 0) {
      return <InstalledAddonsSkeleton />
    }

    const hasDiagnosticsIssues = isFailureServiceError || failures.length > 0

    if (installedList.length === 0 && !hasDiagnosticsIssues) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <PuzzleIcon className="text-muted-foreground/40 mb-3 size-12" />
          <h3 className="text-foreground text-base font-semibold">
            Nenhum addon instalado
          </h3>
          <p className="text-muted-foreground mt-1 max-w-sm text-xs">
            Você ainda não possui addons instalados. Explore nosso catálogo para
            encontrar integrações, automações e temas.
          </p>
        </div>
      )
    }

    return (
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 py-6">
        {isFailureServiceError && (
          <div
            data-testid="addons-diagnostics-service-error"
            className="border-destructive/60 bg-destructive/10 text-destructive mb-5 min-w-0 space-y-1 rounded-lg border p-3.5 text-xs"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Diagnóstico Indisponível</span>
            </div>
            <p className="text-destructive/90 text-[11px] [overflow-wrap:anywhere] break-words">
              {failureServiceErrorMessage ||
                'Falha ao consultar diagnósticos de addons no processo principal.'}
            </p>
          </div>
        )}

        {unindexedFailures.length > 0 && (
          <div className="mb-6 space-y-3">
            <h3 className="text-destructive flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span>Falhas de Carregamento ({unindexedFailures.length})</span>
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {unindexedFailures.map((failure) => {
                const isFocused = failure.addonId === focusedFailureAddonId

                return (
                  <div
                    key={failure.addonId}
                    data-testid={`addon-failure-card-${failure.addonId}`}
                    className={cn(
                      'min-w-0 space-y-2 rounded-lg border p-3.5 text-xs transition-colors',
                      isFocused
                        ? 'border-destructive bg-destructive/10 ring-destructive ring-1'
                        : 'border-destructive/40 bg-destructive/5',
                    )}
                  >
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                      <span className="text-destructive min-w-0 flex-1 truncate font-semibold">
                        {failure.addonName || failure.addonId}
                      </span>
                      <Badge
                        variant="destructive"
                        className="max-w-full shrink-0 px-1.5 py-0.5 font-mono text-[10px] [overflow-wrap:anywhere] whitespace-normal uppercase"
                      >
                        {failure.reason}
                      </Badge>
                    </div>

                    <div className="text-foreground/90 bg-background/60 border-border/40 min-w-0 rounded-md border p-2 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                      {failure.technicalMessage}
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`addon-reload-btn-${failure.addonId}`}
                        disabled={
                          isReloadingAll || reloadingAddonId === failure.addonId
                        }
                        onClick={() =>
                          handleReloadInstalledAddon(failure.addonId)
                        }
                        className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs font-medium"
                      >
                        <RefreshCw
                          className={cn(
                            'size-3.5',
                            reloadingAddonId === failure.addonId &&
                              'animate-spin',
                          )}
                        />
                        {reloadingAddonId === failure.addonId
                          ? 'Recarregando...'
                          : 'Recarregar'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {installedList.length > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {installedList.map((addon) => {
              const failure = failuresByAddonId.get(addon.id)
              const isFocused = failure && addon.id === focusedFailureAddonId

              return (
                <div
                  key={addon.id}
                  data-testid={
                    failure ? `addon-failure-card-${addon.id}` : undefined
                  }
                  className={cn(
                    'bg-card flex gap-4 rounded-lg border p-4 shadow-xs transition-colors',
                    failure && 'border-destructive/40 bg-destructive/5',
                    isFocused && 'border-destructive ring-destructive ring-1',
                  )}
                >
                  <div className="bg-muted/50 flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border p-2 shadow-2xs">
                    <SafeAddonLogo
                      src={addon.logo}
                      alt={addon.name}
                      className="size-full rounded-sm object-contain"
                      fallbackIconClassName="size-6 text-muted-foreground/60"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <h4 className="truncate text-sm font-semibold">
                          {addon.name}
                        </h4>
                        {addon.tier === 'plus' && (
                          <AddonPlusBadge
                            compact
                            testId={`addon-installed-plus-badge-${addon.id}`}
                          />
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {failure && (
                          <Badge
                            variant="destructive"
                            className="px-1.5 py-0.5 font-mono text-[10px] uppercase"
                          >
                            {failure.reason}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className="font-mono text-[10px]"
                        >
                          v{addon.version}
                        </Badge>
                      </div>
                    </div>
                    <p className="text-muted-foreground mt-0.5 text-[11px]">
                      por {addon.creator || 'Autor'}
                    </p>
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                      {addon.description}
                    </p>

                    {failure && (
                      <div className="text-foreground/90 bg-background/60 border-destructive/30 mt-2.5 min-w-0 rounded-md border p-2 font-mono text-[11px] [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                        {failure.technicalMessage}
                      </div>
                    )}

                    <div className="border-border/50 mt-3 flex items-center justify-between gap-2 border-t pt-2.5">
                      <label className="text-muted-foreground hover:text-foreground flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] whitespace-nowrap transition-colors select-none">
                        <Checkbox
                          data-testid={`addon-auto-update-switch-${addon.id}`}
                          aria-label={`Auto-atualizar ${addon.name}`}
                          className="size-3.5"
                          checked={isAutoUpdateEnabled(addon.id)}
                          onCheckedChange={(checked) =>
                            setAutoUpdateEnabled(addon.id, checked === true)
                          }
                        />
                        <span>Auto-atualizar</span>
                      </label>

                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          data-testid={
                            failure
                              ? `addon-reload-btn-${addon.id}`
                              : `addon-reload-installed-btn-${addon.id}`
                          }
                          disabled={
                            isReloadingAll || reloadingAddonId === addon.id
                          }
                          onClick={() => handleReloadInstalledAddon(addon.id)}
                          className="h-7 cursor-pointer gap-1 px-2 text-[11px] font-medium"
                        >
                          <RefreshCw
                            className={cn(
                              'size-3',
                              reloadingAddonId === addon.id && 'animate-spin',
                            )}
                          />
                          {reloadingAddonId === addon.id
                            ? 'Recarregando'
                            : 'Recarregar'}
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          data-testid={`addon-configure-btn-${addon.id}`}
                          onClick={() => {
                            setConfiguringAddon(addon)
                            setIsConfiguringOpen(true)
                          }}
                          className="h-7 cursor-pointer gap-1 px-2 text-[11px] font-medium"
                        >
                          <Settings2 className="size-3" />
                          Configurar
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isUninstalling}
                          onClick={() => handleUninstallAddon(addon.id)}
                          aria-label={`Desinstalar ${addon.name}`}
                          title="Desinstalar"
                          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive size-7 cursor-pointer p-0"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  const renderBrowseView = () => {
    if (isLoadingAvailable && availableList.length === 0) {
      return <BrowseAddonsSkeleton />
    }

    return (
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
                          <span className="bg-muted text-muted-foreground shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px]">
                            v{addon.version}
                          </span>
                          {addon.tier !== 'plus' && (
                            <span className="text-muted-foreground shrink-0 text-[9px] font-semibold uppercase">
                              Mais Recente
                            </span>
                          )}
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
                            <span>Instalado · v{installedAddon.version}</span>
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
                        <FaGithub aria-hidden="true" className="h-3.5 w-3.5" />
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
              {activeBrowseAddon.tier === 'plus' && !activeInstalledAddon && (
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
                      Este addon oficial faz parte do pacote Plus e exige uma
                      licença Rastro Plus ativa para instalar e usar.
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
                          {updatesByAddonId.has(activeBrowseAddon.id) && (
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
                              onClick={() => handleSelectSection('queue')}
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
                              onClick={() => handleSelectSection('queue')}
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
                      {activeBrowseAddon.screenshots.map((screen, idx) => (
                        <div
                          key={idx}
                          className="bg-card overflow-hidden rounded-lg border shadow-sm"
                        >
                          <img
                            src={screen.url}
                            alt={screen.caption || `Screenshot ${idx + 1}`}
                            className="h-auto max-h-64 w-full object-cover"
                          />
                          {screen.caption && (
                            <p className="bg-muted/40 text-muted-foreground border-t px-3 py-1.5 text-xs">
                              {screen.caption}
                            </p>
                          )}
                        </div>
                      ))}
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
    )
  }

  const renderUpdatesView = () => {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-8 py-6">
        {addonsWithUpdates.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
            <CheckCircle className="mb-3 h-10 w-10 text-emerald-500" />
            <p className="text-sm font-semibold">
              Todos os seus plugins estão atualizados!
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              Nenhuma nova versão encontrada para os addons instalados.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {addonsWithUpdates.map(({ installed, available }) => (
              <div
                key={installed.id}
                className="bg-card flex flex-col items-start justify-between gap-4 rounded-lg border p-4 shadow-sm md:flex-row md:items-center"
              >
                <div className="flex min-w-0 items-start gap-4">
                  <div className="bg-muted/50 flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1.5 shadow-2xs">
                    <SafeAddonLogo
                      src={available.logo || installed.logo}
                      alt={available.name}
                      className="h-full w-full object-contain"
                      fallbackIconClassName="h-6 w-6 text-muted-foreground/60"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="truncate text-sm font-semibold">
                        {available.name}
                      </h4>
                      <Badge
                        variant="secondary"
                        data-testid={`addon-update-badge-${installed.id}`}
                        className="border-primary/20 bg-primary/10 text-primary border text-[10px] font-medium"
                      >
                        Atualização
                      </Badge>
                    </div>
                    <div className="text-muted-foreground mt-1 flex items-center gap-2 text-xs">
                      <span>
                        Instalada:{' '}
                        <strong className="font-mono">
                          v{installed.version}
                        </strong>
                      </span>
                      <span>→</span>
                      <span>
                        Nova:{' '}
                        <strong className="text-foreground font-mono">
                          v{available.version}
                        </strong>
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-1 line-clamp-1 text-xs">
                      {available.description || installed.description}
                    </p>
                    {available.changelog && available.changelog.length > 0 && (
                      <div className="bg-muted/40 text-muted-foreground/90 mt-2 rounded border p-2 text-[11px]">
                        <span className="font-semibold">Novidades:</span>{' '}
                        {available.changelog[0]}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex w-full shrink-0 items-center justify-end gap-2 md:w-auto">
                  {(() => {
                    const activeJob = activeJobsByAddonId.get(installed.id)
                    const isBusy = Boolean(activeJob)

                    return (
                      <Button
                        data-testid={`addon-update-btn-${installed.id}`}
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          handleUpdateAddon(installed.id, available.downloadUrl)
                        }
                        className="cursor-pointer gap-1.5 text-xs font-semibold"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ArrowUpCircle className="h-3.5 w-3.5" />
                        )}
                        {activeJob?.status === 'queued'
                          ? 'Na fila...'
                          : activeJob?.status === 'running'
                            ? `Atualizando ${activeJob.progress}%`
                            : 'Atualizar'}
                      </Button>
                    )
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  const renderQueueView = () => {
    if (jobs.length === 0) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <Layers className="text-muted-foreground/40 mb-3 size-12" />
          <h3 className="text-foreground text-base font-semibold">
            Nenhuma operação na fila
          </h3>
          <p className="text-muted-foreground mt-1 max-w-sm text-xs">
            Instalações e atualizações manuais ou automáticas aparecerão aqui
            com progresso em tempo real sem interromper sua navegação.
          </p>
        </div>
      )
    }

    return (
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 py-6">
        <div className="space-y-3">
          {jobs.map((job) => {
            const isExpanded = Boolean(expandedJobLogIds[job.id])
            const operationLabel =
              job.operation === 'update' ? 'Atualização' : 'Instalação'

            return (
              <div
                key={job.id}
                data-testid={`addon-queue-item-${job.addonId}`}
                className={cn(
                  'bg-card rounded-lg border p-4 shadow-xs transition-colors',
                  job.status === 'error' &&
                    'border-destructive/50 bg-destructive/5',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-foreground truncate text-sm font-semibold">
                      {job.addonName}
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      v{job.version}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {operationLabel}
                    </Badge>
                    {job.source === 'auto' && (
                      <Badge
                        variant="outline"
                        className="border-primary/30 bg-primary/10 text-primary text-[10px]"
                      >
                        Automático
                      </Badge>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {job.status === 'queued' && (
                      <Badge variant="secondary" className="text-[10px]">
                        Na fila
                      </Badge>
                    )}
                    {job.status === 'running' && (
                      <Badge
                        variant="secondary"
                        className="border-primary/20 bg-primary/10 text-primary gap-1 text-[10px]"
                      >
                        <Loader2 className="size-3 animate-spin" />
                        Em andamento
                      </Badge>
                    )}
                    {job.status === 'done' && (
                      <Badge
                        variant="outline"
                        className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-500"
                      >
                        <CheckCircle className="size-3" />
                        Concluído
                      </Badge>
                    )}
                    {job.status === 'error' && (
                      <Badge
                        variant="destructive"
                        className="gap-1 text-[10px]"
                      >
                        <XCircle className="size-3" />
                        Falha
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="text-muted-foreground flex items-center justify-between font-mono text-[11px]">
                    <span>
                      {job.status === 'queued'
                        ? 'Aguardando slot disponível...'
                        : job.status === 'running'
                          ? `${operationLabel} em andamento...`
                          : job.status === 'done'
                            ? `${operationLabel} concluída`
                            : (job.errorMessage ?? 'Erro ao processar addon')}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {job.progress}%
                    </span>
                  </div>
                  <Progress value={job.progress} className="h-1.5" />
                </div>

                <div className="border-border/50 mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    data-testid={`addon-queue-logs-toggle-${job.addonId}`}
                    onClick={() => toggleJobLogs(job.id)}
                    className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1 text-xs transition-colors"
                  >
                    {isExpanded ? (
                      <ChevronDown className="size-3.5" />
                    ) : (
                      <ChevronRight className="size-3.5" />
                    )}
                    <Terminal className="size-3" />
                    <span>
                      {isExpanded
                        ? 'Ocultar logs'
                        : `Logs (${job.logs.length})`}
                    </span>
                  </button>

                  {job.status === 'error' && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid={`addon-queue-retry-btn-${job.addonId}`}
                      onClick={() => retryJob(job.id)}
                      className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs"
                    >
                      <RotateCcw className="size-3" />
                      Tentar novamente
                    </Button>
                  )}
                </div>

                {isExpanded && (
                  <div className="border-border bg-muted/30 mt-2.5 max-h-40 overflow-y-auto overscroll-contain rounded-md border p-2.5 font-mono text-[11px]">
                    <div className="space-y-1">
                      {job.logs.map((log) => (
                        <div key={log.id} className="flex gap-2">
                          <span className="text-muted-foreground/60 shrink-0">
                            [
                            {new Date(log.timestamp).toLocaleTimeString([], {
                              hour12: false,
                            })}
                            ]
                          </span>
                          <span
                            className={cn(
                              log.type === 'success' &&
                                'font-semibold text-emerald-500',
                              log.type === 'error' &&
                                'text-destructive font-semibold',
                              log.type === 'info' && 'text-foreground/80',
                            )}
                          >
                            {log.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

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
                {renderManagerSidebarItem('browse', 'Explorar', Compass)}
                {renderManagerSidebarItem(
                  'installed',
                  'Instalados',
                  PuzzleIcon,
                )}
                {renderManagerSidebarItem('updates', 'Atualizações', Download)}
                {renderManagerSidebarItem('queue', 'Fila', Layers)}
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

          {activeSection === 'installed' && renderInstalledView()}
          {activeSection === 'browse' && renderBrowseView()}
          {activeSection === 'updates' && renderUpdatesView()}
          {activeSection === 'queue' && renderQueueView()}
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
