import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { TooltipProvider } from '@/components/ui/tooltip'
import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

import { SyncStatusCell } from './sync-status-cell'

function makeRow(overrides: Partial<SuggestionRow> = {}): SuggestionRow {
  return {
    id: 'entry-1',
    workspaceId: 'ws-1',
    startDate: '2026-12-15T15:00:00.000Z',
    endDate: '2026-12-15T16:00:00.000Z',
    duration: 3600,
    pauseSeconds: 0,
    timeStatus: 'finished',
    syncStatus: 'error',
    syncError: 'Falha temporária no servidor',
    connectionInstanceId: 'conn-1',
    comments: 'Teste',
    isSuggestion: false,
    _deleted: false,
    createdAt: '2026-12-15T15:00:00.000Z',
    updatedAt: '2026-12-15T15:00:00.000Z',
    task: { id: '76589' },
    activity: { id: '14' },
    ...overrides,
  } as SuggestionRow
}

describe('SyncStatusCell', () => {
  it('renders ghost resync button for sync errors and calls onRetrySync without bubbling', async () => {
    const onRetrySync = vi.fn().mockResolvedValue(undefined)
    const onParentClick = vi.fn()

    render(
      <TooltipProvider>
        <div onClick={onParentClick}>
          <SyncStatusCell
            original={makeRow({ syncStatus: 'error' })}
            isGroupMaster={false}
            onRetrySync={onRetrySync}
          />
        </div>
      </TooltipProvider>,
    )

    expect(screen.getByTestId('sync-status-error')).toBeInTheDocument()

    const retryButton = screen.getByTestId('sync-status-retry-button')
    fireEvent.click(retryButton)

    await waitFor(() => {
      expect(onRetrySync).toHaveBeenCalledTimes(1)
      expect(onRetrySync).toHaveBeenCalledWith('entry-1')
    })

    expect(onParentClick).not.toHaveBeenCalled()
  })

  it('explains a permission refusal instead of showing the raw error key', async () => {
    global.ResizeObserver = class ResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }

    render(
      <TooltipProvider delayDuration={0}>
        <SyncStatusCell
          original={makeRow({
            syncError: 'TIME_ENTRY_PERMISSION_DENIED',
            syncFailure: {
              statusCode: 403,
              messageKey: 'TIME_ENTRY_PERMISSION_DENIED',
            },
          })}
          isGroupMaster={false}
          onRetrySync={vi.fn()}
        />
      </TooltipProvider>,
    )

    const indicator = screen.getByTestId('sync-status-error')
    fireEvent.pointerMove(indicator)
    fireEvent.mouseEnter(indicator)
    fireEvent.focus(indicator)

    const explanations = await screen.findAllByText(
      /servidor remoto negou acesso/,
    )
    expect(explanations.length).toBeGreaterThan(0)
    expect(screen.queryByText('TIME_ENTRY_PERMISSION_DENIED')).toBeNull()
  })

  it('does not render resync button when entry is already synced', () => {
    render(
      <TooltipProvider>
        <SyncStatusCell
          original={makeRow({
            syncStatus: 'synced',
            syncError: undefined,
            lastPushedAt: '2026-12-15T18:00:00.000Z',
          })}
          isGroupMaster={false}
          onRetrySync={vi.fn()}
        />
      </TooltipProvider>,
    )

    const syncedPush = screen.getByTestId('sync-status-synced')
    expect(syncedPush).toBeInTheDocument()
    expect(syncedPush.parentElement?.className).toContain('gap-0')
    expect(
      screen.queryByTestId('sync-status-retry-button'),
    ).not.toBeInTheDocument()

    // Ao passar o mouse na seta de push sincronizada, ativa animateTransform
    expect(syncedPush.querySelector('animateTransform')).toBeNull()
    fireEvent.mouseEnter(syncedPush)
    expect(syncedPush.querySelector('animateTransform')).not.toBeNull()
  })

  it('animates push arrow when entry is pending_push', () => {
    render(
      <TooltipProvider>
        <SyncStatusCell
          original={makeRow({
            syncStatus: 'pending_push',
            syncError: undefined,
          })}
          isGroupMaster={false}
        />
      </TooltipProvider>,
    )

    const pendingPush = screen.getByTestId('sync-status-pending-push')
    expect(pendingPush.querySelector('animateTransform')).not.toBeNull()
  })
})
