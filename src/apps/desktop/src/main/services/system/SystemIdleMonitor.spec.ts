import type { ISystemEventEmitter } from '@rastrokit/shared/transport'
import { describe, expect, it, vi } from 'vitest'

import { type ISystemIdleProbe, SystemIdleMonitor } from './SystemIdleMonitor'

function createMockEmitter(): ISystemEventEmitter {
  return {
    emit: vi.fn(),
  }
}

describe('SystemIdleMonitor', () => {
  it('emits system:idle once when crossing threshold and system:active on return', () => {
    let currentMs = 1_000_000
    let idleSeconds = 0
    const probe: ISystemIdleProbe = {
      getIdleSeconds: () => idleSeconds,
      subscribePowerEvents: () => () => {},
    }
    const emitter = createMockEmitter()
    const monitor = new SystemIdleMonitor(probe, emitter, () => currentMs, {
      idleThresholdSeconds: 300,
      pollIntervalMs: 15_000,
    })

    monitor.evaluate()
    expect(emitter.emit).not.toHaveBeenCalled()

    idleSeconds = 300
    currentMs += 300_000
    monitor.evaluate()
    expect(emitter.emit).toHaveBeenCalledTimes(1)
    expect(emitter.emit).toHaveBeenCalledWith('system:idle', {
      idleMinutes: 5,
    })

    // Repeated evaluations while still idle must not emit duplicate events
    idleSeconds = 420
    currentMs += 120_000
    monitor.evaluate()
    expect(emitter.emit).toHaveBeenCalledTimes(1)

    // Returning to activity emits system:active with total idle duration
    idleSeconds = 0
    currentMs += 60_000
    monitor.evaluate()
    expect(emitter.emit).toHaveBeenCalledTimes(2)
    expect(emitter.emit).toHaveBeenLastCalledWith('system:active', {
      idleMinutes: 8,
    })
  })

  it('transitions immediately on power suspend/lock-screen signals', () => {
    let currentMs = 5_000_000
    let handlers: {
      onIdleSignal: () => void
      onActiveSignal: () => void
    } | null = null
    const unsubscribe = vi.fn()
    const probe: ISystemIdleProbe = {
      getIdleSeconds: () => 0,
      subscribePowerEvents: (h) => {
        handlers = h
        return unsubscribe
      },
    }
    const emitter = createMockEmitter()
    const monitor = new SystemIdleMonitor(probe, emitter, () => currentMs, {
      idleThresholdSeconds: 300,
      pollIntervalMs: 60_000,
    })

    monitor.start()
    expect(handlers).not.toBeNull()

    handlers!.onIdleSignal()
    expect(emitter.emit).toHaveBeenCalledWith('system:idle', {
      idleMinutes: 1,
    })

    currentMs += 10 * 60_000
    handlers!.onActiveSignal()
    expect(emitter.emit).toHaveBeenLastCalledWith('system:active', {
      idleMinutes: 10,
    })

    monitor.dispose()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })
})
