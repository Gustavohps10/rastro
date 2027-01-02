import { create } from 'zustand'

export const MAX_CONCURRENT_ADDON_JOBS = 2

export type AddonJobOperation = 'install' | 'update'
export type AddonJobSource = 'manual' | 'auto'
export type AddonJobStatus = 'queued' | 'running' | 'done' | 'error'

export interface AddonJobLogEntry {
  id: string
  message: string
  type: 'info' | 'success' | 'error'
  timestamp: number
}

export interface AddonJobItem {
  id: string
  addonId: string
  addonName: string
  version: string
  logo?: string
  operation: AddonJobOperation
  source: AddonJobSource
  downloadUrl?: string
  expectedSha256?: string
  requiredApiVersion?: string
  status: AddonJobStatus
  progress: number
  logs: AddonJobLogEntry[]
  errorMessage: string | null
  createdAt: number
  finishedAt: number | null
}

export interface EnqueueAddonJobInput {
  addonId: string
  addonName: string
  version: string
  logo?: string
  operation: AddonJobOperation
  source?: AddonJobSource
  downloadUrl?: string
  expectedSha256?: string
  requiredApiVersion?: string
}

interface AddonJobsState {
  jobs: AddonJobItem[]
  enqueueJob: (input: EnqueueAddonJobInput) => AddonJobItem
  markRunning: (jobId: string, initialMessage: string) => void
  updateProgress: (jobId: string, progress: number) => void
  appendLog: (
    jobId: string,
    message: string,
    type?: 'info' | 'success' | 'error',
  ) => void
  markDone: (jobId: string, message: string) => void
  markError: (jobId: string, message: string) => void
  retryJob: (jobId: string) => void
  clearCompleted: () => void
}

function createLogEntry(
  message: string,
  type: 'info' | 'success' | 'error' = 'info',
): AddonJobLogEntry {
  return {
    id: crypto.randomUUID(),
    message,
    type,
    timestamp: Date.now(),
  }
}

export const useAddonJobsStore = create<AddonJobsState>((set, get) => ({
  jobs: [],

  enqueueJob: (input) => {
    const existingActive = get().jobs.find(
      (job) =>
        job.addonId === input.addonId &&
        (job.status === 'queued' || job.status === 'running'),
    )

    if (existingActive) {
      return existingActive
    }

    const operationLabel =
      input.operation === 'update' ? 'Atualização' : 'Instalação'

    const newJob: AddonJobItem = {
      id: crypto.randomUUID(),
      addonId: input.addonId,
      addonName: input.addonName,
      version: input.version,
      logo: input.logo,
      operation: input.operation,
      source: input.source ?? 'manual',
      downloadUrl: input.downloadUrl,
      expectedSha256: input.expectedSha256,
      requiredApiVersion: input.requiredApiVersion,
      status: 'queued',
      progress: 0,
      logs: [
        createLogEntry(
          `${operationLabel} de ${input.addonName} (v${input.version}) adicionada à fila.`,
          'info',
        ),
      ],
      errorMessage: null,
      createdAt: Date.now(),
      finishedAt: null,
    }

    set((state) => ({
      jobs: [newJob, ...state.jobs],
    }))

    return newJob
  },

  markRunning: (jobId, initialMessage) => {
    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return {
          ...job,
          status: 'running',
          progress: 0,
          errorMessage: null,
          logs: [...job.logs, createLogEntry(initialMessage, 'info')],
        }
      }),
    }))
  },

  updateProgress: (jobId, progress) => {
    const clamped = Math.max(0, Math.min(100, Math.round(progress)))

    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return { ...job, progress: clamped }
      }),
    }))
  },

  appendLog: (jobId, message, type = 'info') => {
    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return {
          ...job,
          logs: [...job.logs, createLogEntry(message, type)],
        }
      }),
    }))
  },

  markDone: (jobId, message) => {
    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return {
          ...job,
          status: 'done',
          progress: 100,
          errorMessage: null,
          finishedAt: Date.now(),
          logs: [...job.logs, createLogEntry(message, 'success')],
        }
      }),
    }))
  },

  markError: (jobId, message) => {
    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return {
          ...job,
          status: 'error',
          errorMessage: message,
          finishedAt: Date.now(),
          logs: [...job.logs, createLogEntry(message, 'error')],
        }
      }),
    }))
  },

  retryJob: (jobId) => {
    const target = get().jobs.find((job) => job.id === jobId)
    if (!target || target.status !== 'error') return

    const hasActiveForAddon = get().jobs.some(
      (job) =>
        job.addonId === target.addonId &&
        (job.status === 'queued' || job.status === 'running'),
    )

    if (hasActiveForAddon) return

    set((state) => ({
      jobs: state.jobs.map((job) => {
        if (job.id !== jobId) return job
        return {
          ...job,
          status: 'queued',
          progress: 0,
          errorMessage: null,
          finishedAt: null,
          logs: [
            ...job.logs,
            createLogEntry('Reenfileirado para nova tentativa.', 'info'),
          ],
        }
      }),
    }))
  },

  clearCompleted: () => {
    set((state) => ({
      jobs: state.jobs.filter(
        (job) => job.status === 'running' || job.status === 'queued',
      ),
    }))
  },
}))
