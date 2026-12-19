import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import { usePendingTimeEntryDraftStore } from '@/stores/pendingTimeEntryDraftStore'

import { Monitoring } from './monitoring'

const mockGetObserverTimeline = vi.fn()
const mockListInstalledAddons = vi.fn()
const mockUseTimeEntriesData = vi.fn()
let capturedPushHandler: ((payload: { workspaceId?: string }) => void) | null =
  null

vi.mock('@/hooks', () => ({
  useHostBridge: () => ({
    addons: {
      getObserverTimeline: mockGetObserverTimeline,
      listInstalled: mockListInstalledAddons,
    },
    events: {
      on: (
        _channel: string,
        handler: (payload: { workspaceId?: string }) => void,
      ) => {
        capturedPushHandler = handler
        return () => {
          capturedPushHandler = null
        }
      },
    },
  }),
}))

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: { id: 'ws-1', name: 'Workspace Teste' },
  }),
}))

vi.mock('@/pages/time-entries/hooks/use-time-entries-data', () => ({
  useTimeEntriesData: (...args: unknown[]) => mockUseTimeEntriesData(...args),
}))

function renderMonitoring() {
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
        <Monitoring />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Monitoring page integration & interactive E2E', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    capturedPushHandler = null
    window.localStorage.clear()
    useAddonSettingsDialogStore.getState().close()
    usePendingTimeEntryDraftStore.getState().clearDraft()
    mockListInstalledAddons.mockResolvedValue({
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

    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  it('does not show "Entrada de Tempo em andamento" for finished entries and renders separated Window Watcher lanes', async () => {
    const today = new Date()
    const startA = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      10,
      0,
      0,
    )
    const endA = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      11,
      0,
      0,
    )
    const startB = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      11,
      0,
      0,
    )
    const endB = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      12,
      0,
      0,
    )

    mockUseTimeEntriesData.mockReturnValue({
      timeEntries: [
        {
          id: 'entry-stopped-1',
          _deleted: false,
          startDate: startA.toISOString(),
          endDate: endA.toISOString(),
          timeSpent: 1,
          timeStatus: 'finished',
          syncStatus: 'synced',
          comments: '',
          task: { id: '' },
          taskData: undefined,
        },
      ],
    })

    mockGetObserverTimeline.mockResolvedValue({
      isSuccess: true,
      data: {
        date: '2026-11-30',
        idleIntervals: [],
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 7200,
            items: [
              {
                itemId: 'ww-1',
                title: 'chrome — GitHub PR #42',
                subtitle: 'Capturado (1h)',
                startedAt: startA.toISOString(),
                endedAt: endA.toISOString(),
                durationSeconds: 3600,
                availableActions: [],
              },
              {
                itemId: 'ww-2',
                title: 'chrome — Figma Redesign',
                subtitle: 'Capturado (1h)',
                startedAt: startB.toISOString(),
                endedAt: endB.toISOString(),
                durationSeconds: 3600,
                availableActions: [],
              },
            ],
          },
        ],
      },
    })

    renderMonitoring()

    expect(screen.queryByText('Entrada de Tempo em andamento')).toBeNull()
    expect(screen.getByText('Entrada de Tempo sem tarefa')).toBeTruthy()

    await waitFor(() => {
      expect(screen.getByText('chrome')).toBeTruthy()
      expect(screen.getByText('GitHub PR #42 · +1 aba')).toBeTruthy()
      expect(screen.getByText('1 sessão · 2 focos · 2h')).toBeTruthy()
    })

    // Clicking the session opens detail modal separating each tab by title
    fireEvent.click(screen.getByText('GitHub PR #42 · +1 aba'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('GitHub PR #42')).toBeTruthy()
    expect(screen.getByText('Figma Redesign')).toBeTruthy()
    expect(screen.getByText('Apontar sessão (2h)')).toBeTruthy()

    // Clicking Apontar on the first tab queues a prefilled draft for TimeEntries edit mode
    const apontarButtons = screen.getAllByRole('button', { name: 'Apontar' })
    fireEvent.click(apontarButtons[0]!)
    const queuedDraft = usePendingTimeEntryDraftStore.getState().draft
    expect(queuedDraft).not.toBeNull()
    expect(queuedDraft?.startDate).toBe(startA.toISOString())
    expect(queuedDraft?.endDate).toBe(endA.toISOString())
    expect(queuedDraft?.durationSeconds).toBe(3600)
    expect(queuedDraft?.comments).toBe('chrome — GitHub PR #42')
  })

  it('interacts with all controls: date navigation (Hoje appear/disappear), zoom presets, block selection/close, refresh and IPC push invalidation', async () => {
    const today = new Date()
    const mkTime = (h: number, m: number) =>
      new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
        h,
        m,
        0,
      ).toISOString()

    mockUseTimeEntriesData.mockReturnValue({
      timeEntries: [
        {
          id: 'entry-1',
          _deleted: false,
          startDate: mkTime(9, 0),
          endDate: mkTime(10, 0),
          timeSpent: 1,
          timeStatus: 'finished',
          syncStatus: 'synced',
          comments: 'Implementação API',
          task: { id: '412' },
          taskData: { title: 'API Sync' },
        },
      ],
    })

    mockGetObserverTimeline.mockResolvedValue({
      isSuccess: true,
      data: {
        date: '2026-12-01',
        idleIntervals: [
          {
            startedAt: mkTime(12, 0),
            endedAt: mkTime(12, 20),
            durationSeconds: 1200,
          },
        ],
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 5400,
            items: [
              {
                itemId: 'ww-obs-1',
                title: 'devenv — Atak.Backend',
                subtitle: 'Capturado (30 min)',
                startedAt: mkTime(10, 30),
                endedAt: mkTime(11, 0),
                durationSeconds: 1800,
                availableActions: [],
              },
              {
                itemId: 'ww-obs-2',
                title: 'chrome — Docs',
                subtitle: 'Capturado (1h)',
                startedAt: mkTime(13, 0),
                endedAt: mkTime(14, 0),
                durationSeconds: 3600,
                availableActions: [],
              },
            ],
          },
        ],
      },
    })

    const { container } = renderMonitoring()

    // Wait for tracks, lanes and gap to render
    await waitFor(() => {
      expect(screen.getByText('devenv')).toBeTruthy()
      expect(screen.getByText('chrome')).toBeTruthy()
      expect(screen.getByText('Atak.Backend')).toBeTruthy()
      expect(screen.getByText('AFK · 20m')).toBeTruthy()
      expect(screen.getByText('Gap · 30m')).toBeTruthy()
    })

    // 1. Click tracked block -> detail modal opens -> close -> disappears
    fireEvent.click(screen.getByText('Implementação API'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Ver em Entradas de Tempo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // 2. Click observed session -> detail modal opens with breakdown -> close -> disappears
    fireEvent.click(screen.getByText('Atak.Backend'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Apontar sessão (30m)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // 3. Click gap block -> detail modal opens -> close -> disappears
    fireEvent.click(screen.getByText('Gap · 30m'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Intervalo não apontado (Gap)')).toBeTruthy()
    expect(screen.getByText('Criar entrada de tempo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // 4. Click AFK block -> detail modal opens -> close -> disappears
    fireEvent.click(screen.getByText('AFK · 20m'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByText('Intervalo Ocioso (AFK)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // 5. Click all zoom presets and zoom in/out buttons
    for (const preset of ['1h', '3h', '6h', '12h', '24h']) {
      fireEvent.click(screen.getByRole('button', { name: preset }))
    }
    fireEvent.click(screen.getByTitle('Aproximar (Zoom In)'))
    fireEvent.click(screen.getByTitle('Afastar (Zoom Out)'))

    // 6. Date navigation: Hoje is hidden on today, appears on previous day, disappears after clicking Hoje
    expect(screen.queryByRole('button', { name: 'Hoje' })).toBeNull()
    const prevDateBtn = container.querySelector(
      'button svg.lucide-chevron-left',
    )?.parentElement
    expect(prevDateBtn).not.toBeNull()
    fireEvent.click(prevDateBtn!)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Hoje' })).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Hoje' }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Hoje' })).toBeNull()
    })

    // 7. Click Refresh button -> refetches timeline
    const callsBeforeRefresh = mockGetObserverTimeline.mock.calls.length
    fireEvent.click(screen.getByTitle('Atualizar linha do tempo'))
    await waitFor(() => {
      expect(mockGetObserverTimeline.mock.calls.length).toBeGreaterThan(
        callsBeforeRefresh,
      )
    })

    // 8. Collapse & expand observer card -> lanes disappear, persist to localStorage, and reappear
    expect(screen.getByText('devenv')).toBeTruthy()
    fireEvent.click(screen.getByText('Window Watcher'))
    await waitFor(() => {
      expect(screen.queryByText('devenv')).toBeNull()
    })
    expect(
      window.localStorage.getItem('rastro:watch:collapsed-sections'),
    ).toContain('addon:window-watcher')
    fireEvent.click(screen.getByText('Window Watcher'))
    await waitFor(() => {
      expect(screen.getByText('devenv')).toBeTruthy()
    })

    // 9. Gear icon opens the clicked addon settings dialog directly on the watcher (Observador) tab without collapsing
    const addonGearButton = await screen.findByRole('button', {
      name: 'Configurar Window Watcher',
    })
    fireEvent.click(addonGearButton)
    expect(useAddonSettingsDialogStore.getState().isOpen).toBe(true)
    expect(useAddonSettingsDialogStore.getState().addon?.id).toBe(
      'window-watcher',
    )
    expect(useAddonSettingsDialogStore.getState().initialCapability).toBe(
      'observer',
    )
    expect(screen.getByText('devenv')).toBeTruthy()

    // 10. Simulate IPC push event -> invalidates TanStack Query cache and refetches automatically
    const callsBeforePush = mockGetObserverTimeline.mock.calls.length
    expect(capturedPushHandler).not.toBeNull()
    capturedPushHandler!({ workspaceId: 'ws-1' })
    await waitFor(() => {
      expect(mockGetObserverTimeline.mock.calls.length).toBeGreaterThan(
        callsBeforePush,
      )
    })
  })

  it('shows saved events while an addon is still refreshing and reloads only local data on updates', async () => {
    mockUseTimeEntriesData.mockReturnValue({ timeEntries: [] })

    const today = new Date()
    const start = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      10,
    )
    const end = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
      11,
    )
    let title = 'chrome — Reunião salva'
    let finishRefresh = () => {}
    const remote = new Promise<void>((resolve) => {
      finishRefresh = resolve
    })
    const snapshot = () => ({
      isSuccess: true,
      data: {
        date: '2026-12-02',
        idleIntervals: [],
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 3_600,
            items: [
              {
                itemId: 'session',
                title,
                startedAt: start.toISOString(),
                endedAt: end.toISOString(),
                durationSeconds: 3_600,
                availableActions: [],
              },
            ],
          },
        ],
      },
    })
    mockGetObserverTimeline.mockImplementation(
      async (request: { body: { localOnly?: boolean } }) => {
        if (!request.body.localOnly) await remote
        return snapshot()
      },
    )

    try {
      renderMonitoring()

      expect(await screen.findByText('Reunião salva')).toBeTruthy()
      await waitFor(() =>
        expect(mockGetObserverTimeline).toHaveBeenCalledTimes(2),
      )
      expect(mockGetObserverTimeline.mock.calls[0]?.[0].body.localOnly).toBe(
        true,
      )

      title = 'chrome — Reunião atualizada'
      capturedPushHandler?.({ workspaceId: 'ws-1' })

      expect(await screen.findByText('Reunião atualizada')).toBeTruthy()
      expect(mockGetObserverTimeline).toHaveBeenCalledTimes(3)
      expect(mockGetObserverTimeline.mock.calls[2]?.[0].body.localOnly).toBe(
        true,
      )
    } finally {
      finishRefresh()
    }
  })

  it('triggers a native QueryClient refetch whenever the Monitoring page is remounted', async () => {
    mockUseTimeEntriesData.mockReturnValue({ timeEntries: [] })
    mockGetObserverTimeline.mockResolvedValue({
      isSuccess: true,
      data: {
        date: '2026-12-02',
        idleIntervals: [],
        tracks: [],
      },
    })

    const sharedQueryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    })

    const firstRender = render(
      <QueryClientProvider client={sharedQueryClient}>
        <MemoryRouter>
          <Monitoring />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(mockGetObserverTimeline).toHaveBeenCalledTimes(2)
    })

    // User leaves the Monitoring page and navigates back immediately
    firstRender.unmount()

    render(
      <QueryClientProvider client={sharedQueryClient}>
        <MemoryRouter>
          <Monitoring />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await waitFor(() => {
      expect(mockGetObserverTimeline).toHaveBeenCalledTimes(4)
    })
  })

  it('automatically refetches timeline via native TanStack Query refetchInterval while viewing today without clicking manual reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const today = new Date()
      const mkTime = (h: number, m: number) =>
        new Date(
          today.getFullYear(),
          today.getMonth(),
          today.getDate(),
          h,
          m,
          0,
        ).toISOString()

      mockUseTimeEntriesData.mockReturnValue({ timeEntries: [] })
      mockGetObserverTimeline
        .mockResolvedValueOnce({
          isSuccess: true,
          data: {
            date: '2026-12-04',
            idleIntervals: [],
            tracks: [],
          },
        })
        .mockResolvedValue({
          isSuccess: true,
          data: {
            date: '2026-12-04',
            idleIntervals: [],
            tracks: [
              {
                addonId: 'window-watcher',
                addonName: 'Window Watcher',
                totalSeconds: 120,
                items: [
                  {
                    itemId: 'ww-live-auto',
                    title: 'code — metric-context',
                    startedAt: mkTime(11, 0),
                    endedAt: mkTime(11, 2),
                    durationSeconds: 120,
                    availableActions: [],
                  },
                ],
              },
            ],
          },
        })

      renderMonitoring()

      await waitFor(() => {
        expect(mockGetObserverTimeline).toHaveBeenCalledTimes(2)
      })
      expect(screen.queryByText('code')).toBeNull()

      // Advance the polling interval, then simulate a provider's persisted update.
      await vi.advanceTimersByTimeAsync(15_500)
      await waitFor(() =>
        expect(mockGetObserverTimeline).toHaveBeenCalledTimes(3),
      )
      expect(
        mockGetObserverTimeline.mock.calls[2]?.[0].body.forceRefresh,
      ).toBeUndefined()
      capturedPushHandler?.({ workspaceId: 'ws-1' })

      await waitFor(() => {
        expect(screen.getByText('code')).toBeTruthy()
        expect(screen.getByText('metric-context')).toBeTruthy()
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
