import type { AddonManifestViewModel } from '@rastrokit/sdk'
import {
  compareSemVer,
  isApiVersionCompatible,
  isString,
  parseSemVer,
} from '@rastrokit/shared/helpers'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { useAddonAutoUpdatePreferences } from '@/hooks/use-addon-auto-update'
import { useHostBridge } from '@/hooks/use-host-bridge'
import { useLicensingState } from '@/hooks/use-licensing'
import { runAddonJob } from '@/lib/run-addon-job'
import {
  type AddonJobItem,
  MAX_CONCURRENT_ADDON_JOBS,
  useAddonJobsStore,
} from '@/stores/addonJobsStore'

const inFlightJobIds = new Set<string>()

function resolveEventMessage(data: string | undefined): string {
  if (isString(data)) return data
  return 'Processando...'
}

function getCompletionSuccessMessage(operation: 'install' | 'update'): string {
  if (operation === 'update') return 'Addon atualizado com sucesso!'
  return 'Addon instalado com sucesso!'
}

export function useAddonJobsRunner() {
  const bridge = useHostBridge()
  const queryClient = useQueryClient()

  const { data: sdkVersion } = useQuery({
    queryKey: ['sdkVersion'],
    queryFn: () => bridge.system.getSdkVersion(),
    staleTime: Infinity,
  })

  const drainQueue = useCallback(() => {
    if (!sdkVersion) return

    const currentJobs = useAddonJobsStore.getState().jobs
    const currentJobIds = new Set(currentJobs.map((job) => job.id))
    inFlightJobIds.forEach((id) => {
      if (!currentJobIds.has(id)) inFlightJobIds.delete(id)
    })

    const runningCount = Math.max(
      currentJobs.filter((job) => job.status === 'running').length,
      inFlightJobIds.size,
    )
    const availableSlots = MAX_CONCURRENT_ADDON_JOBS - runningCount

    if (availableSlots <= 0) return

    const runningAddonIds = new Set(
      currentJobs
        .filter((job) => job.status === 'running' || inFlightJobIds.has(job.id))
        .map((job) => job.addonId),
    )

    const queuedJobs = [...currentJobs]
      .reverse()
      .filter((job) => job.status === 'queued')

    const toStart: AddonJobItem[] = []

    for (const candidate of queuedJobs) {
      if (toStart.length >= availableSlots) break

      if (
        runningAddonIds.has(candidate.addonId) ||
        inFlightJobIds.has(candidate.id)
      )
        continue

      runningAddonIds.add(candidate.addonId)
      inFlightJobIds.add(candidate.id)
      toStart.push(candidate)
    }

    if (toStart.length === 0) return

    const executeJob = async (job: AddonJobItem) => {
      const store = useAddonJobsStore.getState()
      const operationLabel =
        job.operation === 'update' ? 'atualização' : 'instalação'

      store.markRunning(
        job.id,
        `Iniciando ${operationLabel} de ${job.addonName} (v${job.version})...`,
      )

      try {
        if (!job.downloadUrl) {
          const message = 'URL de download não configurada para esta versão.'
          store.markError(job.id, message)
          toast.error(`${job.addonName}: ${message}`)
          return
        }

        if (
          job.requiredApiVersion &&
          !isApiVersionCompatible(job.requiredApiVersion, sdkVersion)
        ) {
          const message = `Versão incompatível com a versão atual da API do aplicativo (${sdkVersion}).`
          store.markError(job.id, message)
          toast.error(`${job.addonName}: ${message}`)
          return
        }

        const result = await runAddonJob(
          bridge,
          job.addonId,
          job.downloadUrl,
          (event) => {
            if (event.status === 'progress') {
              useAddonJobsStore.getState().updateProgress(job.id, event.value)
              return
            }

            if (event.status === 'data')
              useAddonJobsStore
                .getState()
                .appendLog(job.id, resolveEventMessage(event.data), 'info')
          },
          job.operation,
          job.expectedSha256,
        )

        if (result.isFailure()) {
          const errorMessage = result.failure.messageKey
          useAddonJobsStore.getState().markError(job.id, errorMessage)
          toast.error(`${job.addonName}: ${errorMessage}`)
          return
        }

        const successMessage = getCompletionSuccessMessage(job.operation)
        useAddonJobsStore.getState().markDone(job.id, successMessage)

        if (job.source === 'auto') {
          toast.success(
            `${job.addonName} atualizado automaticamente para v${job.version}.`,
          )
          return
        }

        toast.success(successMessage)
      } finally {
        const latestJob = useAddonJobsStore
          .getState()
          .jobs.find((item) => item.id === job.id)

        if (latestJob?.status === 'running')
          useAddonJobsStore
            .getState()
            .markError(job.id, 'Erro inesperado ao processar addon.')

        inFlightJobIds.delete(job.id)
        await queryClient.invalidateQueries({ queryKey: ['plugins'] })
        await queryClient.invalidateQueries({ queryKey: ['addons'] })
        await queryClient.invalidateQueries({
          queryKey: ['core', 'connections'],
        })
        drainQueue()
      }
    }

    toStart.forEach((job) => {
      void executeJob(job)
    })
  }, [bridge, queryClient, sdkVersion])

  useEffect(() => {
    drainQueue()

    const unsubscribe = useAddonJobsStore.subscribe((state, previousState) => {
      if (state.jobs === previousState.jobs) return
      const hasQueued = state.jobs.some((job) => job.status === 'queued')
      if (!hasQueued) return
      drainQueue()
    })

    return unsubscribe
  }, [drainQueue])
}

export function useAddonAutoUpdater() {
  const bridge = useHostBridge()
  const { autoUpdateMap, isLoaded: isAutoUpdateLoaded } =
    useAddonAutoUpdatePreferences()
  const { data: licensingStatus } = useLicensingState()
  const enqueueJob = useAddonJobsStore((s) => s.enqueueJob)
  const attemptedVersionsRef = useRef<Set<string>>(new Set())

  const { data: sdkVersion } = useQuery({
    queryKey: ['sdkVersion'],
    queryFn: () => bridge.system.getSdkVersion(),
    staleTime: Infinity,
  })

  const { data: installedList = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      const response = await bridge.addons.listInstalled()
      if (!response.isSuccess) return []
      return response.data ?? []
    },
  })

  const { data: availableList = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'available'],
    queryFn: async () => {
      const response = await bridge.addons.listAvailable()
      if (!response.isSuccess) return []
      return response.data ?? []
    },
    staleTime: 5 * 60_000,
  })

  useEffect(() => {
    if (!sdkVersion || !isAutoUpdateLoaded) return
    if (installedList.length === 0 || availableList.length === 0) return

    const availableById = new Map<string, AddonManifestViewModel>()
    availableList.forEach((addon) => {
      availableById.set(addon.id, addon)
    })

    for (const installed of installedList) {
      if (autoUpdateMap[installed.id] === false) continue

      const available = availableById.get(installed.id)
      if (!available || !available.downloadUrl) continue

      const isPlusRequired =
        available.tier === 'plus' || installed.tier === 'plus'
      if (isPlusRequired && !licensingStatus?.isPlusActive) continue

      if (
        available.requiredApiVersion &&
        !isApiVersionCompatible(available.requiredApiVersion, sdkVersion)
      )
        continue

      const parsedRemote = parseSemVer(available.version)
      const parsedLocal = parseSemVer(installed.version)
      if (!parsedRemote || !parsedLocal) continue

      if (compareSemVer(parsedRemote, parsedLocal) <= 0) continue

      const attemptKey = `${installed.id}@${available.version}`
      if (attemptedVersionsRef.current.has(attemptKey)) continue

      const logo = available.logo ? available.logo : installed.logo
      attemptedVersionsRef.current.add(attemptKey)
      enqueueJob({
        addonId: installed.id,
        addonName: available.name,
        version: available.version,
        logo,
        operation: 'update',
        source: 'auto',
        downloadUrl: available.downloadUrl,
        expectedSha256: available.sha256,
        requiredApiVersion: available.requiredApiVersion,
      })
    }
  }, [
    autoUpdateMap,
    availableList,
    enqueueJob,
    installedList,
    isAutoUpdateLoaded,
    licensingStatus,
    sdkVersion,
  ])
}

export function AddonJobsBackgroundHost() {
  useAddonJobsRunner()
  useAddonAutoUpdater()
  return null
}
