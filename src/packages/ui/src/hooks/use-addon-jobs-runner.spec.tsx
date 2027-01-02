import type { AddonManifestViewModel } from '@rastrokit/sdk'
import type { IJobEvent } from '@rastrokit/shared/transport'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, waitFor } from '@testing-library/react'
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const hostBridgeMocks = vi.hoisted(() => ({
  getSdkVersion: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getLicensingStatus: vi.fn(),
  listAvailable: vi.fn(),
  listInstalled: vi.fn(),
  install: vi.fn(),
  update: vi.fn(),
  on: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: {
    success: hostBridgeMocks.toastSuccess,
    error: hostBridgeMocks.toastError,
    info: vi.fn(),
    warning: vi.fn(),
  },
}))

vi.mock('@/hooks/use-host-bridge', () => ({
  useHostBridge: () => ({
    system: {
      getSdkVersion: hostBridgeMocks.getSdkVersion,
      getSettings: hostBridgeMocks.getSettings,
      saveSettings: hostBridgeMocks.saveSettings,
    },
    addons: {
      listAvailable: hostBridgeMocks.listAvailable,
      listInstalled: hostBridgeMocks.listInstalled,
      install: hostBridgeMocks.install,
      update: hostBridgeMocks.update,
    },
    licensing: {
      getStatus: hostBridgeMocks.getLicensingStatus,
    },
    events: { on: hostBridgeMocks.on },
  }),
}))

import { AddonJobsBackgroundHost } from '@/hooks/use-addon-jobs-runner'
import { useAddonJobsStore } from '@/stores/addonJobsStore'

function renderHost() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AddonJobsBackgroundHost />
    </QueryClientProvider>,
  )
}

describe('AddonJobsBackgroundHost', () => {
  const jobHandlers = new Map<string, (event: IJobEvent<string>) => void>()

  beforeEach(() => {
    vi.clearAllMocks()
    jobHandlers.clear()
    useAddonJobsStore.setState({ jobs: [] })

    hostBridgeMocks.getSdkVersion.mockResolvedValue('0.6.0')
    hostBridgeMocks.getSettings.mockResolvedValue({ addonAutoUpdate: {} })
    hostBridgeMocks.getLicensingStatus.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      },
    })
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [],
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [],
    })
    hostBridgeMocks.on.mockImplementation(
      (channel: string, handler: (event: IJobEvent<string>) => void) => {
        jobHandlers.set(channel, handler)
        return () => {
          jobHandlers.delete(channel)
        }
      },
    )
    hostBridgeMocks.install.mockImplementation(
      async (req: { body: { jobId: string } }) => ({
        isSuccess: true,
        statusCode: 200,
        data: { jobId: req.body.jobId },
      }),
    )
    hostBridgeMocks.update.mockImplementation(
      async (req: { body: { jobId: string } }) => ({
        isSuccess: true,
        statusCode: 200,
        data: { jobId: req.body.jobId },
      }),
    )
  })

  it('caps parallel execution to MAX_CONCURRENT_ADDON_JOBS = 2 and drains queued jobs as slots free up', async () => {
    renderHost()

    await act(async () => {
      useAddonJobsStore.getState().enqueueJob({
        addonId: 'addon-a',
        addonName: 'Addon A',
        version: '1.0.0',
        operation: 'install',
        downloadUrl: 'https://example.com/a.zip',
      })
      useAddonJobsStore.getState().enqueueJob({
        addonId: 'addon-b',
        addonName: 'Addon B',
        version: '1.0.0',
        operation: 'install',
        downloadUrl: 'https://example.com/b.zip',
      })
      useAddonJobsStore.getState().enqueueJob({
        addonId: 'addon-c',
        addonName: 'Addon C',
        version: '1.0.0',
        operation: 'install',
        downloadUrl: 'https://example.com/c.zip',
      })
    })

    await waitFor(() => {
      expect(hostBridgeMocks.install).toHaveBeenCalledTimes(2)
    })

    const runningAfterFirstBatch = useAddonJobsStore
      .getState()
      .jobs.filter((j) => j.status === 'running')
    const queuedAfterFirstBatch = useAddonJobsStore
      .getState()
      .jobs.filter((j) => j.status === 'queued')

    expect(runningAfterFirstBatch).toHaveLength(2)
    expect(queuedAfterFirstBatch).toHaveLength(1)
    expect(queuedAfterFirstBatch[0].addonId).toBe('addon-c')

    const firstIpcJobId = hostBridgeMocks.install.mock.calls[0][0].body.jobId
    await act(async () => {
      jobHandlers.get(firstIpcJobId)?.({ status: 'done' })
    })

    await waitFor(() => {
      expect(hostBridgeMocks.install).toHaveBeenCalledTimes(3)
    })

    const thirdJob = useAddonJobsStore
      .getState()
      .jobs.find((j) => j.addonId === 'addon-c')
    expect(thirdJob?.status).toBe('running')
  })

  it('auto-updates installed addons by default unless explicitly disabled by user', async () => {
    const redmineInstalled: AddonManifestViewModel = {
      id: 'redmine',
      name: 'Redmine',
      version: '0.5.0',
      creator: 'Rastro',
      description: 'Redmine',
      path: '/addons/redmine',
      logo: '',
      downloads: 0,
      stars: 0,
      installed: true,
      capabilities: ['dataSource'],
    }
    const jiraInstalled: AddonManifestViewModel = {
      ...redmineInstalled,
      id: 'jira',
      name: 'Jira',
    }

    hostBridgeMocks.getSettings.mockResolvedValue({
      addonAutoUpdate: { jira: false },
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [redmineInstalled, jiraInstalled],
    })
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          ...redmineInstalled,
          version: '0.6.0',
          downloadUrl: 'https://example.com/redmine-0.6.0.zip',
          requiredApiVersion: '>=0.6.0',
        },
        {
          ...jiraInstalled,
          version: '0.6.0',
          downloadUrl: 'https://example.com/jira-0.6.0.zip',
          requiredApiVersion: '>=0.6.0',
        },
      ],
    })

    renderHost()

    await waitFor(() => {
      expect(hostBridgeMocks.update).toHaveBeenCalledTimes(1)
    })

    expect(hostBridgeMocks.update).toHaveBeenCalledWith({
      body: {
        addonId: 'redmine',
        downloadUrl: 'https://example.com/redmine-0.6.0.zip',
        jobId: expect.any(String),
        expectedSha256: undefined,
      },
    })

    const jobs = useAddonJobsStore.getState().jobs
    expect(jobs).toHaveLength(1)
    expect(jobs[0].addonId).toBe('redmine')
    expect(jobs[0].source).toBe('auto')
  })

  it('skips auto-updating Plus addons when user has no active Rastro Plus license', async () => {
    const plusAddon: AddonManifestViewModel = {
      id: 'discord',
      name: 'Discord Presence',
      version: '0.8.9',
      tier: 'plus',
      creator: 'Rastro',
      description: 'Discord',
      path: '/addons/discord',
      logo: '',
      downloads: 0,
      stars: 0,
      installed: true,
      capabilities: ['observer'],
    }

    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [plusAddon],
    })
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          ...plusAddon,
          version: '0.8.10',
          downloadUrl: 'https://example.com/discord-0.8.10.zip',
          requiredApiVersion: '>=0.6.0',
        },
      ],
    })

    renderHost()

    await waitFor(() => {
      expect(hostBridgeMocks.listAvailable).toHaveBeenCalled()
      expect(hostBridgeMocks.getLicensingStatus).toHaveBeenCalled()
    })

    expect(hostBridgeMocks.update).not.toHaveBeenCalled()
    expect(useAddonJobsStore.getState().jobs).toHaveLength(0)
  })

  it('auto-updates Plus addons when user has an active Rastro Plus license', async () => {
    const plusAddon: AddonManifestViewModel = {
      id: 'discord',
      name: 'Discord Presence',
      version: '0.8.9',
      tier: 'plus',
      creator: 'Rastro',
      description: 'Discord',
      path: '/addons/discord',
      logo: '',
      downloads: 0,
      stars: 0,
      installed: true,
      capabilities: ['observer'],
    }

    hostBridgeMocks.getLicensingStatus.mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        state: 'active',
        tier: 'plus',
        isPlusActive: true,
        entitlements: ['plus_addons'],
      },
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [plusAddon],
    })
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          ...plusAddon,
          version: '0.8.10',
          downloadUrl: 'https://example.com/discord-0.8.10.zip',
          requiredApiVersion: '>=0.6.0',
        },
      ],
    })

    renderHost()

    await waitFor(() => {
      expect(hostBridgeMocks.update).toHaveBeenCalledTimes(1)
    })

    const jobs = useAddonJobsStore.getState().jobs
    expect(jobs).toHaveLength(1)
    expect(jobs[0].addonId).toBe('discord')
    expect(jobs[0].source).toBe('auto')
  })

  it('still auto-updates free addons when reading licensing status fails', async () => {
    const freeAddon: AddonManifestViewModel = {
      id: 'redmine',
      name: 'Redmine',
      version: '0.5.0',
      tier: 'free',
      creator: 'Rastro',
      description: 'Redmine',
      path: '/addons/redmine',
      logo: '',
      downloads: 0,
      stars: 0,
      installed: true,
      capabilities: ['dataSource'],
    }

    hostBridgeMocks.getLicensingStatus.mockResolvedValue({
      isSuccess: false,
      statusCode: 500,
      error: 'LICENCA_COFRE_LEITURA_CACHE_FALHOU',
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [freeAddon],
    })
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          ...freeAddon,
          version: '0.6.0',
          downloadUrl: 'https://example.com/redmine-0.6.0.zip',
          requiredApiVersion: '>=0.6.0',
        },
      ],
    })

    renderHost()

    await waitFor(() => {
      expect(hostBridgeMocks.update).toHaveBeenCalledTimes(1)
    })

    const jobs = useAddonJobsStore.getState().jobs
    expect(jobs).toHaveLength(1)
    expect(jobs[0].addonId).toBe('redmine')
  })
})
