import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type {
  AddonObserverTimelineItem,
  AddonObserverTimelineResponse,
} from '@rastrokit/application'
import type { AddonContext } from '@rastrokit/sdk'
import { type AppError, Either } from '@rastrokit/shared/helpers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { unavailableCore } from '../core/addon-core-test-fixture'
import { createLoader } from './capabilities/AddonLoader.Capabilities.fixture'

const electronState = vi.hoisted(() => ({ userData: '' }))

vi.mock('electron', () => ({
  app: { getPath: () => electronState.userData, getVersion: () => '0.20.0' },
  BrowserWindow: { getAllWindows: () => [] },
}))

describe('AddonLoader observer timeline', () => {
  beforeEach(async () => {
    electronState.userData = await mkdtemp(
      join(tmpdir(), 'rastro-observer-supersedes-'),
    )
  })

  afterEach(async () => {
    await rm(electronState.userData, { recursive: true, force: true })
  })

  it('excludes a cached live block as soon as an addon saves its replacement', async () => {
    const workspace = { id: 'ws', name: 'Teste', status: 'configured' } as const
    const loader = createLoader(() => ({
      ...unavailableCore,
      workspaces: {
        ...unavailableCore.workspaces,
        get: async () => Either.success(workspace),
      },
    }))
    const now = new Date()
    const date = [
      now.getFullYear(),
      String(now.getMonth() + 1).padStart(2, '0'),
      String(now.getDate()).padStart(2, '0'),
    ].join('-')
    const live: AddonObserverTimelineItem = {
      itemId: 'live-session',
      title: 'Sessão',
      startedAt: now.toISOString(),
      endedAt: now.toISOString(),
      durationSeconds: 45,
      availableActions: [],
      metadata: { isLive: true },
    }
    let context: AddonContext | undefined
    const provider = vi.fn(() =>
      Either.success<AddonObserverTimelineResponse, AppError>({
        items: [live],
      }),
    )
    await loader.activateAddon('test-observer', {
      activate: (addonContext) => {
        context = addonContext
        addonContext.contributions.settings.register([], {
          observerTimelineProvider: provider,
        })
      },
      deactivate: () => {},
    })
    if (!context) return expect.fail('Addon não foi ativado')

    const initial = await loader.getObserverTimeline(workspace.id, date)
    if (initial.isFailure()) return expect.fail(initial.failure.messageKey)
    expect(initial.success.tracks[0]?.items).toEqual([live])

    const saved: AddonObserverTimelineItem = {
      ...live,
      itemId: 'session',
      metadata: {},
      supersedesItemIds: ['live-session'],
    }
    const written = await context.core.observer.appendTimeline({
      workspaceId: workspace.id,
      date,
      items: [saved],
    })
    expect(written.isSuccess()).toBe(true)

    const local = await loader.getObserverTimeline(workspace.id, date, true)
    if (local.isFailure()) return expect.fail(local.failure.messageKey)
    expect(local.success.tracks[0]?.items).toEqual([saved])
    expect(local.success.tracks[0]?.totalSeconds).toBe(45)
    expect(provider).toHaveBeenCalledTimes(1)
  })

  it('skips redundant refreshes for non-live providers within the 10-minute TTL unless forceRefresh is true', async () => {
    vi.useFakeTimers()
    try {
      const baseTime = new Date('2026-12-18T14:00:00.000Z')
      vi.setSystemTime(baseTime)

      const workspace = {
        id: 'ws',
        name: 'Teste',
        status: 'configured',
      } as const
      const loader = createLoader(() => ({
        ...unavailableCore,
        workspaces: {
          ...unavailableCore.workspaces,
          get: async () => Either.success(workspace),
        },
      }))

      const today = [
        baseTime.getFullYear(),
        String(baseTime.getMonth() + 1).padStart(2, '0'),
        String(baseTime.getDate()).padStart(2, '0'),
      ].join('-')
      const pastDate = '2026-12-01'

      const entry: AddonObserverTimelineItem = {
        itemId: 'redmine-1',
        title: 'Nota #100',
        startedAt: baseTime.toISOString(),
        endedAt: baseTime.toISOString(),
        durationSeconds: 0,
        availableActions: [],
      }

      const provider = vi.fn(() =>
        Either.success<AddonObserverTimelineResponse, AppError>({
          items: [entry],
        }),
      )

      await loader.activateAddon('remote-observer', {
        activate: (addonContext) => {
          addonContext.contributions.settings.register([], {
            observerTimelineProvider: provider,
          })
        },
        deactivate: () => {},
      })

      await loader.getObserverTimeline(workspace.id, today)
      expect(provider).toHaveBeenCalledTimes(1)

      // Within 10-minute TTL: automatic refresh is skipped
      await vi.advanceTimersByTimeAsync(15_000)
      await loader.getObserverTimeline(workspace.id, today)
      expect(provider).toHaveBeenCalledTimes(1)

      // Manual forceRefresh bypasses TTL
      await loader.getObserverTimeline(
        workspace.id,
        today,
        false,
        undefined,
        true,
      )
      expect(provider).toHaveBeenCalledTimes(2)

      // Past dates refresh once automatically, then stay cached even after 10 minutes
      await loader.getObserverTimeline(workspace.id, pastDate)
      expect(provider).toHaveBeenCalledTimes(3)

      await vi.advanceTimersByTimeAsync(11 * 60_000)
      await loader.getObserverTimeline(workspace.id, pastDate)
      expect(provider).toHaveBeenCalledTimes(3)

      await loader.getObserverTimeline(
        workspace.id,
        pastDate,
        false,
        undefined,
        true,
      )
      expect(provider).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })
})
