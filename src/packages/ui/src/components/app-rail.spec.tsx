import type { AddonLoadFailureViewModel } from '@rastrokit/shared/view-models'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AppRail } from './app-rail'

let installedAddonsData = [
  {
    id: 'addon-1',
    name: 'Jira Addon',
    logo: '',
    version: '1.0.0',
    creator: 'Dev',
    description: '',
    path: '',
    downloads: 0,
    stars: 0,
    installed: true,
    capabilities: [],
  },
  {
    id: 'addon-2',
    name: 'Redmine Addon',
    logo: '',
    version: '1.0.0',
    creator: 'Dev',
    description: '',
    path: '',
    downloads: 0,
    stars: 0,
    installed: true,
    capabilities: [],
  },
]

let mockFailuresState: {
  failures: AddonLoadFailureViewModel[]
  isError: boolean
  errorMessage: string | null
} = {
  failures: [],
  isError: false,
  errorMessage: null,
}

type EventHandler = (data?: unknown) => void
const eventListeners = new Map<string, EventHandler>()
const openAddonsModalMock = vi.fn()
const openSettingsDialogMock = vi.fn()

vi.mock('@/hooks/use-addon-load-failures', () => ({
  useAddonLoadFailures: () => mockFailuresState,
}))

vi.mock('@/hooks/use-host-bridge', () => ({
  useHostBridge: () => ({
    addons: {
      listInstalled: vi.fn().mockImplementation(() =>
        Promise.resolve({
          isSuccess: true,
          data: installedAddonsData,
        }),
      ),
    },
    events: {
      on: (channel: string, handler: EventHandler) => {
        eventListeners.set(channel, handler)
        return () => {
          eventListeners.delete(channel)
        }
      },
    },
  }),
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncInitializationError: () => null,
  useSyncStore: vi.fn((selector) => {
    const state = {
      database: null,
      isInitialized: true,
      isSyncing: false,
      isResetting: false,
      syncAll: vi.fn(),
      syncDirection: vi.fn(),
      resetDatabase: vi.fn(),
    }
    return selector ? selector(state) : state
  }),
  useConnectionsWithSync: () => [
    {
      connectionId: 'c1',
      dataSourceId: 'jira',
      status: 'connected',
      addon: { id: 'addon-1', name: 'Jira Addon' },
      identity: { displayName: 'Jira Corp' },
      sync: {
        metadata: {},
        tasks: {},
        timeEntries: {},
      },
    },
  ],
}))

vi.mock('@/hooks/use-workspace-connections-filter', () => ({
  useWorkspaceConnectionsFilter: () => ({
    scope: { kind: 'all' },
    toggleConnection: vi.fn(),
    selectAll: vi.fn(),
    selectNone: vi.fn(),
    selectedIds: undefined,
  }),
}))

vi.mock('@/stores/addonsModalStore', () => ({
  useAddonsModalStore: (
    selector: (s: { openModal: typeof openAddonsModalMock }) => unknown,
  ) => selector({ openModal: openAddonsModalMock }),
}))

vi.mock('@/stores/addonSettingsDialogStore', () => ({
  useAddonSettingsDialogStore: (
    selector: (s: { open: typeof openSettingsDialogMock }) => unknown,
  ) => selector({ open: openSettingsDialogMock }),
}))

function renderAppRail(onSettingsClick = vi.fn(), onSearchClick = vi.fn()) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workspaces']}>
        <AppRail
          onSettingsClick={onSettingsClick}
          onSearchClick={onSearchClick}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('AppRail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    eventListeners.clear()
    mockFailuresState = {
      failures: [],
      isError: false,
      errorMessage: null,
    }
    installedAddonsData = [
      {
        id: 'addon-1',
        name: 'Jira Addon',
        logo: '',
        version: '1.0.0',
        creator: 'Dev',
        description: '',
        path: '',
        downloads: 0,
        stars: 0,
        installed: true,
        capabilities: [],
      },
      {
        id: 'addon-2',
        name: 'Redmine Addon',
        logo: '',
        version: '1.0.0',
        creator: 'Dev',
        description: '',
        path: '',
        downloads: 0,
        stars: 0,
        installed: true,
        capabilities: [],
      },
    ]

    global.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })

  it('renders compact w-16 rail with Home, Search, Database, Puzzle, Discover, installed addons, and Settings', async () => {
    renderAppRail()

    const rail = screen.getByTestId('app-rail')
    expect(rail).toHaveClass('w-16')

    expect(screen.getByTestId('app-rail-home-btn')).toBeInTheDocument()
    expect(screen.getByTestId('app-rail-search-btn')).toBeInTheDocument()
    expect(screen.getByTestId('sync-status-indicator')).toBeInTheDocument()
    expect(screen.getByTestId('addons-diagnostics-trigger')).toBeInTheDocument()
    expect(screen.getByTestId('trail-explore-addons-btn')).toBeInTheDocument()
    expect(screen.getByTestId('app-rail-settings-btn')).toBeInTheDocument()

    await waitFor(() => {
      expect(screen.getByLabelText('Jira Addon')).toBeInTheDocument()
      expect(screen.getByLabelText('Redmine Addon')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByTestId('trail-explore-addons-btn'))
    expect(openAddonsModalMock).toHaveBeenCalledWith('browse')

    fireEvent.click(screen.getByTestId('sync-status-indicator'))
    expect(screen.getByTestId('addons-diagnostics-drawer')).toBeInTheDocument()
  })

  it('updates installed addons when addons:installed-changed event fires', async () => {
    renderAppRail()

    await waitFor(() => {
      expect(screen.getByLabelText('Jira Addon')).toBeInTheDocument()
    })

    installedAddonsData = [
      ...installedAddonsData,
      {
        id: 'addon-3',
        name: 'Discord Addon',
        logo: '',
        version: '1.0.0',
        creator: 'Dev',
        description: '',
        path: '',
        downloads: 0,
        stars: 0,
        installed: true,
        capabilities: [],
      },
    ]

    eventListeners.get('addons:installed-changed')?.()

    await waitFor(() => {
      expect(screen.getByLabelText('Discord Addon')).toBeInTheDocument()
    })
  })

  it('shows service error badge and opens Addons modal on installed tab when failure service errors', () => {
    mockFailuresState = {
      failures: [],
      isError: true,
      errorMessage: 'IPC timeout',
    }

    renderAppRail()

    expect(screen.getByTestId('service-error-dot')).toHaveTextContent('!')
    fireEvent.click(screen.getByTestId('addons-diagnostics-trigger'))
    expect(openAddonsModalMock).toHaveBeenCalledWith('installed', null)
  })

  it('opens Addons modal on installed tab focused on failed addon when clicking puzzle or failed icon', () => {
    mockFailuresState = {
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

    renderAppRail()

    expect(screen.getByTestId('status-dot')).toHaveTextContent('!')
    fireEvent.click(screen.getByTestId('addons-diagnostics-trigger'))
    expect(openAddonsModalMock).toHaveBeenCalledWith('installed', null)

    fireEvent.click(screen.getByLabelText('GitLab'))
    expect(openAddonsModalMock).toHaveBeenCalledWith(
      'installed',
      'rastro-gitlab',
    )
  })
})
