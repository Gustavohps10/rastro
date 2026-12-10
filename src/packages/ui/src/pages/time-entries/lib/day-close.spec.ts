import type {
  AddonObserverTimelineItem,
  AddonObserverTimelineSnapshot,
} from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import { buildDayCloseContext, resolveDayCloseDrafts } from './day-close'

const dayStart = new Date('2026-12-09T00:00:00Z')
const dayEnd = new Date('2026-12-10T00:00:00Z')

function item(
  itemId: string,
  start: string,
  end: string,
): AddonObserverTimelineItem {
  return {
    itemId,
    title: 'Review #81129',
    startedAt: `2026-12-09T${start}Z`,
    endedAt: `2026-12-09T${end}Z`,
    durationSeconds: 300,
    availableActions: [],
  }
}

const timeline: AddonObserverTimelineSnapshot = {
  date: '2026-12-09',
  idleIntervals: [],
  tracks: [
    {
      addonId: 'rastrokit-window-watcher',
      addonName: 'Window Watcher',
      totalSeconds: 0,
      items: [
        item('first', '13:00:00', '13:18:00'),
        item('second', '13:30:00', '13:40:00'),
        item('live-1', '14:50:00', '14:55:00'),
      ],
    },
    {
      addonId: 'gitlab-addon',
      addonName: 'GitLab',
      totalSeconds: 300,
      items: [item('approval', '13:18:00', '13:23:00')],
    },
  ],
}

const task: SyncTaskRxDBDTO = {
  id: 'connection::81129',
  sourceId: '81129',
  connectionInstanceId: 'connection',
  dataSourceId: 'provider',
  _deleted: false,
  syncStatus: 'synced',
  lastPulledAt: null,
  lastPushedAt: null,
  lastReconciledAt: null,
  title: 'Review task',
  status: { id: 'open', name: 'Open' },
  createdAt: dayStart.toISOString(),
  updatedAt: dayStart.toISOString(),
  timeEntryIds: [],
}

describe('day closing context', () => {
  it('keeps GitLab events as context and excludes active and already logged time', () => {
    const context = buildDayCloseContext(
      timeline,
      [
        {
          id: 'existing',
          startDate: '2026-12-09T13:30:00Z',
          endDate: '2026-12-09T13:40:00Z',
          timeSpentSeconds: 600,
          pauseSeconds: 0,
          status: 'suggestion',
          createdAt: dayStart.toISOString(),
        },
      ],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    expect(context.blocks.map((block) => block.seconds)).toEqual([1080])
    expect(context.events.map((event) => event.source)).toEqual(['GitLab'])
    expect(context.covered).toBe(1)
  })

  it('accepts only known blocks and tasks and prevents a block from being claimed twice', () => {
    const context = buildDayCloseContext(
      timeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )
    const proposal = {
      blockId: 'b1',
      taskKey: 't1',
      description: 'Reviewed',
      reason: 'Task reference',
    }
    const drafts = resolveDayCloseDrafts(
      [
        { ...proposal, blockId: 'invented' },
        { ...proposal, taskKey: 'unknown' },
        proposal,
        proposal,
      ],
      context,
    )

    expect(drafts).toHaveLength(1)
    expect(drafts).toContainEqual(
      expect.objectContaining({
        task,
        block: expect.objectContaining({ seconds: 1080 }),
      }),
    )
  })
})
