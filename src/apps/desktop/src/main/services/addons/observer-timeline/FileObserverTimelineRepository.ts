import { createHash } from 'node:crypto'
import { appendFile, mkdir, readdir, readFile, unlink } from 'node:fs/promises'
import path from 'node:path'

import type {
  AddonObserverTimelineItem,
  AddonObserverTimelineTrackSummary,
  SystemIdleIntervalSummary,
} from '@rastrokit/application'

export interface PersistedObserverDayData {
  readonly tracks: readonly AddonObserverTimelineTrackSummary[]
  readonly idleIntervals: readonly SystemIdleIntervalSummary[]
}

export interface IObserverTimelineRepository {
  appendBlocks(
    workspaceId: string,
    dateKey: string,
    addonId: string,
    addonName: string,
    addonIconUrl: string | undefined,
    items: readonly AddonObserverTimelineItem[],
  ): Promise<boolean>
  appendIdleInterval(
    workspaceId: string,
    dateKey: string,
    interval: SystemIdleIntervalSummary,
  ): Promise<void>
  readDay(
    workspaceId: string,
    dateKey: string,
  ): Promise<PersistedObserverDayData>
  pruneBefore(workspaceId: string, cutoffDateKey: string): Promise<number>
}

interface StoredBlockLine {
  readonly kind: 'block'
  readonly addonId: string
  readonly addonName: string
  readonly addonIconUrl?: string
  readonly item: AddonObserverTimelineItem
}

interface StoredIdleLine {
  readonly kind: 'idle'
  readonly interval: SystemIdleIntervalSummary
}

type StoredLine = StoredBlockLine | StoredIdleLine

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function sanitizeWorkspaceSegment(workspaceId: string): string {
  const cleaned = workspaceId.replace(/[^a-zA-Z0-9._-]/g, '_')
  return cleaned.length > 0 ? cleaned : 'default'
}

function isValidDateKey(dateKey: string): boolean {
  return DATE_KEY_PATTERN.test(dateKey)
}

export function isLiveObserverItem(item: AddonObserverTimelineItem): boolean {
  return item.metadata?.isLive === true || item.itemId.startsWith('live-')
}

function itemFingerprint(item: AddonObserverTimelineItem): string {
  return createHash('sha256').update(JSON.stringify(item)).digest('hex')
}

function parseStoredLine(raw: string): StoredLine | null {
  const trimmed = raw.trim()
  if (trimmed.length === 0) return null

  try {
    const parsed = JSON.parse(trimmed)
    if (typeof parsed !== 'object' || parsed === null) return null

    if (
      parsed.kind === 'block' &&
      typeof parsed.addonId === 'string' &&
      typeof parsed.addonName === 'string' &&
      typeof parsed.item === 'object' &&
      parsed.item !== null &&
      typeof parsed.item.itemId === 'string'
    ) {
      return parsed
    }

    if (
      parsed.kind === 'idle' &&
      typeof parsed.interval === 'object' &&
      parsed.interval !== null &&
      typeof parsed.interval.startedAt === 'string' &&
      typeof parsed.interval.endedAt === 'string'
    ) {
      return parsed
    }

    return null
  } catch {
    return null
  }
}

export class FileObserverTimelineRepository implements IObserverTimelineRepository {
  private readonly writtenKeysByDay = new Map<string, Map<string, string>>()
  private readonly blockWritesByDay = new Map<string, Promise<boolean>>()

  constructor(private readonly baseDir: string) {}

  async appendBlocks(
    workspaceId: string,
    dateKey: string,
    addonId: string,
    addonName: string,
    addonIconUrl: string | undefined,
    items: readonly AddonObserverTimelineItem[],
  ): Promise<boolean> {
    if (!isValidDateKey(dateKey) || items.length === 0) return false

    const dayKey = `${workspaceId}:${dateKey}`
    const previous = this.blockWritesByDay.get(dayKey)
    const completion = Promise.resolve(previous)
      .catch(() => false)
      .then(() =>
        this.writeBlocks(
          workspaceId,
          dateKey,
          addonId,
          addonName,
          addonIconUrl,
          items,
        ),
      )
      .finally(() => {
        if (this.blockWritesByDay.get(dayKey) === completion)
          this.blockWritesByDay.delete(dayKey)
      })

    this.blockWritesByDay.set(dayKey, completion)
    return completion
  }

  private async writeBlocks(
    workspaceId: string,
    dateKey: string,
    addonId: string,
    addonName: string,
    addonIconUrl: string | undefined,
    items: readonly AddonObserverTimelineItem[],
  ): Promise<boolean> {
    const dayKey = `${workspaceId}:${dateKey}`
    if (!this.writtenKeysByDay.has(dayKey))
      await this.readDay(workspaceId, dateKey)
    const writtenKeys = this.getOrCreateWrittenKeys(dayKey)
    const pending = new Map<string, string>()
    const linesToAppend: string[] = []

    for (const item of items) {
      if (isLiveObserverItem(item)) continue

      const dedupKey = `block:${addonId}:${item.itemId}`
      const presentation = itemFingerprint(item)
      if (writtenKeys.get(dedupKey) === presentation) continue
      if (pending.get(dedupKey) === presentation) continue

      pending.set(dedupKey, presentation)
      const record: StoredBlockLine = {
        kind: 'block',
        addonId,
        addonName,
        ...(addonIconUrl !== undefined ? { addonIconUrl } : {}),
        item,
      }
      linesToAppend.push(JSON.stringify(record))
    }

    if (linesToAppend.length === 0) return false

    const filePath = this.resolveDayFilePath(workspaceId, dateKey)
    await mkdir(path.dirname(filePath), { recursive: true })
    await appendFile(filePath, `${linesToAppend.join('\n')}\n`, 'utf8')

    for (const [key, presentation] of pending) {
      writtenKeys.set(key, presentation)
    }

    return true
  }

  async appendIdleInterval(
    workspaceId: string,
    dateKey: string,
    interval: SystemIdleIntervalSummary,
  ): Promise<void> {
    if (!isValidDateKey(dateKey)) return

    const dayKey = `${workspaceId}:${dateKey}`
    const writtenKeys = this.getOrCreateWrittenKeys(dayKey)
    const dedupKey = `idle:${interval.startedAt}:${interval.endedAt}`
    if (writtenKeys.has(dedupKey)) return

    writtenKeys.set(dedupKey, '')
    const record: StoredIdleLine = {
      kind: 'idle',
      interval,
    }

    const filePath = this.resolveDayFilePath(workspaceId, dateKey)
    await mkdir(path.dirname(filePath), { recursive: true })
    await appendFile(filePath, `${JSON.stringify(record)}\n`, 'utf8')
  }

  async readDay(
    workspaceId: string,
    dateKey: string,
  ): Promise<PersistedObserverDayData> {
    if (!isValidDateKey(dateKey)) {
      return { tracks: [], idleIntervals: [] }
    }

    const filePath = this.resolveDayFilePath(workspaceId, dateKey)
    let content = ''

    try {
      content = await readFile(filePath, 'utf8')
    } catch {
      return { tracks: [], idleIntervals: [] }
    }

    const dayKey = `${workspaceId}:${dateKey}`
    const writtenKeys = this.getOrCreateWrittenKeys(dayKey)

    const tracksByAddon = new Map<
      string,
      {
        addonId: string
        addonName: string
        addonIconUrl?: string
        itemsById: Map<string, AddonObserverTimelineItem>
      }
    >()
    const idleByKey = new Map<string, SystemIdleIntervalSummary>()

    for (const rawLine of content.split('\n')) {
      const parsed = parseStoredLine(rawLine)
      if (!parsed) continue

      if (parsed.kind === 'idle') {
        const idleKey = `${parsed.interval.startedAt}:${parsed.interval.endedAt}`
        idleByKey.set(idleKey, parsed.interval)
        writtenKeys.set(`idle:${idleKey}`, '')
        continue
      }

      let track = tracksByAddon.get(parsed.addonId)
      if (!track) {
        track = {
          addonId: parsed.addonId,
          addonName: parsed.addonName,
          addonIconUrl: parsed.addonIconUrl,
          itemsById: new Map(),
        }
        tracksByAddon.set(parsed.addonId, track)
      }

      if (
        track.addonIconUrl === undefined &&
        parsed.addonIconUrl !== undefined
      ) {
        track.addonIconUrl = parsed.addonIconUrl
      }

      track.itemsById.set(parsed.item.itemId, parsed.item)
    }

    const tracks: AddonObserverTimelineTrackSummary[] = []
    for (const track of tracksByAddon.values()) {
      for (const item of track.itemsById.values()) {
        const key = `block:${track.addonId}:${item.itemId}`
        if (!writtenKeys.has(key)) writtenKeys.set(key, itemFingerprint(item))
      }

      const items = Array.from(track.itemsById.values()).sort(
        (a, b) =>
          new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
      )
      const totalSeconds = items.reduce(
        (sum, item) => sum + item.durationSeconds,
        0,
      )

      tracks.push({
        addonId: track.addonId,
        addonName: track.addonName,
        ...(track.addonIconUrl !== undefined
          ? { addonIconUrl: track.addonIconUrl }
          : {}),
        totalSeconds,
        items,
      })
    }

    const idleIntervals = Array.from(idleByKey.values()).sort(
      (a, b) =>
        new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
    )

    return { tracks, idleIntervals }
  }

  async pruneBefore(
    workspaceId: string,
    cutoffDateKey: string,
  ): Promise<number> {
    if (!isValidDateKey(cutoffDateKey)) return 0

    const workspaceDir = path.join(
      this.baseDir,
      sanitizeWorkspaceSegment(workspaceId),
    )

    let files: string[] = []
    try {
      files = await readdir(workspaceDir)
    } catch {
      return 0
    }

    let removed = 0
    for (const file of files) {
      if (!file.endsWith('.jsonl')) continue
      const fileDateKey = file.slice(0, -'.jsonl'.length)
      if (!isValidDateKey(fileDateKey)) continue
      if (fileDateKey >= cutoffDateKey) continue

      try {
        await unlink(path.join(workspaceDir, file))
        removed += 1
      } catch {
        // Ignore transient unlink errors
      }
    }

    return removed
  }

  private resolveDayFilePath(workspaceId: string, dateKey: string): string {
    return path.join(
      this.baseDir,
      sanitizeWorkspaceSegment(workspaceId),
      `${dateKey}.jsonl`,
    )
  }

  private getOrCreateWrittenKeys(dayKey: string): Map<string, string> {
    let keys = this.writtenKeysByDay.get(dayKey)
    if (keys === undefined) {
      keys = new Map()
      this.writtenKeysByDay.set(dayKey, keys)
    }
    return keys
  }
}
