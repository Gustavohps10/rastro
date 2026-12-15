import type { AddonObserverTimelineItem } from '@rastrokit/application'
import { format } from 'date-fns'
import type { Range, Span } from 'dnd-timeline'

export type MonitoringBlockVariant =
  | 'tracked-synced'
  | 'tracked-pending'
  | 'gap'
  | 'idle'
  | 'observed-sky'
  | 'observed-indigo'
  | 'observed-violet'
  | 'observed-teal'

export interface MonitoringSessionBreakdownItem {
  readonly key: string
  readonly title: string
  readonly subtitle?: string
  readonly metadata?: AddonObserverTimelineItem['metadata']
  readonly focusCount: number
  readonly totalSeconds: number
  readonly firstStartMs: number
  readonly lastEndMs: number
  readonly percentage: number
}

export interface MonitoringTimelineItem {
  readonly id: string
  readonly rowId: string
  readonly span: Span
  readonly variant: MonitoringBlockVariant
  readonly title: string
  readonly subtitle?: string
  readonly sourceName: string
  readonly durationSeconds: number
  readonly iconUrl?: string
  readonly isRunning?: boolean
  readonly taskId?: string
  readonly rawObserved?: AddonObserverTimelineItem
  readonly clusteredItems?: readonly MonitoringTimelineItem[]
  readonly sessionBreakdown?: readonly MonitoringSessionBreakdownItem[]
  readonly focusCount?: number
}

export type MonitoringSelection =
  | {
      readonly kind: 'tracked'
      readonly title: string
      readonly taskId?: string
      readonly startMs: number
      readonly endMs: number
      readonly durationSeconds: number
      readonly isPending: boolean
    }
  | {
      readonly kind: 'observed'
      readonly addonName: string
      readonly laneLabel: string
      readonly iconUrl?: string
      readonly title: string
      readonly startMs: number
      readonly endMs: number
      readonly durationSeconds: number
      readonly focusCount: number
      readonly breakdown: readonly MonitoringSessionBreakdownItem[]
    }
  | {
      readonly kind: 'gap'
      readonly startMs: number
      readonly endMs: number
      readonly durationSeconds: number
    }
  | {
      readonly kind: 'idle'
      readonly startMs: number
      readonly endMs: number
      readonly durationSeconds: number
    }

export type ZoomPresetKey = '1h' | '3h' | '6h' | '12h' | '24h'

export interface MonitoringAddonLane {
  readonly rowId: string
  readonly label: string
  readonly iconUrl?: string
  readonly totalSeconds: number
  readonly focusCount: number
  readonly isEventGroup: boolean
  readonly items: readonly MonitoringTimelineItem[]
}

const LANE_TITLE_SEPARATOR = ' — '
const SESSION_MERGE_GAP_MS = 5 * 60_000

function splitLaneAndTitle(fullTitle: string): {
  readonly laneLabel: string
  readonly blockTitle: string
} {
  const separatorIndex = fullTitle.indexOf(LANE_TITLE_SEPARATOR)
  if (separatorIndex > 0) {
    const laneLabel = fullTitle.slice(0, separatorIndex).trim()
    const blockTitle = fullTitle
      .slice(separatorIndex + LANE_TITLE_SEPARATOR.length)
      .trim()

    if (laneLabel.length > 0 && blockTitle.length > 0) {
      return { laneLabel, blockTitle }
    }
  }

  return {
    laneLabel: fullTitle.trim() || 'Atividade',
    blockTitle: fullTitle.trim() || 'Atividade',
  }
}

export function buildObservedOccurrence(
  item: MonitoringTimelineItem,
): MonitoringSessionBreakdownItem {
  const event = item.rawObserved
  let key = item.title.trim().toLowerCase()
  const subtitle: string | undefined = event?.subtitle
  let focusCount = 1
  if (item.focusCount !== undefined) focusCount = item.focusCount
  if (event?.eventGroup !== undefined) {
    key = item.id
  }

  return {
    key,
    title: item.title,
    subtitle,
    metadata: event?.metadata,
    focusCount,
    totalSeconds: item.durationSeconds,
    firstStartMs: item.span.start,
    lastEndMs: item.span.end,
    percentage: 100,
  }
}

export function buildSessionBreakdown(
  items: readonly MonitoringTimelineItem[],
): MonitoringSessionBreakdownItem[] {
  const byTitle = new Map<
    string,
    {
      key: string
      title: string
      subtitle?: string
      metadata?: AddonObserverTimelineItem['metadata']
      focusCount: number
      totalSeconds: number
      firstStartMs: number
      lastEndMs: number
    }
  >()

  let sessionTotalSeconds = 0
  for (const item of items) {
    const normalizedTitle = item.title.trim() || 'Atividade'
    const key = normalizedTitle.toLowerCase()
    const itemSubtitle = item.subtitle ?? item.rawObserved?.subtitle
    const itemMetadata = item.rawObserved?.metadata
    sessionTotalSeconds += item.durationSeconds

    const existing = byTitle.get(key)
    if (!existing) {
      byTitle.set(key, {
        key,
        title: normalizedTitle,
        subtitle: itemSubtitle,
        metadata: itemMetadata,
        focusCount: 1,
        totalSeconds: item.durationSeconds,
        firstStartMs: item.span.start,
        lastEndMs: item.span.end,
      })
      continue
    }

    if (!existing.subtitle && itemSubtitle) existing.subtitle = itemSubtitle
    if (!existing.metadata && itemMetadata) existing.metadata = itemMetadata
    existing.focusCount += 1
    existing.totalSeconds += item.durationSeconds
    existing.firstStartMs = Math.min(existing.firstStartMs, item.span.start)
    existing.lastEndMs = Math.max(existing.lastEndMs, item.span.end)
  }

  const denominator = Math.max(1, sessionTotalSeconds)
  return Array.from(byTitle.values())
    .sort((a, b) => b.totalSeconds - a.totalSeconds)
    .map((entry) => ({
      ...entry,
      percentage: Math.max(
        1,
        Math.round((entry.totalSeconds / denominator) * 100),
      ),
    }))
}

export function coalesceLaneSessions(
  items: readonly MonitoringTimelineItem[],
  maxGapMs: number = SESSION_MERGE_GAP_MS,
): MonitoringTimelineItem[] {
  if (items.length === 0) return []

  const sorted = [...items].sort((a, b) => a.span.start - b.span.start)
  const sessions: MonitoringTimelineItem[] = []

  let currentGroup: MonitoringTimelineItem[] = []
  let currentEndMs = -Infinity

  const flushSession = () => {
    if (currentGroup.length === 0) return

    const first = currentGroup[0]
    if (!first) {
      currentGroup = []
      currentEndMs = -Infinity
      return
    }

    const breakdown = buildSessionBreakdown(currentGroup)
    const totalSeconds = currentGroup.reduce(
      (sum, entry) => sum + entry.durationSeconds,
      0,
    )
    const spanEnd = Math.max(...currentGroup.map((entry) => entry.span.end))
    const topItem = breakdown[0]
    const distinctTitles = breakdown.length

    let sessionTitle = first.title
    if (topItem && distinctTitles > 1) {
      const extraCount = distinctTitles - 1
      sessionTitle = `${topItem.title} · +${extraCount} ${extraCount === 1 ? 'aba' : 'abas'}`
    }
    if (topItem && distinctTitles === 1) {
      sessionTitle = topItem.title
    }

    const subtitle =
      currentGroup.length === 1
        ? first.subtitle
        : `${currentGroup.length} focos · ${distinctTitles} ${distinctTitles === 1 ? 'janela' : 'janelas'} · clique para detalhar`

    sessions.push({
      id: `session-${first.id}-${currentGroup.length}`,
      rowId: first.rowId,
      span: { start: first.span.start, end: spanEnd },
      variant: first.variant,
      title: sessionTitle,
      subtitle,
      sourceName: first.sourceName,
      durationSeconds: totalSeconds,
      iconUrl: first.iconUrl,
      rawObserved: first.rawObserved,
      sessionBreakdown: breakdown,
      focusCount: currentGroup.length,
    })

    currentGroup = []
    currentEndMs = -Infinity
  }

  for (const item of sorted) {
    if (currentGroup.length === 0) {
      currentGroup = [item]
      currentEndMs = item.span.end
      continue
    }

    if (item.span.start <= currentEndMs + maxGapMs) {
      currentGroup.push(item)
      currentEndMs = Math.max(currentEndMs, item.span.end)
      continue
    }

    flushSession()
    currentGroup = [item]
    currentEndMs = item.span.end
  }

  flushSession()
  return sessions
}

export function groupAddonItemsByLane(
  addonId: string,
  variant: MonitoringBlockVariant,
  addonName: string,
  rawItems: readonly AddonObserverTimelineItem[],
): MonitoringAddonLane[] {
  const laneOrder: string[] = []
  const lanesByKey = new Map<
    string,
    {
      rowId: string
      label: string
      iconUrl?: string
      totalSeconds: number
      focusCount: number
      isEventGroup: boolean
      rawTimelineItems: MonitoringTimelineItem[]
    }
  >()

  for (const item of rawItems) {
    const group = item.eventGroup
    let { laneLabel, blockTitle } = splitLaneAndTitle(item.title)
    let key = laneLabel.toLowerCase()
    if (group !== undefined) {
      laneLabel = group.label
      blockTitle = item.title
      key = `event:${group.id}`
    }

    const rowId = `addon-${addonId}-lane-${key}`

    let lane = lanesByKey.get(key)
    if (!lane) {
      lane = {
        rowId,
        label: laneLabel,
        iconUrl: item.iconUrl,
        totalSeconds: 0,
        focusCount: 0,
        isEventGroup: group !== undefined,
        rawTimelineItems: [],
      }
      lanesByKey.set(key, lane)
      laneOrder.push(key)
    }

    if (lane.iconUrl === undefined && item.iconUrl !== undefined) {
      lane.iconUrl = item.iconUrl
    }

    const startMs = new Date(item.startedAt).getTime()
    const endMs = Math.max(startMs + 1_000, new Date(item.endedAt).getTime())
    lane.totalSeconds += item.durationSeconds
    lane.focusCount += 1

    lane.rawTimelineItems.push({
      id: `obs-${addonId}-${item.itemId}`,
      rowId,
      span: { start: startMs, end: endMs },
      variant,
      title: blockTitle,
      subtitle: item.subtitle,
      sourceName: `${addonName} · ${laneLabel}`,
      durationSeconds: item.durationSeconds,
      iconUrl: item.iconUrl,
      rawObserved: item,
    })
  }

  const result: MonitoringAddonLane[] = []
  for (const key of laneOrder) {
    const lane = lanesByKey.get(key)
    if (!lane) continue
    const { rawTimelineItems, ...summary } = lane
    let items = rawTimelineItems
    if (!lane.isEventGroup) items = coalesceLaneSessions(rawTimelineItems)
    result.push({ ...summary, items })
  }

  return result.sort((a, b) => b.totalSeconds - a.totalSeconds)
}

const MIN_GAP_MS = 5 * 60 * 1000
const OBSERVED_VARIANTS: readonly MonitoringBlockVariant[] = [
  'observed-sky',
  'observed-indigo',
  'observed-violet',
  'observed-teal',
]

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return '0m'

  const rounded = Math.round(seconds)
  const hours = Math.floor(rounded / 3600)
  const minutes = Math.floor((rounded % 3600) / 60)

  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h`
  if (minutes > 0) return `${minutes}m`

  return `${rounded}s`
}

export function formatTimeRange(startMs: number, endMs: number): string {
  return `${format(new Date(startMs), 'HH:mm')} – ${format(new Date(endMs), 'HH:mm')}`
}

export type MonitoringTimeStatus =
  'running' | 'paused' | 'finished' | 'suggestion' | undefined

export interface ResolveTimelineEntryTimingInput {
  readonly startDate: string
  readonly endDate: string | null | undefined
  readonly timeSpentHours: number
  readonly timeStatus: MonitoringTimeStatus
  readonly nowMs: number
}

export interface ResolvedTimelineEntryTiming {
  readonly startMs: number
  readonly endMs: number
  readonly durationSeconds: number
  readonly isRunning: boolean
}

export function resolveTimelineEntryTiming(
  input: ResolveTimelineEntryTimingInput,
): ResolvedTimelineEntryTiming {
  const startMs = new Date(input.startDate).getTime()
  const isRunning = input.timeStatus === 'running'

  let durationSeconds = Math.max(0, Math.round(input.timeSpentHours * 3600))
  let endMs = input.endDate ? new Date(input.endDate).getTime() : startMs

  if (isRunning) {
    const liveSeconds = Math.max(0, Math.floor((input.nowMs - startMs) / 1000))
    durationSeconds = Math.max(durationSeconds, liveSeconds)
    endMs = input.nowMs
  }

  if (!input.endDate && !isRunning) {
    endMs = startMs + durationSeconds * 1000
  }

  if (endMs <= startMs) {
    endMs = startMs + 60_000
  }

  return {
    startMs,
    endMs,
    durationSeconds,
    isRunning,
  }
}

export function resolveEntryLabel(
  comments: string | null | undefined,
  taskTitle: string | null | undefined,
  taskId: string,
  timeStatus?: MonitoringTimeStatus,
): string {
  if (comments && comments.trim().length > 0) {
    return comments.trim()
  }

  if (taskTitle && taskTitle.trim().length > 0) {
    return taskTitle.trim()
  }

  if (taskId.trim().length > 0) {
    return `#${taskId}`
  }

  if (timeStatus === 'running') {
    return 'Entrada de Tempo em andamento'
  }

  if (timeStatus === 'paused') {
    return 'Entrada de Tempo pausado'
  }

  return 'Entrada de Tempo sem tarefa'
}

export function resolveAddonVariant(
  addonId: string,
  index: number,
): MonitoringBlockVariant {
  const normalized = addonId.toLowerCase()

  if (normalized.includes('discord')) {
    return 'observed-indigo'
  }

  if (normalized.includes('window')) {
    return 'observed-sky'
  }

  const picked = OBSERVED_VARIANTS[index % OBSERVED_VARIANTS.length]
  if (picked) return picked

  return 'observed-sky'
}

export function mergeSpans(spans: readonly Span[]): Span[] {
  const valid = spans
    .filter((item) => item.end > item.start)
    .sort((a, b) => a.start - b.start)

  const merged: Span[] = []

  for (const current of valid) {
    const previous = merged[merged.length - 1]
    if (!previous || current.start > previous.end) {
      merged.push({ start: current.start, end: current.end })
      continue
    }

    previous.end = Math.max(previous.end, current.end)
  }

  return merged
}

export function computeUntrackedGaps(
  observedSpans: readonly Span[],
  coveredSpans: readonly Span[],
): Span[] {
  const activeObserved = mergeSpans(observedSpans)
  const covered = mergeSpans(coveredSpans)
  const gaps: Span[] = []

  for (const obs of activeObserved) {
    let cursor = obs.start

    for (const cov of covered) {
      if (cov.end <= cursor) continue
      if (cov.start >= obs.end) break

      if (cov.start > cursor) {
        const gapSpan: Span = {
          start: cursor,
          end: Math.min(cov.start, obs.end),
        }

        if (gapSpan.end - gapSpan.start >= MIN_GAP_MS) {
          gaps.push(gapSpan)
        }
      }

      cursor = Math.max(cursor, cov.end)
    }

    if (cursor < obs.end && obs.end - cursor >= MIN_GAP_MS) {
      gaps.push({ start: cursor, end: obs.end })
    }
  }

  return gaps
}

export function generateAxisTicks(range: Range): number[] {
  const durationMs = Math.max(1, range.end - range.start)
  const minutes = durationMs / 60_000

  let stepMs = 60 * 60_000
  if (minutes <= 90) {
    stepMs = 10 * 60_000
  }
  if (minutes > 90 && minutes <= 240) {
    stepMs = 30 * 60_000
  }
  if (minutes > 840) {
    stepMs = 2 * 60 * 60_000
  }

  const firstTick = Math.ceil(range.start / stepMs) * stepMs
  const ticks: number[] = []

  for (let tick = firstTick; tick <= range.end; tick += stepMs) {
    ticks.push(tick)
  }

  return ticks
}

export function clampRangeToDay(
  next: Range,
  dayStartMs: number,
  dayEndMs: number,
): Range {
  const minSpanMs = 30 * 60_000
  const maxSpanMs = dayEndMs - dayStartMs
  const requestedSpan = Math.min(
    maxSpanMs,
    Math.max(minSpanMs, next.end - next.start),
  )

  let start = next.start
  let end = start + requestedSpan

  if (start < dayStartMs) {
    start = dayStartMs
    end = start + requestedSpan
  }

  if (end > dayEndMs) {
    end = dayEndMs
    start = Math.max(dayStartMs, end - requestedSpan)
  }

  return { start, end }
}

const MIN_VISUAL_BLOCK_PX = 8
const VISUAL_COLLISION_GAP_PX = 3

export function clusterVisualItemsForRange(
  items: readonly MonitoringTimelineItem[],
  range: Range,
  valueToPixels: (value: number, range?: Range) => number,
): MonitoringTimelineItem[] {
  if (items.length <= 1) {
    return [...items]
  }

  const probePx = valueToPixels(60_000, range)
  if (!Number.isFinite(probePx) || probePx <= 0) {
    return [...items]
  }

  const sorted = [...items].sort((a, b) => a.span.start - b.span.start)
  const result: MonitoringTimelineItem[] = []

  let group: MonitoringTimelineItem[] = []
  let groupEndPx = -Infinity

  const flushGroup = () => {
    if (group.length === 0) return

    if (group.length === 1) {
      const single = group[0]
      if (single) result.push(single)
      group = []
      groupEndPx = -Infinity
      return
    }

    const first = group[0]
    const last = group[group.length - 1]
    if (!first || !last) {
      group = []
      groupEndPx = -Infinity
      return
    }

    const totalSeconds = group.reduce(
      (sum, entry) => sum + entry.durationSeconds,
      0,
    )
    const spanEnd = Math.max(...group.map((entry) => entry.span.end))
    const totalFocusCount = group.reduce(
      (sum, entry) =>
        sum + (entry.focusCount !== undefined ? entry.focusCount : 1),
      0,
    )

    const mergedBreakdownMap = new Map<
      string,
      {
        title: string
        subtitle?: string
        metadata?: AddonObserverTimelineItem['metadata']
        focusCount: number
        totalSeconds: number
        firstStartMs: number
        lastEndMs: number
      }
    >()

    for (const entry of group) {
      const childBreakdown =
        entry.sessionBreakdown && entry.sessionBreakdown.length > 0
          ? entry.sessionBreakdown
          : [buildObservedOccurrence(entry)]

      for (const b of childBreakdown) {
        const existing = mergedBreakdownMap.get(b.key)
        if (!existing) {
          mergedBreakdownMap.set(b.key, {
            title: b.title,
            subtitle: b.subtitle,
            metadata: b.metadata,
            focusCount: b.focusCount,
            totalSeconds: b.totalSeconds,
            firstStartMs: b.firstStartMs,
            lastEndMs: b.lastEndMs,
          })
          continue
        }

        if (!existing.subtitle && b.subtitle) existing.subtitle = b.subtitle
        if (!existing.metadata && b.metadata) existing.metadata = b.metadata
        existing.focusCount += b.focusCount
        existing.totalSeconds += b.totalSeconds
        existing.firstStartMs = Math.min(existing.firstStartMs, b.firstStartMs)
        existing.lastEndMs = Math.max(existing.lastEndMs, b.lastEndMs)
      }
    }

    const mergedBreakdown: MonitoringSessionBreakdownItem[] = Array.from(
      mergedBreakdownMap.entries(),
    )
      .map(([key, acc]) => ({
        key,
        title: acc.title,
        subtitle: acc.subtitle,
        metadata: acc.metadata,
        focusCount: acc.focusCount,
        totalSeconds: acc.totalSeconds,
        firstStartMs: acc.firstStartMs,
        lastEndMs: acc.lastEndMs,
        percentage:
          totalSeconds > 0
            ? Math.round((acc.totalSeconds / totalSeconds) * 100)
            : 0,
      }))
      .sort((a, b) => b.totalSeconds - a.totalSeconds)

    result.push({
      id: `cluster-${first.id}-${group.length}`,
      rowId: first.rowId,
      span: { start: first.span.start, end: spanEnd },
      variant: first.variant,
      title: first.title,
      subtitle: `${group.length} blocos agrupados · clique para ver detalhes`,
      sourceName: first.sourceName,
      durationSeconds: totalSeconds,
      iconUrl: first.iconUrl,
      focusCount: totalFocusCount,
      sessionBreakdown: mergedBreakdown,
      clusteredItems: [...group],
    })

    group = []
    groupEndPx = -Infinity
  }

  for (const item of sorted) {
    const startPx = valueToPixels(item.span.start - range.start, range)
    const rawWidthPx = valueToPixels(item.span.end - item.span.start, range)
    const visualEndPx = startPx + Math.max(MIN_VISUAL_BLOCK_PX, rawWidthPx)

    if (group.length === 0) {
      group = [item]
      groupEndPx = visualEndPx
      continue
    }

    const firstInGroup = group[0]
    const sameVariant = firstInGroup?.variant === item.variant
    const sameTitle =
      firstInGroup !== undefined &&
      firstInGroup.title.trim().toLowerCase() ===
        item.title.trim().toLowerCase()
    const overlapsVisually = startPx < groupEndPx + VISUAL_COLLISION_GAP_PX

    if (sameVariant && sameTitle && overlapsVisually) {
      group.push(item)
      groupEndPx = Math.max(groupEndPx, visualEndPx)
      continue
    }

    flushGroup()
    group = [item]
    groupEndPx = visualEndPx
  }

  flushGroup()
  return result
}
