import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import { usePendingTimeEntryDraftStore } from '@/stores/pendingTimeEntryDraftStore'

import { ObserverStatusPopover } from './observer-status-popover'

const mockGetObserverSnapshots = vi.fn()
const mockGetObserverTimeline = vi.fn()
const mockListInstalled = vi.fn()
const mockExecuteOperationalAction = vi.fn()
const mockNavigateMainWindow = vi.fn()

vi.mock('@/hooks', () => ({
  useHostBridge: () => ({
    addons: {
      getObserverSnapshots: mockGetObserverSnapshots,
      getObserverTimeline: mockGetObserverTimeline,
      listInstalled: mockListInstalled,
      executeOperationalAction: mockExecuteOperationalAction,
    },
    system: {
      navigateMainWindow: mockNavigateMainWindow,
    },
    events: {
      on: () => () => {},
    },
  }),
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: { id: 'ws-1', name: 'Workspace Teste' },
  }),
}))

function renderPopover() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ObserverStatusPopover isVertical={false} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ObserverStatusPopover', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.location.hash = ''
    useAddonSettingsDialogStore.getState().close()
    usePendingTimeEntryDraftStore.getState().clearDraft()

    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }

    const now = new Date()
    const start = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      10,
      0,
      0,
    ).toISOString()
    const end = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      10,
      0,
      50,
    ).toISOString()

    mockGetObserverSnapshots.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          addonId: 'window-watcher',
          addonName: 'Window Watcher',
          status: 'active',
          statusLabel: 'Ativo',
          items: [
            {
              itemId: 'live-1',
              title: 'chrome — GitHub PR #42',
              durationSeconds: 50,
              availableActions: [],
            },
          ],
        },
      ],
    })

    mockGetObserverTimeline.mockResolvedValue({
      isSuccess: true,
      data: {
        date: '2026-12-03',
        idleIntervals: [],
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 50,
            items: [
              {
                itemId: 'ww-1',
                title: 'chrome — GitHub PR #42',
                startedAt: start,
                endedAt: end,
                durationSeconds: 50,
                availableActions: [],
              },
            ],
          },
        ],
      },
    })

    mockListInstalled.mockResolvedValue({
      isSuccess: true,
      data: [
        {
          id: 'window-watcher',
          name: 'Window Watcher',
          version: '1.0.0',
          capabilities: ['observer'],
        },
      ],
    })
  })

  it('renders a minimalist square eye trigger with active dot, closes on window blur, opens watcher settings, and prefills Apontar draft', async () => {
    renderPopover()

    const trigger = screen.getByTestId('timerbar-observers-button')
    expect(trigger.classList.contains('size-7')).toBe(true)
    expect(trigger.textContent).toBe('')

    await waitFor(() => {
      expect(screen.getByTestId('timerbar-observers-active-dot')).toBeTruthy()
    })

    // Open popover
    fireEvent.click(trigger)
    await waitFor(() => {
      expect(screen.getByText('Window Watcher')).toBeTruthy()
      expect(screen.getByText('Resumo de hoje')).toBeTruthy()
      expect(screen.getByText('50s hoje')).toBeTruthy()
      expect(screen.getByText('chrome')).toBeTruthy()
    })

    // Window blur closes popover immediately (clicking outside floating widget)
    fireEvent.blur(window)
    await waitFor(() => {
      expect(screen.queryByText('Resumo de hoje')).toBeNull()
    })

    // Reopen and click gear -> opens AddonSettingsDialog directly on watcher tab
    fireEvent.click(trigger)
    const gearBtn = await screen.findByRole('button', {
      name: 'Configurar Window Watcher',
    })
    fireEvent.click(gearBtn)
    expect(useAddonSettingsDialogStore.getState().isOpen).toBe(true)
    expect(useAddonSettingsDialogStore.getState().addon?.id).toBe(
      'window-watcher',
    )
    expect(useAddonSettingsDialogStore.getState().initialCapability).toBe(
      'observer',
    )

    // Reopen and click Apontar on lane -> queues prefilled draft for TimeEntries edit mode
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Apontar chrome' }),
      ).toBeNull()
    })
    fireEvent.click(trigger)
    const apontarBtn = await screen.findByRole('button', {
      name: 'Apontar chrome',
    })
    fireEvent.click(apontarBtn)
    await waitFor(() => {
      const draft = usePendingTimeEntryDraftStore.getState().draft
      expect(draft).not.toBeNull()
      expect(draft?.comments).toBe('chrome')
      expect(draft?.durationSeconds).toBe(50)
    })
  })

  it('delegates navigation, Apontar draft and watcher settings to mainWindow when rendered inside the floating overlay widget', async () => {
    window.location.hash = '#/widgets/timer-bar'
    renderPopover()

    const trigger = screen.getByTestId('timerbar-observers-button')
    fireEvent.click(trigger)

    const openMonitoringBtn = await screen.findByRole('button', {
      name: 'Abrir Observar',
    })
    fireEvent.click(openMonitoringBtn)

    expect(mockNavigateMainWindow).toHaveBeenCalledWith({
      body: { path: '/workspaces/ws-1/watch' },
    })

    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Abrir Observar' }),
      ).toBeNull()
    })

    fireEvent.click(trigger)
    const gearBtn = await screen.findByRole('button', {
      name: 'Configurar Window Watcher',
    })
    fireEvent.click(gearBtn)

    expect(mockNavigateMainWindow).toHaveBeenCalledWith({
      body: {
        openAddonSettings: {
          addonId: 'window-watcher',
          initialCapability: 'observer',
        },
      },
    })
    expect(useAddonSettingsDialogStore.getState().isOpen).toBe(false)

    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Apontar chrome' }),
      ).toBeNull()
    })

    fireEvent.click(trigger)
    const apontarBtn = await screen.findByRole('button', {
      name: 'Apontar chrome',
    })
    fireEvent.click(apontarBtn)

    expect(mockNavigateMainWindow).toHaveBeenCalledWith({
      body: expect.objectContaining({
        path: '/workspaces/ws-1/time-entries',
        pendingTimeEntryDraft: expect.objectContaining({
          comments: 'chrome',
          durationSeconds: 50,
        }),
      }),
    })
    expect(usePendingTimeEntryDraftStore.getState().draft).toBeNull()
  })
})
