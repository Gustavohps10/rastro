import { fireEvent, render } from '@testing-library/react'
import React, { useState } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  getPerfTelemetrySummary,
  installPerfTelemetry,
  PerfProfiler,
  recordPerfRoute,
  resetPerfTelemetry,
} from './perf-telemetry'

describe('PerfProfiler and native perf telemetry', () => {
  beforeEach(() => {
    resetPerfTelemetry()
  })

  it('records zero overhead commits when disabled', () => {
    installPerfTelemetry(false)

    render(
      <PerfProfiler id="TimeEntries">
        <div>content</div>
      </PerfProfiler>,
    )

    recordPerfRoute('/workspaces/ws-1/time-entries')

    const summary = getPerfTelemetrySummary()
    expect(summary.enabled).toBe(false)
    expect(summary.byProfilerId).toEqual({})
    expect(summary.routes).toHaveLength(0)
    expect(window.__RASTRO_PERF__?.isEnabled()).toBe(false)
  })

  it('aggregates mounts, updates, routes, and exposes window.__RASTRO_PERF__ when enabled', () => {
    installPerfTelemetry(true)

    function Sample() {
      const [count, setCount] = useState(0)
      return (
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          {count}
        </button>
      )
    }

    const { getByRole } = render(
      <PerfProfiler id="TimeEntries">
        <Sample />
      </PerfProfiler>,
    )

    recordPerfRoute('/workspaces/ws-1/time-entries')
    fireEvent.click(getByRole('button'))

    const summary = window.__RASTRO_PERF__?.summary()
    expect(summary?.enabled).toBe(true)
    expect(summary?.byProfilerId['TimeEntries']?.mounts).toBe(1)
    expect(summary?.byProfilerId['TimeEntries']?.updates).toBe(1)
    expect(summary?.routes).toHaveLength(1)
    expect(summary?.routes[0]?.path).toBe('/workspaces/ws-1/time-entries')
  })
})
