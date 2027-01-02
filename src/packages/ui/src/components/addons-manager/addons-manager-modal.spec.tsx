import type { AddonManifestViewModel } from '@rastrokit/sdk'
import type { IJobEvent } from '@rastrokit/shared/transport'
import type { AddonLoadFailureViewModel } from '@rastrokit/shared/view-models'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const hostBridgeMocks = vi.hoisted(() => ({
  getSdkVersion: vi.fn(),
  getSettings: vi.fn(),
  saveSettings: vi.fn(),
  getLicensingStatus: vi.fn(),
  listAvailable: vi.fn(),
  listInstalled: vi.fn(),
  install: vi.fn(),
  uninstall: vi.fn(),
  update: vi.fn(),
  reload: vi.fn(),
  reloadAll: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  on: vi.fn().mockReturnValue(vi.fn()),
}))

let mockLoadFailuresState: {
  failures: AddonLoadFailureViewModel[]
  isError: boolean
  errorMessage: string | null
} = {
  failures: [],
  isError: false,
  errorMessage: null,
}

vi.mock('@/hooks/use-addon-load-failures', () => ({
  useAddonLoadFailures: () => mockLoadFailuresState,
}))

vi.mock('sonner', () => ({
  toast: {
    success: hostBridgeMocks.success,
    error: hostBridgeMocks.error,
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
      uninstall: hostBridgeMocks.uninstall,
      update: hostBridgeMocks.update,
      reload: hostBridgeMocks.reload,
      reloadAll: hostBridgeMocks.reloadAll,
    },
    licensing: {
      getStatus: hostBridgeMocks.getLicensingStatus,
    },
    events: { on: hostBridgeMocks.on },
  }),
}))

import { AddonsManagerModal } from '@/components/addons-manager/addons-manager-modal'
import { AddonJobsBackgroundHost } from '@/hooks/use-addon-jobs-runner'
import { useAddonJobsStore } from '@/stores/addonJobsStore'

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

const availableAddon: AddonManifestViewModel = {
  id: 'redmine',
  version: '0.6.0',
  name: 'Redmine',
  creator: 'Rastro',
  description: 'Integração com Redmine.',
  path: '/addons/redmine',
  logo: '',
  downloads: 0,
  stars: 0,
  installed: false,
  capabilities: ['dataSource'],
  packages: [
    {
      version: '0.6.0',
      downloadUrl: 'https://example.com/redmine-0.6.0.zip',
      requiredApiVersion: '>=0.6.0',
    },
    {
      version: '0.5.0',
      downloadUrl: 'https://example.com/redmine-0.5.0.zip',
      requiredApiVersion: '>=0.5.0',
    },
  ],
}

function renderManager(
  props: Partial<React.ComponentProps<typeof AddonsManagerModal>> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <AddonJobsBackgroundHost />
      <AddonsManagerModal open onOpenChange={vi.fn()} {...props} />
    </QueryClientProvider>,
  )
}

describe('AddonsManagerModal version selection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAddonJobsStore.setState({ jobs: [] })
    mockLoadFailuresState = {
      failures: [],
      isError: false,
      errorMessage: null,
    }
    hostBridgeMocks.getSdkVersion.mockResolvedValue('0.5.0')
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
    hostBridgeMocks.saveSettings.mockResolvedValue(undefined)
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [availableAddon],
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [],
    })
    hostBridgeMocks.reload.mockResolvedValue({
      isSuccess: true,
      data: { reloaded: true },
    })
    hostBridgeMocks.reloadAll.mockResolvedValue({
      isSuccess: true,
      data: { reloaded: true },
    })
    hostBridgeMocks.install.mockImplementation(
      async (request: { body: { jobId: string } }) => ({
        isSuccess: true,
        data: { jobId: request.body.jobId },
      }),
    )
  })

  it('selects a compatible version inline and installs its package', async () => {
    renderManager()

    const versionLabel = await screen.findByTestId(
      'addon-details-version-label',
    )
    expect(versionLabel.textContent).toBe('Mais recente: 0.6.0')

    const versionTrigger = await screen.findByTestId(
      'addon-details-version-select',
    )
    fireEvent.keyDown(versionTrigger, { key: 'ArrowDown' })

    const incompatibleOption = await screen.findByRole('option', {
      name: 'v0.6.0',
    })
    expect(incompatibleOption.getAttribute('data-disabled')).toBe('')

    const compatibleOption = screen.getByRole('option', { name: 'v0.5.0' })
    fireEvent.click(compatibleOption)

    const installButton = screen.getByTestId('addon-details-install-btn')
    expect(installButton).toBeTruthy()
    fireEvent.click(installButton)

    await waitFor(() => {
      expect(hostBridgeMocks.install).toHaveBeenCalledWith({
        body: {
          downloadUrl: 'https://example.com/redmine-0.5.0.zip',
          jobId: expect.any(String),
        },
      })
    })

    fireEvent.click(screen.getByTestId('addons-manager-tab-queue'))
    expect(await screen.findByTestId('addon-queue-item-redmine')).toBeTruthy()
  })

  it('shows latest catalog version in browse and installed version in installed list', async () => {
    hostBridgeMocks.listInstalled.mockResolvedValueOnce({
      isSuccess: true,
      data: [
        {
          ...availableAddon,
          capabilities: ['dataSource'],
          version: '0.5.0',
          installed: true,
        },
      ],
    })

    renderManager()

    const browseCard = await screen.findByTestId('addon-browse-card-redmine')
    expect(browseCard.textContent).toContain('v0.6.0')
    expect(browseCard.textContent).toContain('Instalado · v0.5.0')

    const versionLabel = await screen.findByTestId(
      'addon-details-version-label',
    )
    expect(versionLabel.textContent).toBe('Mais recente: 0.6.0')

    fireEvent.click(screen.getByTestId('addons-manager-tab-installed'))

    expect(await screen.findByText('v0.5.0')).toBeTruthy()
    expect(screen.queryByText('v0.6.0')).toBeNull()
  })
})

describe('Addon update completion', () => {
  let emitJob: (event: IJobEvent<string>) => void
  beforeEach(() => {
    vi.clearAllMocks()
    useAddonJobsStore.setState({ jobs: [] })
    hostBridgeMocks.getSdkVersion.mockResolvedValue('0.6.0')
    hostBridgeMocks.getSettings.mockResolvedValue({
      addonAutoUpdate: { redmine: false },
    })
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
    hostBridgeMocks.saveSettings.mockResolvedValue(undefined)
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          ...availableAddon,
          requiredApiVersion: '>=0.6.0',
          downloadUrl: 'https://example.com/redmine-0.6.0.zip',
        },
      ],
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [{ ...availableAddon, version: '0.5.0', installed: true }],
    })
    hostBridgeMocks.on.mockImplementation(
      (channel: string, handler: (event: IJobEvent<string>) => void) => {
        if (
          channel !== 'addons:installed-changed' &&
          channel !== 'addons:load-failures-changed' &&
          channel !== 'licensing:updated'
        ) {
          emitJob = handler
        }
        return vi.fn()
      },
    )
    hostBridgeMocks.update.mockImplementation(
      async (request: { body: { jobId: string } }) => ({
        isSuccess: true,
        statusCode: 200,
        data: { jobId: request.body.jobId },
      }),
    )
  })

  it('queues the update non-blockingly and tracks progress until completion in Queue tab', async () => {
    renderManager()
    fireEvent.click(await screen.findByTestId('addon-update-btn-redmine'))
    await waitFor(() => expect(hostBridgeMocks.update).toHaveBeenCalled())

    fireEvent.click(screen.getByTestId('addons-manager-tab-queue'))
    const queueItem = await screen.findByTestId('addon-queue-item-redmine')
    expect(queueItem).toBeTruthy()
    expect(queueItem.textContent).toContain('Em andamento')
    expect(hostBridgeMocks.success).not.toHaveBeenCalled()

    emitJob({ status: 'progress', value: 55 })
    await waitFor(() => {
      expect(queueItem.textContent).toContain('55%')
    })

    emitJob({ status: 'done' })
    await waitFor(() =>
      expect(hostBridgeMocks.success).toHaveBeenCalledWith(
        'Addon atualizado com sucesso!',
      ),
    )
    expect(queueItem.textContent).toContain('Concluído')
  })

  it('shows a late job failure in Queue tab without announcing success', async () => {
    renderManager()
    fireEvent.click(await screen.findByTestId('addon-update-btn-redmine'))
    await waitFor(() => expect(hostBridgeMocks.update).toHaveBeenCalled())
    emitJob({ status: 'error', error: 'FALHA_AO_ATIVAR_NOVA_VERSAO' })
    await waitFor(() =>
      expect(hostBridgeMocks.error).toHaveBeenCalledWith(
        'Redmine: FALHA_AO_ATIVAR_NOVA_VERSAO',
      ),
    )
    expect(hostBridgeMocks.success).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('addons-manager-tab-queue'))
    const queueItem = await screen.findByTestId('addon-queue-item-redmine')
    expect(queueItem.textContent).toContain('Falha')
    expect(queueItem.textContent).toContain('FALHA_AO_ATIVAR_NOVA_VERSAO')
  })

  it('defaults per-addon auto-update to enabled and persists opt-out across Browse and Installed views', async () => {
    hostBridgeMocks.getSettings.mockResolvedValue({ addonAutoUpdate: {} })
    renderManager()

    const detailsSwitch = await screen.findByTestId(
      'addon-details-auto-update-switch-redmine',
    )
    expect(detailsSwitch.getAttribute('data-state')).toBe('checked')

    fireEvent.click(detailsSwitch)

    await waitFor(() => {
      expect(hostBridgeMocks.saveSettings).toHaveBeenCalledWith({
        addonAutoUpdate: { redmine: false },
      })
    })

    fireEvent.click(screen.getByTestId('addons-manager-tab-installed'))
    const installedSwitch = await screen.findByTestId(
      'addon-auto-update-switch-redmine',
    )
    expect(installedSwitch.getAttribute('data-state')).toBe('unchecked')
  })

  it('does not report an update from an older duplicate when the latest is installed', async () => {
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [
        { ...availableAddon, version: '0.6.0', installed: true },
        { ...availableAddon, version: '0.5.0', installed: true },
      ],
    })
    renderManager()
    await screen.findByTestId('addon-browse-card-redmine')
    expect(screen.queryByTestId('addon-update-btn-redmine')).toBeNull()
  })
  it('receives completion even when the job finishes before IPC acceptance returns', async () => {
    hostBridgeMocks.update.mockImplementation(
      async (request: { body: { jobId: string } }) => {
        emitJob({ status: 'done' })
        return {
          isSuccess: true,
          statusCode: 200,
          data: { jobId: request.body.jobId },
        }
      },
    )
    renderManager()
    fireEvent.click(await screen.findByTestId('addon-update-btn-redmine'))
    await waitFor(() =>
      expect(hostBridgeMocks.success).toHaveBeenCalledTimes(1),
    )
    fireEvent.click(screen.getByTestId('addons-manager-tab-queue'))
    const queueItem = await screen.findByTestId('addon-queue-item-redmine')
    expect(queueItem.textContent).toContain('Concluído')
  })

  it('shows skeleton while available addons catalog is loading', () => {
    hostBridgeMocks.listAvailable.mockImplementation(
      () => new Promise(() => {}),
    )
    renderManager()
    expect(screen.getByTestId('addons-browse-skeleton')).toBeTruthy()
    expect(
      screen.queryByText('Nenhum addon encontrado com este termo.'),
    ).toBeNull()
  })

  it('shows Plus badge and requirement notice in browse list and details for plus addons', async () => {
    const plusAddon: AddonManifestViewModel = {
      ...availableAddon,
      id: 'jira',
      name: 'Jira Cloud',
      tier: 'plus',
      installed: false,
    }
    hostBridgeMocks.listAvailable.mockResolvedValue({
      isSuccess: true,
      data: [plusAddon],
    })
    hostBridgeMocks.listInstalled.mockResolvedValue({
      isSuccess: true,
      data: [],
    })

    renderManager()

    expect(await screen.findByTestId('addon-plus-badge-jira')).toBeTruthy()
    expect(screen.getByTestId('addon-plus-hint-jira')).toBeTruthy()
    expect(screen.getByTestId('addon-details-plus-badge-jira')).toBeTruthy()
    expect(screen.getByTestId('addon-plus-required-notice-jira')).toBeTruthy()
  })

  it('shows load failure diagnostics and reload controls directly in Addons Instalados tab', async () => {
    mockLoadFailuresState = {
      failures: [
        {
          addonId: 'rastro-gitlab',
          addonName: 'GitLab',
          folderPath: '/addons/rastro-gitlab',
          stage: 'import',
          reason: 'IMPORT_FAILED',
          technicalMessage: 'Requires >=0.18.1',
          timestamp: Date.now(),
        },
      ],
      isError: false,
      errorMessage: null,
    }

    renderManager({
      activeSection: 'installed',
      focusedFailureAddonId: 'rastro-gitlab',
    })

    expect(screen.getByTestId('addons-manager-modal')).toBeTruthy()
    expect(
      await screen.findByTestId('addon-failure-card-rastro-gitlab'),
    ).toBeTruthy()
    expect(screen.getByText('IMPORT_FAILED')).toBeTruthy()
    expect(screen.getByText('Requires >=0.18.1')).toBeTruthy()

    fireEvent.click(screen.getByTestId('addon-reload-btn-rastro-gitlab'))
    await waitFor(() => {
      expect(hostBridgeMocks.reload).toHaveBeenCalledWith({
        body: { addonId: 'rastro-gitlab' },
      })
    })

    fireEvent.click(screen.getByTestId('addons-reload-all-btn'))
    await waitFor(() => {
      expect(hostBridgeMocks.reloadAll).toHaveBeenCalledTimes(1)
    })
  })

  it('shows diagnostics service error banner in Addons Instalados tab when failure service errors', async () => {
    mockLoadFailuresState = {
      failures: [],
      isError: true,
      errorMessage: 'IPC timeout',
    }

    renderManager({ activeSection: 'installed' })

    expect(
      await screen.findByTestId('addons-diagnostics-service-error'),
    ).toBeTruthy()
    expect(screen.getByText('IPC timeout')).toBeTruthy()
  })

  it('shows consolidated Plus required banner in Instalados tab when installed addons fail due to missing Plus license', async () => {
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
    mockLoadFailuresState = {
      failures: [
        {
          addonId: 'rastrokit-discord',
          addonName: 'Discord Presence',
          folderPath: '/addons/rastrokit-discord',
          stage: 'authorize',
          reason: 'AUTHORIZATION_FAILED',
          technicalMessage: 'LICENCA_PLUS_NECESSARIA_PARA_ADDON',
          timestamp: Date.now(),
        },
        {
          addonId: 'rastrokit-mcp',
          addonName: 'Rastro MCP',
          folderPath: '/addons/rastrokit-mcp',
          stage: 'authorize',
          reason: 'AUTHORIZATION_FAILED',
          technicalMessage: 'LICENCA_PLUS_NECESSARIA_PARA_ADDON',
          timestamp: Date.now(),
        },
      ],
      isError: false,
      errorMessage: null,
    }

    renderManager({ activeSection: 'installed' })

    const banner = await screen.findByTestId('addons-plus-required-banner')
    expect(banner.textContent).toContain(
      '2 addons instalados requerem licença Rastro Plus ativa',
    )
    expect(
      screen.getByTestId('addons-installed-activate-plus-btn'),
    ).toBeTruthy()
  })
})
