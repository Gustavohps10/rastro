import type { AddonViewDescriptor } from '@rastrokit/application'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const bridge = vi.hoisted(() => ({
  addons: { listViews: vi.fn(), showToast: vi.fn() },
  events: { on: vi.fn().mockReturnValue(() => {}) },
}))
vi.mock('@/hooks/use-host-bridge', () => ({ useHostBridge: () => bridge }))
vi.mock('@/hooks', () => ({ useHostBridge: () => bridge }))

import { AddonView } from './index'

const VIEW: AddonViewDescriptor = {
  addonId: 'qa',
  viewId: 'tela',
  title: 'Tela',
  entryUrl: 'rastro-addon://qa/dist/ui/index.html',
  scope: 'workspace',
  revision: '1',
}

let client: QueryClient

function renderView() {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/workspaces/w1/addons/qa/tela']}>
        <Routes>
          <Route
            path="/workspaces/:workspaceId/addons/:addonId/:viewId"
            element={<AddonView />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function sendFromView(iframe: HTMLIFrameElement, channel: string) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { channel },
        source: iframe.contentWindow,
      }),
    )
  })
}

describe('AddonView', () => {
  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: { queries: { staleTime: 3e4 } },
    })
    bridge.addons.listViews.mockResolvedValue({ isSuccess: true, data: [VIEW] })
  })

  afterEach(() => {
    cleanup()
    client.clear()
    vi.clearAllMocks()
  })

  it('stays hidden until the view reports its content', async () => {
    renderView()
    const iframe = await screen.findByTitle<HTMLIFrameElement>('Tela')

    sendFromView(iframe, 'rastro:view:ready')
    expect(iframe.className).toContain('opacity-0')

    sendFromView(iframe, 'rastro:view:rendered')
    expect(iframe.className).not.toContain('opacity-0')
  })

  it('replaces a failed view when the user tries again', async () => {
    renderView()
    const iframe = await screen.findByTitle<HTMLIFrameElement>('Tela')
    sendFromView(iframe, 'rastro:view:failed')

    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))

    expect(screen.getByTitle('Tela')).not.toBe(iframe)
    expect(screen.queryByTestId('addon-view-failed')).toBeNull()
  })

  it('shows a development server from the start, including its errors', async () => {
    bridge.addons.listViews.mockResolvedValue({
      isSuccess: true,
      data: [{ ...VIEW, entryUrl: 'http://localhost:5199/' }],
    })
    renderView()

    const iframe = await screen.findByTitle('Tela')
    expect(iframe.className).not.toContain('opacity-0')
    expect(screen.queryByTestId('addon-view-loading')).toBeNull()
  })

  it('checks the installed addons again when the screen reopens', async () => {
    renderView()
    await screen.findByTitle('Tela')
    cleanup()
    bridge.addons.listViews.mockResolvedValue({ isSuccess: true, data: [] })

    renderView()

    await screen.findByText('Tela do addon não encontrada')
  })

  it('offers a retry when the addons cannot be listed', async () => {
    bridge.addons.listViews.mockResolvedValueOnce({ isSuccess: false })
    renderView()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Tentar de novo' }),
    )

    await waitFor(() => expect(screen.getByTitle('Tela')).toBeDefined())
  })
})
