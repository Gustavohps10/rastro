import React, {
  Profiler,
  type ProfilerOnRenderCallback,
  useEffect,
} from 'react'

export interface PerfCommitSample {
  readonly id: string
  readonly phase: 'mount' | 'update' | 'nested-update'
  readonly actualDuration: number
  readonly baseDuration: number
  readonly startTime: number
  readonly commitTime: number
  readonly timestamp: number
}

export interface PerfLongTaskSample {
  readonly name: string
  readonly startTime: number
  readonly duration: number
  readonly timestamp: number
}

export interface PerfRouteSample {
  readonly path: string
  readonly timestamp: number
}

export interface PerfProfilerAggregate {
  readonly mounts: number
  readonly updates: number
  readonly totalActualMs: number
  readonly maxActualMs: number
  readonly avgActualMs: number
}

export interface PerfTelemetrySummary {
  readonly enabled: boolean
  readonly byProfilerId: Record<string, PerfProfilerAggregate>
  readonly longTasksCount: number
  readonly maxLongTaskMs: number
  readonly longTasks: readonly PerfLongTaskSample[]
  readonly recentCommits: readonly PerfCommitSample[]
  readonly routes: readonly PerfRouteSample[]
}

export interface RastroPerfBridge {
  isEnabled: () => boolean
  setEnabled: (enabled: boolean) => void
  recordRoute: (path: string) => void
  summary: () => PerfTelemetrySummary
  reset: () => void
}

declare global {
  interface Window {
    __RASTRO_PERF__?: RastroPerfBridge
    __RASTRO_PERF_ENABLED__?: boolean
  }
}

const MAX_COMMIT_SAMPLES = 200
const MAX_LONG_TASK_SAMPLES = 100
const MAX_ROUTE_SAMPLES = 100

const commitSamples: PerfCommitSample[] = []
const longTaskSamples: PerfLongTaskSample[] = []
const routeSamples: PerfRouteSample[] = []
let telemetryEnabled = false
let observersInstalled = false

function pushBounded<T>(list: T[], item: T, max: number): void {
  list.push(item)

  if (list.length > max) {
    list.shift()
  }
}

function roundMs(value: number): number {
  return Math.round(value * 100) / 100
}

export function isPerfTelemetryEnabled(): boolean {
  if (
    typeof window !== 'undefined' &&
    window.__RASTRO_PERF_ENABLED__ === true
  ) {
    return true
  }

  return telemetryEnabled
}

export function setPerfTelemetryEnabled(enabled: boolean): void {
  telemetryEnabled = enabled

  if (typeof window !== 'undefined') {
    window.__RASTRO_PERF_ENABLED__ = enabled
  }
}

export function recordPerfCommit(
  id: string,
  phase: 'mount' | 'update' | 'nested-update',
  actualDuration: number,
  baseDuration: number,
  startTime: number,
  commitTime: number,
): void {
  if (!isPerfTelemetryEnabled()) return

  pushBounded(
    commitSamples,
    {
      id,
      phase,
      actualDuration: roundMs(actualDuration),
      baseDuration: roundMs(baseDuration),
      startTime: roundMs(startTime),
      commitTime: roundMs(commitTime),
      timestamp: Date.now(),
    },
    MAX_COMMIT_SAMPLES,
  )

  if (
    typeof performance !== 'undefined' &&
    typeof performance.mark === 'function'
  ) {
    performance.mark(`rastro:react:${id}:${phase}`)
  }
}

export function recordPerfRoute(path: string): void {
  if (!isPerfTelemetryEnabled()) return

  pushBounded(
    routeSamples,
    {
      path,
      timestamp: Date.now(),
    },
    MAX_ROUTE_SAMPLES,
  )

  if (
    typeof performance !== 'undefined' &&
    typeof performance.mark === 'function'
  ) {
    performance.mark(`rastro:route:${path}`)
  }
}

export function getPerfTelemetrySummary(): PerfTelemetrySummary {
  const grouped: Record<
    string,
    {
      mounts: number
      updates: number
      totalActualMs: number
      maxActualMs: number
    }
  > = {}

  for (const sample of commitSamples) {
    const existing = grouped[sample.id]
    if (!existing) {
      grouped[sample.id] = {
        mounts: sample.phase === 'mount' ? 1 : 0,
        updates: sample.phase === 'mount' ? 0 : 1,
        totalActualMs: sample.actualDuration,
        maxActualMs: sample.actualDuration,
      }
      continue
    }

    if (sample.phase === 'mount') {
      existing.mounts += 1
    }

    if (sample.phase !== 'mount') {
      existing.updates += 1
    }

    existing.totalActualMs += sample.actualDuration
    if (sample.actualDuration > existing.maxActualMs) {
      existing.maxActualMs = sample.actualDuration
    }
  }

  const byProfilerId: Record<string, PerfProfilerAggregate> = {}
  for (const [id, stats] of Object.entries(grouped)) {
    const totalCommits = stats.mounts + stats.updates
    byProfilerId[id] = {
      mounts: stats.mounts,
      updates: stats.updates,
      totalActualMs: roundMs(stats.totalActualMs),
      maxActualMs: roundMs(stats.maxActualMs),
      avgActualMs:
        totalCommits > 0 ? roundMs(stats.totalActualMs / totalCommits) : 0,
    }
  }

  let maxLongTaskMs = 0
  for (const task of longTaskSamples) {
    if (task.duration > maxLongTaskMs) {
      maxLongTaskMs = task.duration
    }
  }

  return {
    enabled: isPerfTelemetryEnabled(),
    byProfilerId,
    longTasksCount: longTaskSamples.length,
    maxLongTaskMs: roundMs(maxLongTaskMs),
    longTasks: [...longTaskSamples],
    recentCommits: [...commitSamples],
    routes: [...routeSamples],
  }
}

export function resetPerfTelemetry(): void {
  commitSamples.length = 0
  longTaskSamples.length = 0
  routeSamples.length = 0
}

export function installPerfTelemetry(enabled: boolean): void {
  setPerfTelemetryEnabled(enabled)

  if (typeof window === 'undefined') return

  if (!window.__RASTRO_PERF__) {
    window.__RASTRO_PERF__ = {
      isEnabled: isPerfTelemetryEnabled,
      setEnabled: setPerfTelemetryEnabled,
      recordRoute: recordPerfRoute,
      summary: getPerfTelemetrySummary,
      reset: resetPerfTelemetry,
    }
  }

  if (!enabled || observersInstalled) return
  if (typeof PerformanceObserver !== 'function') return

  const supported = PerformanceObserver.supportedEntryTypes
  if (!Array.isArray(supported) || !supported.includes('longtask')) return

  observersInstalled = true
  const observer = new PerformanceObserver((list) => {
    if (!isPerfTelemetryEnabled()) return

    for (const entry of list.getEntries()) {
      pushBounded(
        longTaskSamples,
        {
          name: entry.name,
          startTime: roundMs(entry.startTime),
          duration: roundMs(entry.duration),
          timestamp: Date.now(),
        },
        MAX_LONG_TASK_SAMPLES,
      )
    }
  })

  observer.observe({ entryTypes: ['longtask'] })
}

const handleProfilerRender: ProfilerOnRenderCallback = (
  id,
  phase,
  actualDuration,
  baseDuration,
  startTime,
  commitTime,
) => {
  recordPerfCommit(
    id,
    phase,
    actualDuration,
    baseDuration,
    startTime,
    commitTime,
  )
}

export function PerfProfiler({
  id,
  children,
}: {
  id: string
  children: React.ReactNode
}) {
  if (!isPerfTelemetryEnabled()) {
    return <>{children}</>
  }

  return (
    <Profiler id={id} onRender={handleProfilerRender}>
      {children}
    </Profiler>
  )
}

export function usePerfRouteTracker(pathname: string): void {
  useEffect(() => {
    recordPerfRoute(pathname)
  }, [pathname])
}
