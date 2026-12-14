import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { FileObserverTimelineRepository } from './FileObserverTimelineRepository'

describe('FileObserverTimelineRepository', () => {
  let tempDir = ''
  let repository: FileObserverTimelineRepository

  beforeEach(async () => {
    tempDir = await mkdtemp(path.join(os.tmpdir(), 'rastro-observer-timeline-'))
    repository = new FileObserverTimelineRepository(tempDir)
  })

  afterEach(async () => {
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true })
    }
  })

  it('persists completed blocks per day, deduplicates by itemId and ignores live-* items', async () => {
    const items = [
      {
        itemId: 'ww-1',
        title: 'chrome — GitHub',
        subtitle: 'Capturado (10 min)',
        startedAt: '2026-12-01T10:00:00.000Z',
        endedAt: '2026-12-01T10:10:00.000Z',
        durationSeconds: 600,
        availableActions: [],
      },
      {
        itemId: 'live-12345',
        title: 'Code — active',
        subtitle: 'Em foco agora',
        startedAt: '2026-12-01T10:10:00.000Z',
        endedAt: '2026-12-01T10:12:00.000Z',
        durationSeconds: 120,
        availableActions: [],
      },
    ]

    await repository.appendBlocks(
      'ws-1',
      '2026-12-01',
      'window-watcher',
      'Window Watcher',
      undefined,
      items,
    )
    // Duplicate append should be ignored
    await repository.appendBlocks(
      'ws-1',
      '2026-12-01',
      'window-watcher',
      'Window Watcher',
      undefined,
      items,
    )

    // Read from a fresh instance to verify real disk persistence
    const freshRepo = new FileObserverTimelineRepository(tempDir)
    const day = await freshRepo.readDay('ws-1', '2026-12-01')

    expect(day.tracks).toHaveLength(1)
    expect(day.tracks[0]?.addonId).toBe('window-watcher')
    expect(day.tracks[0]?.items).toHaveLength(1)
    expect(day.tracks[0]?.items[0]?.itemId).toBe('ww-1')
    expect(day.tracks[0]?.totalSeconds).toBe(600)
  })

  it('persists idle intervals and isolates workspaces and dates', async () => {
    await repository.appendIdleInterval('ws-1', '2026-12-01', {
      startedAt: '2026-12-01T12:00:00.000Z',
      endedAt: '2026-12-01T12:15:00.000Z',
      durationSeconds: 900,
    })

    const ws1Day = await repository.readDay('ws-1', '2026-12-01')
    const ws1OtherDay = await repository.readDay('ws-1', '2026-11-30')
    const ws2Day = await repository.readDay('ws-2', '2026-12-01')

    expect(ws1Day.idleIntervals).toHaveLength(1)
    expect(ws1Day.idleIntervals[0]?.durationSeconds).toBe(900)
    expect(ws1OtherDay.idleIntervals).toHaveLength(0)
    expect(ws2Day.idleIntervals).toHaveLength(0)
  })

  it('serializes writes and upserts a captured call by its stable item ID', async () => {
    const day = '2026-12-13'
    const item = {
      itemId: 'meet-live-1',
      title: 'Google Meet',
      startedAt: `${day}T10:00:00Z`,
      endedAt: `${day}T10:24:00Z`,
      durationSeconds: 1440,
      availableActions: [],
    }
    const append = (
      target: FileObserverTimelineRepository,
      items: readonly (typeof item)[],
    ) =>
      target.appendBlocks(
        'ws-1',
        day,
        'rastrokit-meet',
        'Google Meet',
        undefined,
        items,
      )
    expect(
      await Promise.all([
        append(repository, [item]),
        append(repository, [item]),
      ]),
    ).toEqual([true, false])

    const reloaded = new FileObserverTimelineRepository(tempDir)
    expect(await append(reloaded, [item])).toBe(false)

    const enriched = { ...item, title: 'Daily' }
    expect(await append(reloaded, [enriched])).toBe(true)
    const dayData = await reloaded.readDay('ws-1', day)
    expect(dayData.tracks.flatMap((track) => track.items)).toEqual([enriched])
  })

  it('refreshes the event group of a previously captured item', async () => {
    const day = '2026-12-01'
    const item = {
      itemId: 'journal-1',
      title: 'Mudou o status da tarefa #42',
      startedAt: `${day}T10:00:00Z`,
      endedAt: `${day}T10:00:00Z`,
      durationSeconds: 0,
      availableActions: [],
    }
    await repository.appendBlocks('ws-1', day, 'addon', 'Addon', undefined, [
      item,
    ])
    const freshRepo = new FileObserverTimelineRepository(tempDir)
    await freshRepo.readDay('ws-1', day)

    const updatedItem = {
      ...item,
      eventGroup: { id: 'status', label: 'Mudanças de status' },
      subtitle: 'Tarefa #42 (Em revisão)',
    }
    await freshRepo.appendBlocks('ws-1', day, 'addon', 'Addon', undefined, [
      updatedItem,
    ])
    const result = await freshRepo.readDay('ws-1', day)
    expect(
      result.tracks.find((track) => track.addonId === 'addon')?.items,
    ).toEqual([updatedItem])
  })

  it('prunes files older than cutoffDateKey', async () => {
    await repository.appendIdleInterval('ws-1', '2026-10-01', {
      startedAt: '2026-10-01T12:00:00.000Z',
      endedAt: '2026-10-01T12:05:00.000Z',
      durationSeconds: 300,
    })
    await repository.appendIdleInterval('ws-1', '2026-12-01', {
      startedAt: '2026-12-01T12:00:00.000Z',
      endedAt: '2026-12-01T12:05:00.000Z',
      durationSeconds: 300,
    })

    const removed = await repository.pruneBefore('ws-1', '2026-11-01')
    expect(removed).toBe(1)

    const oldDay = await repository.readDay('ws-1', '2026-10-01')
    const recentDay = await repository.readDay('ws-1', '2026-12-01')
    expect(oldDay.idleIntervals).toHaveLength(0)
    expect(recentDay.idleIntervals).toHaveLength(1)
  })
})
