import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { WorkspaceSwitcher } from './workspace-switcher'

const emitMock = vi.fn()
const setSelectedWorkspaceIdMock = vi.fn()

const configuredWorkspaces = [
  {
    id: 'ws-1',
    name: 'Atak',
    status: 'configured' as const,
    avatarUrl: undefined,
  },
  {
    id: 'ws-2',
    name: 'Consultoria Beta',
    status: 'configured' as const,
    avatarUrl: undefined,
  },
  {
    id: 'ws-draft',
    name: 'Rascunho',
    status: 'draft' as const,
    avatarUrl: undefined,
  },
]

vi.mock('@/contexts/WorkspaceContext', () => ({
  useWorkspace: () => ({
    workspace: configuredWorkspaces[0],
    workspaces: configuredWorkspaces,
  }),
}))

vi.mock('@/hooks/use-host-bridge', () => ({
  useHostBridge: () => ({
    events: { emit: emitMock },
  }),
}))

vi.mock('@/hooks/use-timer-settings', () => ({
  useTimerSettings: (
    selector?: (s: {
      setSelectedWorkspaceId: typeof setSelectedWorkspaceIdMock
    }) => unknown,
  ) => {
    const state = {
      setSelectedWorkspaceId: setSelectedWorkspaceIdMock,
    }
    return selector ? selector(state) : state
  },
}))

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="current-path">{location.pathname}</div>
}

function renderSwitcher(
  initialPath = '/workspaces/ws-1/watch',
  onNewWorkspaceClick = vi.fn(),
) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <WorkspaceSwitcher onNewWorkspaceClick={onNewWorkspaceClick} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

describe('WorkspaceSwitcher', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    global.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    window.HTMLElement.prototype.scrollIntoView = vi.fn()
  })

  it('shows current workspace and requires confirmation before switching to another workspace', () => {
    renderSwitcher('/workspaces/ws-1/watch')

    const trigger = screen.getByTestId('workspace-switcher-trigger')
    expect(trigger).toHaveTextContent('Atak')

    fireEvent.click(trigger)
    expect(
      screen.getByTestId('workspace-switcher-item-ws-1'),
    ).toBeInTheDocument()
    expect(
      screen.getByTestId('workspace-switcher-item-ws-2'),
    ).toBeInTheDocument()
    expect(
      screen.queryByTestId('workspace-switcher-item-ws-draft'),
    ).not.toBeInTheDocument()

    // Seleciona outro workspace -> abre confirmação sem navegar ainda
    fireEvent.click(screen.getByTestId('workspace-switcher-item-ws-2'))
    expect(
      screen.getByTestId('workspace-switch-confirm-dialog'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/workspaces/ws-1/watch',
    )

    // Cancela -> permanece no mesmo workspace
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/workspaces/ws-1/watch',
    )
    expect(emitMock).not.toHaveBeenCalled()

    // Abre novamente e confirma -> troca preservando subrota
    fireEvent.click(trigger)
    fireEvent.click(screen.getByTestId('workspace-switcher-item-ws-2'))
    fireEvent.click(screen.getByTestId('workspace-switch-confirm-btn'))

    expect(setSelectedWorkspaceIdMock).toHaveBeenCalledWith('ws-2')
    expect(emitMock).toHaveBeenCalledWith('workspace:switched', {
      workspaceId: 'ws-2',
    })
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/workspaces/ws-2/watch',
    )
  })

  it('opens new workspace callback from popover footer', () => {
    const onNew = vi.fn()
    renderSwitcher('/workspaces/ws-1/watch', onNew)

    fireEvent.click(screen.getByTestId('workspace-switcher-trigger'))
    fireEvent.click(screen.getByTestId('workspace-switcher-new-btn'))

    expect(onNew).toHaveBeenCalledTimes(1)
  })
})
