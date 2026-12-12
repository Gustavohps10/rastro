// ─────────────────────────────────────────────
// useActiveTimer.ts
// Bridges the global store ↔ timer engine
// Drives re-renders at ~60fps only when running
// ─────────────────────────────────────────────
'use client'

import { timerState } from '@rastrokit/application/local-runtime'
import { useEffect, useRef, useState } from 'react'

import { useTimeEntryStore } from '@/stores/timeEntryStore'

/**
 * Returns the current timer projection for the active time entry.
 * Drives re-renders via requestAnimationFrame only when the
 * timer is running, preventing wasted cycles while paused.
 */
export function useActiveTimerState() {
  const active = useTimeEntryStore((s) => s.active)
  const [, setTick] = useState(0)
  const rafRef = useRef<number>(0)

  const isRunning = active?.timeStatus === 'running'

  useEffect(() => {
    if (!isRunning) return

    const loop = () => {
      setTick((t) => t + 1)
      rafRef.current = requestAnimationFrame(loop)
    }

    rafRef.current = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(rafRef.current)
  }, [isRunning])

  if (!active) return null
  return timerState(active)
}

export function useActiveTimer(): number {
  const timer = useActiveTimerState()
  if (!timer) return 0
  if (timer.mode === 'countdown') return timer.elapsedSeconds
  return timer.currentSeconds
}
