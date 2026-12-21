'use client'

import type { AddonManifestViewModel } from '@rastrokit/shared/view-models'
import { useQuery } from '@tanstack/react-query'
import {
  addDays,
  endOfDay,
  format,
  isSameDay,
  startOfDay,
  subDays,
} from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  type OnRangeChanged,
  type Range,
  type Span,
  TimelineContext,
  useWheelStrategy,
} from 'dnd-timeline'
import {
  AlertTriangle,
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Eye,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { WorkspaceSubnav } from '@/components/workspace-subnav'
import { useWorkspace } from '@/contexts/WorkspaceContext'
import { useHostBridge } from '@/hooks'
import { cn } from '@/lib/utils'
import { useTimeEntriesData } from '@/pages/time-entries/hooks/use-time-entries-data'
import { useAddonSettingsDialogStore } from '@/stores/addonSettingsDialogStore'
import {
  type PendingTimeEntryDraft,
  usePendingTimeEntryDraftStore,
} from '@/stores/pendingTimeEntryDraftStore'

import { MonitoringDetailModal } from './components/monitoring-detail-modal'
import {
  type AddonTimelineGroup,
  MonitoringTimelineBoard,
} from './components/monitoring-timeline-board'
import { useObserverTimelineQuery } from './hooks/use-observer-timeline-query'
import {
  buildObservedOccurrence,
  clampRangeToDay,
  computeUntrackedGaps,
  formatDuration,
  groupAddonItemsByLane,
  type MonitoringSelection,
  type MonitoringTimelineItem,
  resolveAddonVariant,
  resolveEntryLabel,
  resolveTimelineEntryTiming,
  type ZoomPresetKey,
} from './monitoring-utils'

const SIDEBAR_WIDTH_PX = 168
const ZOOM_PRESETS: readonly ZoomPresetKey[] = ['1h', '3h', '6h', '12h', '24h']

function buildDayRange(date: Date, preset: ZoomPresetKey): Range {
  const base = startOfDay(date)
  const dayStart = base.getTime()
  const dayEnd = endOfDay(date).getTime()

  if (preset === '24h') {
    return {
      start: dayStart,
      end: dayEnd,
    }
  }

  if (preset === '1h' || preset === '3h') {
    const spanMs = preset === '1h' ? 60 * 60_000 : 3 * 60 * 60_000
    const anchorMs = isSameDay(date, new Date())
      ? Date.now()
      : new Date(base).setHours(12, 0, 0, 0)
    return clampRangeToDay(
      { start: anchorMs - spanMs * 0.75, end: anchorMs + spanMs * 0.25 },
      dayStart,
      dayEnd,
    )
  }

  if (preset === '6h') {
    const start = new Date(base)
    start.setHours(9, 0, 0, 0)
    const end = new Date(base)
    end.setHours(15, 0, 0, 0)
    return { start: start.getTime(), end: end.getTime() }
  }

  const start = new Date(base)
  start.setHours(8, 0, 0, 0)
  const end = new Date(base)
  end.setHours(20, 0, 0, 0)
  return { start: start.getTime(), end: end.getTime() }
}

export function Monitoring() {
  const navigate = useNavigate()
  const location = useLocation()
  const hostBridge = useHostBridge()
  const { workspace } = useWorkspace()
  const workspaceId = workspace?.id
  const openAddonSettingsDialog = useAddonSettingsDialogStore((s) => s.open)
  const setPendingTimeEntryDraft = usePendingTimeEntryDraftStore(
    (s) => s.setDraft,
  )

  const [selectedDate, setSelectedDate] = useState<Date>(() => new Date())
  const [zoomPreset, setZoomPreset] = useState<ZoomPresetKey>('12h')
  const [range, setRange] = useState<Range>(() =>
    buildDayRange(new Date(), '12h'),
  )
  const [nowMs, setNowMs] = useState<number>(() => Date.now())
  const [selected, setSelected] = useState<MonitoringSelection | null>(null)
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)

  const dateKey = useMemo(
    () => format(selectedDate, 'yyyy-MM-dd'),
    [selectedDate],
  )
  const dayFrom = useMemo(() => startOfDay(selectedDate), [selectedDate])
  const dayTo = useMemo(() => endOfDay(selectedDate), [selectedDate])
  const dayStartMs = dayFrom.getTime()
  const dayEndMs = dayTo.getTime()
  const isToday = useMemo(
    () => isSameDay(selectedDate, new Date(nowMs)),
    [selectedDate, nowMs],
  )

  useEffect(() => {
    setRange(buildDayRange(selectedDate, zoomPreset))
    setSelected(null)
    setSelectedItemId(null)
  }, [selectedDate, zoomPreset])

  useEffect(() => {
    if (!isToday) return

    const syncNow = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return
      }
      setNowMs(Date.now())
    }

    const intervalId = setInterval(syncNow, 15_000)

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', syncNow)
    }

    return () => {
      clearInterval(intervalId)
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', syncNow)
      }
    }
  }, [isToday])

  const { timeEntries } = useTimeEntriesData({
    ignoreUrlRange: true,
    from: dayFrom,
    to: dayTo,
  })

  const {
    data: timeline = null,
    isFetching: isLoading,
    refetch: fetchTimeline,
  } = useObserverTimelineQuery(workspaceId, dateKey, {
    isLive: isToday,
  })

  const { data: installedAddons = [] } = useQuery<AddonManifestViewModel[]>({
    queryKey: ['plugins', 'installed'],
    queryFn: async () => {
      if (!hostBridge.addons?.listInstalled) {
        return []
      }

      const response = await hostBridge.addons.listInstalled()
      if (!response || !response.isSuccess || !response.data) {
        return []
      }

      return response.data
    },
  })

  const installedAddonsById = useMemo(() => {
    const map = new Map<string, AddonManifestViewModel>()
    for (const addon of installedAddons) {
      map.set(addon.id, addon)
    }
    return map
  }, [installedAddons])

  const handleRangeChanged: OnRangeChanged = useCallback(
    (updateFn) => {
      setRange((prev) => clampRangeToDay(updateFn(prev), dayStartMs, dayEndMs))
    },
    [dayStartMs, dayEndMs],
  )

  const handleZoomStep = useCallback(
    (factor: number) => {
      setRange((prev) => {
        const center = (prev.start + prev.end) / 2
        const halfSpan = ((prev.end - prev.start) * factor) / 2
        return clampRangeToDay(
          { start: center - halfSpan, end: center + halfSpan },
          dayStartMs,
          dayEndMs,
        )
      })
    },
    [dayStartMs, dayEndMs],
  )

  const { trackedEntries, trackedSpans, totalTrackedSeconds } = useMemo(() => {
    const items: MonitoringTimelineItem[] = []
    const spans: Span[] = []
    let totalSeconds = 0

    for (const entry of timeEntries) {
      if (entry._deleted || !entry.startDate) continue

      const timing = resolveTimelineEntryTiming({
        startDate: entry.startDate,
        endDate: entry.endDate,
        timeSpentHours: entry.timeSpent,
        timeStatus: entry.timeStatus,
        nowMs,
      })

      totalSeconds += timing.durationSeconds
      spans.push({ start: timing.startMs, end: timing.endMs })

      const isPending = entry.syncStatus !== 'synced' || timing.isRunning
      let sourceName = 'Rastro Core'
      if (timing.isRunning) {
        sourceName = 'Entrada de Tempo ativo'
      }
      if (entry.timeStatus === 'paused') {
        sourceName = 'Entrada de Tempo pausado'
      }

      items.push({
        id: `tracked-${entry.id}`,
        rowId: 'core-tracked',
        span: { start: timing.startMs, end: timing.endMs },
        variant: isPending ? 'tracked-pending' : 'tracked-synced',
        title: resolveEntryLabel(
          entry.comments,
          entry.taskData?.title,
          entry.task.id,
          entry.timeStatus,
        ),
        subtitle: entry.taskData?.title ? `#${entry.task.id}` : undefined,
        sourceName,
        durationSeconds: timing.durationSeconds,
        isRunning: timing.isRunning,
        taskId: entry.task.id,
      })
    }

    return {
      trackedEntries: items,
      trackedSpans: spans,
      totalTrackedSeconds: totalSeconds,
    }
  }, [timeEntries, nowMs])

  const { idleItems, idleSpans, totalIdleSeconds } = useMemo(() => {
    const items: MonitoringTimelineItem[] = []
    const spans: Span[] = []
    let totalSeconds = 0

    if (!timeline) {
      return { idleItems: items, idleSpans: spans, totalIdleSeconds: 0 }
    }

    for (let index = 0; index < timeline.idleIntervals.length; index += 1) {
      const idle = timeline.idleIntervals[index]
      if (!idle) continue

      const startMs = new Date(idle.startedAt).getTime()
      const endMs = new Date(idle.endedAt).getTime()
      totalSeconds += idle.durationSeconds
      spans.push({ start: startMs, end: endMs })

      items.push({
        id: `idle-${idle.startedAt}-${index}`,
        rowId: 'core-idle',
        span: { start: startMs, end: endMs },
        variant: 'idle',
        title: `AFK · ${formatDuration(idle.durationSeconds)}`,
        sourceName: 'Ociosidade do sistema',
        durationSeconds: idle.durationSeconds,
      })
    }

    return {
      idleItems: items,
      idleSpans: spans,
      totalIdleSeconds: totalSeconds,
    }
  }, [timeline])

  const { addonGroups, observedSpans, totalObservedSeconds } = useMemo(() => {
    const groups: AddonTimelineGroup[] = []
    const spans: Span[] = []
    let totalSeconds = 0

    if (!timeline) {
      return {
        addonGroups: groups,
        observedSpans: spans,
        totalObservedSeconds: 0,
      }
    }

    for (
      let trackIndex = 0;
      trackIndex < timeline.tracks.length;
      trackIndex += 1
    ) {
      const track = timeline.tracks[trackIndex]
      if (!track) continue

      const variant = resolveAddonVariant(track.addonId, trackIndex)
      totalSeconds += track.totalSeconds

      const lanes = groupAddonItemsByLane(
        track.addonId,
        variant,
        track.addonName,
        track.items,
      )

      for (const lane of lanes) {
        for (const item of lane.items) {
          spans.push(item.span)
        }
      }

      groups.push({
        track,
        lanes,
        canConfigure: installedAddonsById.has(track.addonId),
      })
    }

    return {
      addonGroups: groups,
      observedSpans: spans,
      totalObservedSeconds: totalSeconds,
    }
  }, [timeline, installedAddonsById])

  const { gapItems, totalGapSeconds } = useMemo(() => {
    const gaps = computeUntrackedGaps(observedSpans, [
      ...trackedSpans,
      ...idleSpans,
    ])
    let totalSeconds = 0

    const items: MonitoringTimelineItem[] = gaps.map((gap, index) => {
      const durationSeconds = Math.round((gap.end - gap.start) / 1000)
      totalSeconds += durationSeconds

      return {
        id: `gap-${gap.start}-${index}`,
        rowId: 'core-tracked',
        span: gap,
        variant: 'gap',
        title: `Gap · ${formatDuration(durationSeconds)}`,
        subtitle: 'Tempo observado sem entrada de tempo correspondente',
        sourceName: 'Detecção de Gaps',
        durationSeconds,
      }
    })

    return { gapItems: items, totalGapSeconds: totalSeconds }
  }, [observedSpans, trackedSpans, idleSpans])

  const trackedRowItems = useMemo(
    () => [...trackedEntries, ...gapItems],
    [trackedEntries, gapItems],
  )

  const handleSelectItem = useCallback((item: MonitoringTimelineItem) => {
    setSelectedItemId(item.id)

    if (item.variant === 'gap') {
      setSelected({
        kind: 'gap',
        startMs: item.span.start,
        endMs: item.span.end,
        durationSeconds: item.durationSeconds,
      })
      return
    }

    if (item.variant === 'idle') {
      setSelected({
        kind: 'idle',
        startMs: item.span.start,
        endMs: item.span.end,
        durationSeconds: item.durationSeconds,
      })
      return
    }

    if (item.rawObserved || item.sessionBreakdown) {
      const parts = item.sourceName.split(' · ')
      const addonName = parts[0] ?? item.sourceName
      const laneLabel = parts[1] ?? item.title

      setSelected({
        kind: 'observed',
        addonName,
        laneLabel,
        iconUrl: item.iconUrl,
        title: item.title,
        startMs: item.span.start,
        endMs: item.span.end,
        durationSeconds: item.durationSeconds,
        focusCount: item.focusCount ?? 1,
        breakdown: item.sessionBreakdown ?? [buildObservedOccurrence(item)],
      })
      return
    }

    setSelected({
      kind: 'tracked',
      title: item.title,
      taskId: item.taskId,
      startMs: item.span.start,
      endMs: item.span.end,
      durationSeconds: item.durationSeconds,
      isPending: item.variant === 'tracked-pending',
    })
  }, [])

  const handleClearSelection = useCallback(() => {
    setSelected(null)
    setSelectedItemId(null)
  }, [])

  const handleOpenTimeEntries = useCallback(() => {
    if (!workspaceId) return
    navigate(`/workspaces/${workspaceId}/time-entries`)
  }, [workspaceId, navigate])

  const handleCreateTimeEntry = useCallback(
    (draft: PendingTimeEntryDraft) => {
      if (!workspaceId) return
      setPendingTimeEntryDraft(draft)
      setSelected(null)
      setSelectedItemId(null)
      navigate(`/workspaces/${workspaceId}/time-entries`)
    },
    [workspaceId, setPendingTimeEntryDraft, navigate],
  )

  const handleOpenAddonSettings = useCallback(
    (addonId: string) => {
      const addon = installedAddonsById.get(addonId)
      if (!addon) return
      openAddonSettingsDialog(addon, 'observer')
    },
    [installedAddonsById, openAddonSettingsDialog],
  )

  const handleNoOpResizeEnd = useCallback(() => {
    // Timeline blocks are currently read-only; resize is disabled per item
  }, [])

  return (
    <div className="flex h-full min-w-0 flex-col">
      <WorkspaceSubnav
        label="Guias do observar"
        tabs={[
          {
            to: {
              pathname: `/workspaces/${workspaceId}/watch`,
              search: location.search,
            },
            label: 'Linha do Tempo',
            icon: AudioLines,
            end: true,
          },
        ]}
      />

      <div className="flex min-h-0 flex-1 flex-col gap-3.5 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="bg-muted/30 flex items-center gap-2 rounded-md border px-2.5 py-1.5">
              <Clock className="size-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="text-muted-foreground">Apontado:</span>
              <strong className="font-mono text-emerald-700 dark:text-emerald-300">
                {formatDuration(totalTrackedSeconds)}
              </strong>
            </div>

            <div className="bg-muted/30 flex items-center gap-2 rounded-md border px-2.5 py-1.5">
              <Eye className="size-3.5 text-sky-600 dark:text-sky-400" />
              <span className="text-muted-foreground">Observado:</span>
              <strong className="font-mono text-sky-700 dark:text-sky-300">
                {formatDuration(totalObservedSeconds)}
              </strong>
            </div>

            {totalGapSeconds > 0 && (
              <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5">
                <AlertTriangle className="size-3.5 text-amber-600 dark:text-amber-400" />
                <span className="text-muted-foreground">Gaps:</span>
                <strong className="font-mono text-amber-700 dark:text-amber-300">
                  {formatDuration(totalGapSeconds)}
                </strong>
              </div>
            )}

            <div className="bg-muted/30 flex items-center gap-2 rounded-md border px-2.5 py-1.5">
              <Coffee className="size-3.5 text-amber-600 dark:text-amber-400" />
              <span className="text-muted-foreground">AFK:</span>
              <strong className="font-mono text-amber-700 dark:text-amber-300">
                {formatDuration(totalIdleSeconds)}
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-muted/30 flex items-center gap-0.5 rounded-md border p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-md"
                onClick={() => setSelectedDate((d) => subDays(d, 1))}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <span className="px-2 text-xs font-medium capitalize">
                {format(selectedDate, "EEE, dd 'de' MMM", { locale: ptBR })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-md"
                onClick={() => setSelectedDate((d) => addDays(d, 1))}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>

            {!isToday && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 rounded-md text-xs"
                onClick={() => setSelectedDate(new Date())}
              >
                Hoje
              </Button>
            )}

            <div className="bg-muted/30 flex items-center gap-0.5 rounded-md border p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-md"
                title="Aproximar (Zoom In)"
                onClick={() => handleZoomStep(0.75)}
              >
                <ZoomIn className="size-3.5" />
              </Button>

              {ZOOM_PRESETS.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant={zoomPreset === preset ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-7 rounded-md px-2 font-mono text-[11px]"
                  onClick={() => setZoomPreset(preset)}
                >
                  {preset}
                </Button>
              ))}

              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7 rounded-md"
                title="Afastar (Zoom Out)"
                onClick={() => handleZoomStep(1.35)}
              >
                <ZoomOut className="size-3.5" />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8 rounded-md"
              disabled={isLoading}
              title="Atualizar linha do tempo"
              onClick={() => void fetchTimeline()}
            >
              <RefreshCw
                className={cn('size-3.5', isLoading && 'animate-spin')}
              />
            </Button>
          </div>
        </div>

        <TimelineContext
          range={range}
          onRangeChanged={handleRangeChanged}
          onResizeEnd={handleNoOpResizeEnd}
          sidebarWidth={SIDEBAR_WIDTH_PX}
          usePanStrategy={useWheelStrategy}
        >
          <MonitoringTimelineBoard
            trackedItems={trackedRowItems}
            idleItems={idleItems}
            addonGroups={addonGroups}
            trackedCount={trackedEntries.length}
            gapCount={gapItems.length}
            totalIdleSeconds={totalIdleSeconds}
            selectedItemId={selectedItemId}
            onSelectItem={handleSelectItem}
            onOpenAddonSettings={handleOpenAddonSettings}
            nowMs={nowMs}
            showNowIndicator={isToday}
          />
        </TimelineContext>

        <MonitoringDetailModal
          selected={selected}
          onClose={handleClearSelection}
          onOpenTimeEntries={handleOpenTimeEntries}
          onCreateTimeEntry={handleCreateTimeEntry}
        />
      </div>
    </div>
  )
}
