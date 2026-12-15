import { describe, expect, it } from 'vitest'

import {
  clusterVisualItemsForRange,
  computeUntrackedGaps,
  formatDuration,
  groupAddonItemsByLane,
  resolveEntryLabel,
  resolveTimelineEntryTiming,
} from './monitoring-utils'

describe('Monitoring timeline utils', () => {
  describe('formatDuration', () => {
    it('formats durations under 1 minute with exact seconds instead of <1m', () => {
      expect(formatDuration(50)).toBe('50s')
      expect(formatDuration(20)).toBe('20s')
      expect(formatDuration(1)).toBe('1s')
      expect(formatDuration(0)).toBe('0m')
      expect(formatDuration(120)).toBe('2m')
      expect(formatDuration(5400)).toBe('1h 30m')
    })
  })
  describe('resolveEntryLabel', () => {
    it('does NOT label a finished entry without task/comment as "Entrada de Tempo em andamento"', () => {
      expect(resolveEntryLabel('', '', '', 'finished')).toBe(
        'Entrada de Tempo sem tarefa',
      )
      expect(resolveEntryLabel(null, undefined, '', undefined)).toBe(
        'Entrada de Tempo sem tarefa',
      )
    })

    it('labels a paused entry without task/comment as "Entrada de Tempo pausado"', () => {
      expect(resolveEntryLabel('', '', '', 'paused')).toBe(
        'Entrada de Tempo pausado',
      )
    })

    it('labels a running entry without task/comment as "Entrada de Tempo em andamento"', () => {
      expect(resolveEntryLabel('', '', '', 'running')).toBe(
        'Entrada de Tempo em andamento',
      )
    })

    it('prefers comment, then task title, then taskId over status fallback', () => {
      expect(resolveEntryLabel('Revisão PR', 'Task A', '412', 'finished')).toBe(
        'Revisão PR',
      )
      expect(resolveEntryLabel('   ', 'Task A', '412', 'finished')).toBe(
        'Task A',
      )
      expect(resolveEntryLabel('', '', '412', 'finished')).toBe('#412')
    })
  })

  describe('resolveTimelineEntryTiming', () => {
    const startIso = '2026-11-30T13:00:00.000Z'
    const startMs = new Date(startIso).getTime()
    const nowMs = new Date('2026-11-30T15:00:00.000Z').getTime()

    it('computes live duration up to nowMs only when timeStatus is running', () => {
      const timing = resolveTimelineEntryTiming({
        startDate: startIso,
        endDate: undefined,
        timeSpentHours: 0,
        timeStatus: 'running',
        nowMs,
      })

      expect(timing.isRunning).toBe(true)
      expect(timing.endMs).toBe(nowMs)
      expect(timing.durationSeconds).toBe(7200)
    })

    it('does NOT stretch a paused or stopped entry to nowMs', () => {
      const paused = resolveTimelineEntryTiming({
        startDate: startIso,
        endDate: undefined,
        timeSpentHours: 0.5,
        timeStatus: 'paused',
        nowMs,
      })

      expect(paused.isRunning).toBe(false)
      expect(paused.durationSeconds).toBe(1800)
      expect(paused.endMs).toBe(startMs + 1800 * 1000)

      const finished = resolveTimelineEntryTiming({
        startDate: startIso,
        endDate: '2026-11-30T13:45:00.000Z',
        timeSpentHours: 0.75,
        timeStatus: 'finished',
        nowMs,
      })

      expect(finished.isRunning).toBe(false)
      expect(finished.durationSeconds).toBe(2700)
      expect(finished.endMs).toBe(
        new Date('2026-11-30T13:45:00.000Z').getTime(),
      )
    })
  })

  describe('computeUntrackedGaps', () => {
    it('detects untracked observed windows >= 5 minutes', () => {
      const gaps = computeUntrackedGaps(
        [{ start: 0, end: 60 * 60_000 }],
        [{ start: 0, end: 30 * 60_000 }],
      )

      expect(gaps).toEqual([{ start: 30 * 60_000, end: 60 * 60_000 }])
    })
  })

  describe('groupAddonItemsByLane', () => {
    it('shares one lane by event type and preserves each occurrence', () => {
      const timestamp = '2026-11-30T10:00:00.000Z'
      const change = {
        itemId: 'change-1',
        title: 'Mudou o status da tarefa #42',
        startedAt: timestamp,
        endedAt: timestamp,
        durationSeconds: 0,
        availableActions: [],
        subtitle: 'Tarefa #42 (Em revisão)',
        eventGroup: { id: 'status', label: 'Mudanças de status' },
      }
      const lanes = groupAddonItemsByLane('provider', 'observed-sky', 'Addon', [
        change,
        {
          ...change,
          itemId: 'change-2',
          subtitle: 'Tarefa #42 (Fechada)',
        },
        {
          ...change,
          itemId: 'comment-1',
          title: 'Comentou na tarefa #43',
          eventGroup: { id: 'comment', label: 'Comentários' },
        },
      ])

      expect(lanes.map((lane) => lane.label)).toEqual([
        'Mudanças de status',
        'Comentários',
      ])
      const statusLane = lanes.find(
        (lane) => lane.label === 'Mudanças de status',
      )
      expect(statusLane?.focusCount).toBe(2)
      expect(statusLane?.items.map((item) => item.rawObserved?.itemId)).toEqual(
        ['change-1', 'change-2'],
      )
      if (statusLane === undefined) return
      const start = Date.parse(timestamp)
      const blocks = clusterVisualItemsForRange(
        statusLane.items,
        { start, end: start + 60 * 60_000 },
        (value) => value / 60_000,
      )
      expect(blocks).toHaveLength(1)
      const [cluster] = blocks
      expect(cluster?.sessionBreakdown?.map((entry) => entry.subtitle)).toEqual(
        ['Tarefa #42 (Em revisão)', 'Tarefa #42 (Fechada)'],
      )
    })

    it('groups blocks by app/window lane so 30m VS + 10m Chrome + 20m VS produces 2 lanes', () => {
      const lanes = groupAddonItemsByLane(
        'window-watcher',
        'observed-sky',
        'Window Watcher',
        [
          {
            itemId: '1',
            title: 'devenv — Atak.Backend',
            subtitle: 'Capturado (30 min)',
            iconUrl: 'data:image/png;base64,VS',
            startedAt: '2026-11-30T10:00:00.000Z',
            endedAt: '2026-11-30T10:30:00.000Z',
            durationSeconds: 1800,
            availableActions: [],
          },
          {
            itemId: '2',
            title: 'chrome — GitHub PR #42',
            subtitle: 'Capturado (10 min)',
            iconUrl: 'data:image/png;base64,CHROME',
            startedAt: '2026-11-30T10:30:00.000Z',
            endedAt: '2026-11-30T10:40:00.000Z',
            durationSeconds: 600,
            availableActions: [],
          },
          {
            itemId: '3',
            title: 'devenv — Program.cs',
            subtitle: 'Capturado (20 min)',
            iconUrl: 'data:image/png;base64,VS',
            startedAt: '2026-11-30T10:40:00.000Z',
            endedAt: '2026-11-30T11:00:00.000Z',
            durationSeconds: 1200,
            availableActions: [],
          },
        ],
      )

      expect(lanes).toHaveLength(2)
      expect(lanes[0]?.label).toBe('devenv')
      expect(lanes[0]?.totalSeconds).toBe(3000)
      expect(lanes[0]?.focusCount).toBe(2)
      // 10m gap between 10:30 and 10:40 (> 5m session threshold) -> 2 separate sessions
      expect(lanes[0]?.items).toHaveLength(2)
      expect(lanes[0]?.items[0]?.title).toBe('Atak.Backend')
      expect(lanes[0]?.items[1]?.title).toBe('Program.cs')
      expect(lanes[0]?.iconUrl).toBe('data:image/png;base64,VS')

      expect(lanes[1]?.label).toBe('chrome')
      expect(lanes[1]?.totalSeconds).toBe(600)
      expect(lanes[1]?.items).toHaveLength(1)
      expect(lanes[1]?.items[0]?.title).toBe('GitHub PR #42')
    })

    it('coalesces dense consecutive switches into a single clean session with per-title breakdown', () => {
      const lanes = groupAddonItemsByLane(
        'window-watcher',
        'observed-sky',
        'Window Watcher',
        [
          {
            itemId: '1',
            title: 'Code — monitoring.tsx',
            subtitle: 'Capturado',
            startedAt: '2026-11-30T10:00:00.000Z',
            endedAt: '2026-11-30T10:15:00.000Z',
            durationSeconds: 900,
            availableActions: [],
          },
          {
            itemId: '2',
            title: 'Code — AddonLoader.ts',
            subtitle: 'Capturado',
            startedAt: '2026-11-30T10:15:00.000Z',
            endedAt: '2026-11-30T10:25:00.000Z',
            durationSeconds: 600,
            availableActions: [],
          },
          {
            itemId: '3',
            title: 'Code — monitoring.tsx',
            subtitle: 'Capturado',
            startedAt: '2026-11-30T10:26:00.000Z',
            endedAt: '2026-11-30T10:41:00.000Z',
            durationSeconds: 900,
            availableActions: [],
          },
        ],
      )

      expect(lanes).toHaveLength(1)
      expect(lanes[0]?.items).toHaveLength(1)
      const session = lanes[0]?.items[0]
      expect(session?.focusCount).toBe(3)
      expect(session?.durationSeconds).toBe(2400)
      expect(session?.title).toBe('monitoring.tsx · +1 aba')
      expect(session?.sessionBreakdown).toHaveLength(2)
      expect(session?.sessionBreakdown?.[0]?.title).toBe('monitoring.tsx')
      expect(session?.sessionBreakdown?.[0]?.focusCount).toBe(2)
      expect(session?.sessionBreakdown?.[0]?.totalSeconds).toBe(1800)
      expect(session?.sessionBreakdown?.[1]?.title).toBe('AddonLoader.ts')
      expect(session?.sessionBreakdown?.[1]?.focusCount).toBe(1)
      expect(session?.sessionBreakdown?.[1]?.totalSeconds).toBe(600)
    })
  })

  describe('clusterVisualItemsForRange', () => {
    const baseMs = new Date('2026-11-30T17:40:00.000Z').getTime()
    const range12h = {
      start: new Date('2026-11-30T08:00:00.000Z').getTime(),
      end: new Date('2026-11-30T20:00:00.000Z').getTime(),
    }

    const sameTitleItems = [
      {
        id: 'b1',
        rowId: 'lane-chrome',
        span: { start: baseMs, end: baseMs + 20_000 },
        variant: 'observed-sky' as const,
        title: 'GitHub PR #42',
        sourceName: 'Window Watcher · chrome',
        durationSeconds: 20,
      },
      {
        id: 'b2',
        rowId: 'lane-chrome',
        span: { start: baseMs + 25_000, end: baseMs + 50_000 },
        variant: 'observed-sky' as const,
        title: 'GitHub PR #42',
        sourceName: 'Window Watcher · chrome',
        durationSeconds: 25,
      },
    ]

    const differentTitleItems = [
      {
        id: 'd1',
        rowId: 'lane-chrome',
        span: { start: baseMs, end: baseMs + 20_000 },
        variant: 'observed-sky' as const,
        title: 'GitHub PR #42',
        sourceName: 'Window Watcher · chrome',
        durationSeconds: 20,
      },
      {
        id: 'd2',
        rowId: 'lane-chrome',
        span: { start: baseMs + 25_000, end: baseMs + 50_000 },
        variant: 'observed-sky' as const,
        title: 'Figma Redesign',
        sourceName: 'Window Watcher · chrome',
        durationSeconds: 25,
      },
      {
        id: 'd3',
        rowId: 'lane-chrome',
        span: { start: baseMs + 55_000, end: baseMs + 80_000 },
        variant: 'observed-sky' as const,
        title: 'Docs',
        sourceName: 'Window Watcher · chrome',
        durationSeconds: 25,
      },
    ]

    it('merges visually colliding blocks ONLY when they have the exact same title', () => {
      // 900px across 12h => ~0.0208 px/sec
      const valueToPixels = (ms: number) =>
        (ms / (range12h.end - range12h.start)) * 900

      const clusteredSame = clusterVisualItemsForRange(
        sameTitleItems,
        range12h,
        valueToPixels,
      )
      expect(clusteredSame).toHaveLength(1)
      expect(clusteredSame[0]?.title).toBe('GitHub PR #42')
      expect(clusteredSame[0]?.clusteredItems).toHaveLength(2)
      expect(clusteredSame[0]?.durationSeconds).toBe(45)

      const keptSeparate = clusterVisualItemsForRange(
        differentTitleItems,
        range12h,
        valueToPixels,
      )
      expect(keptSeparate).toHaveLength(3)
      expect(keptSeparate[0]?.clusteredItems).toBeUndefined()
      expect(keptSeparate[1]?.clusteredItems).toBeUndefined()
      expect(keptSeparate[2]?.clusteredItems).toBeUndefined()
    })

    it('keeps same-title blocks separate when zoomed in enough that they do not collide', () => {
      const range2m = { start: baseMs - 10_000, end: baseMs + 110_000 }
      const valueToPixels = (ms: number) =>
        (ms / (range2m.end - range2m.start)) * 900

      const separated = clusterVisualItemsForRange(
        sameTitleItems,
        range2m,
        valueToPixels,
      )

      expect(separated).toHaveLength(2)
      expect(separated[0]?.clusteredItems).toBeUndefined()
    })
  })
})
