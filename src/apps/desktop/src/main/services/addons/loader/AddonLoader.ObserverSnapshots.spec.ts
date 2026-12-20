import type { AddonObserverSnapshot } from '@rastrokit/application'
import { AppError, Either } from '@rastrokit/shared/helpers'
import { describe, expect, it, vi } from 'vitest'

import { unavailableCore } from '../core/addon-core-test-fixture'
import { createLoader } from './capabilities/AddonLoader.Capabilities.fixture'

vi.mock('electron', () => ({
  app: { getPath: () => '', getVersion: () => '0.22.0' },
  BrowserWindow: { getAllWindows: () => [] },
}))

describe('AddonLoader observer snapshots', () => {
  it('runs multiple observerSnapshotProviders concurrently instead of awaiting sequentially', async () => {
    const loader = createLoader(() => ({
      ...unavailableCore,
      workspaces: {
        ...unavailableCore.workspaces,
        get: async () =>
          Either.success({ id: 'ws-1', name: 'Ws', status: 'configured' }),
      },
    }))

    const events: string[] = []
    let releaseFirst!: () => void
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve
    })

    await loader.activateAddon('addon-slow', {
      activate: (ctx) => {
        ctx.contributions.settings.register([], {
          observerSnapshotProvider: async (): Promise<
            Either<AppError, AddonObserverSnapshot>
          > => {
            events.push('slow:start')
            await firstGate
            events.push('slow:end')
            return Either.success({
              status: 'active',
              statusLabel: 'Slow',
              items: [],
            })
          },
        })
      },
      deactivate: () => {},
    })

    await loader.activateAddon('addon-fast', {
      activate: (ctx) => {
        ctx.contributions.settings.register([], {
          observerSnapshotProvider: async (): Promise<
            Either<AppError, AddonObserverSnapshot>
          > => {
            events.push('fast:done')
            return Either.success({
              status: 'idle',
              statusLabel: 'Fast',
              items: [],
            })
          },
        })
      },
      deactivate: () => {},
    })

    const promise = loader.getObserverSnapshots('ws-1')
    // Yield microtasks so concurrent invocation starts both providers
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    const fastRanWhileSlowBlocked = events.includes('fast:done')
    releaseFirst()
    const res = await promise

    expect(res.isSuccess()).toBe(true)
    expect(fastRanWhileSlowBlocked).toBe(true)
    if (res.isSuccess()) {
      expect(res.success.map((s) => s.addonId)).toEqual([
        'addon-slow',
        'addon-fast',
      ])
    }
  })

  it('adversarial: isolates throwing or failing provider without blocking others and coalesces concurrent calls', async () => {
    const loader = createLoader(() => ({
      ...unavailableCore,
      workspaces: {
        ...unavailableCore.workspaces,
        get: async () =>
          Either.success({ id: 'ws-2', name: 'Ws2', status: 'configured' }),
      },
    }))

    const okProvider = vi.fn(
      async (): Promise<Either<AppError, AddonObserverSnapshot>> =>
        Either.success({
          status: 'active',
          statusLabel: 'OK',
          items: [],
        }),
    )

    await loader.activateAddon('addon-throws', {
      activate: (ctx) => {
        ctx.contributions.settings.register([], {
          observerSnapshotProvider: async () => {
            throw new Error('BOOM')
          },
        })
      },
      deactivate: () => {},
    })

    await loader.activateAddon('addon-fails', {
      activate: (ctx) => {
        ctx.contributions.settings.register([], {
          observerSnapshotProvider: async () =>
            Either.failure(AppError.Unauthorized('NO_AUTH')),
        })
      },
      deactivate: () => {},
    })

    await loader.activateAddon('addon-ok', {
      activate: (ctx) => {
        ctx.contributions.settings.register([], {
          observerSnapshotProvider: okProvider,
        })
      },
      deactivate: () => {},
    })

    const [r1, r2] = await Promise.all([
      loader.getObserverSnapshots('ws-2'),
      loader.getObserverSnapshots('ws-2'),
    ])

    expect(r1.isSuccess() && r2.isSuccess()).toBe(true)
    expect(okProvider).toHaveBeenCalledTimes(1)
    if (r1.isSuccess()) {
      expect(
        r1.success.map((s) => ({ id: s.addonId, status: s.status })),
      ).toEqual([
        { id: 'addon-throws', status: 'error' },
        { id: 'addon-ok', status: 'active' },
      ])
    }
  })
})
