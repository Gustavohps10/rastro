import type {
  AddonObserverTimelineItem,
  AddonObserverTimelineSnapshot,
  CorePunchDay,
  TimeEntryRecordDTO,
} from '@rastrokit/application'
import { describe, expect, it } from 'vitest'

import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'

import {
  buildDayCloseContext,
  buildDayClosePrompt,
  buildPunchContextSummary,
  buildRecurringTaskMetadataMap,
  buildTaskEvidenceSummaryMap,
  consolidateTimelineBlocks,
  resolveDayCloseDrafts,
  sanitizeSuggestedComment,
  summarizeDayCloseResult,
} from './day-close'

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
      addonId: 'watcher-addon',
      addonName: 'Window Watcher',
      totalSeconds: 0,
      items: [
        {
          ...item('first', '13:00:00', '13:18:00'),
          metadata: { durationMeasured: true },
        },
        {
          ...item('second', '13:30:00', '13:40:00'),
          metadata: { durationMeasured: true },
        },
        {
          ...item('live-1', '14:50:00', '14:55:00'),
          metadata: { durationMeasured: true, isLive: true },
        },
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
  it('passes the captured event type and English summary to agents', () => {
    const metadata = {
      correlationKey: '#81129',
      eventType: 'issue_journal_entry',
      hasNote: true,
      newStatus: 'Aguardando Teste',
      summary:
        'Changed the status of issue #81129 to "Aguardando Teste". The history entry includes a note.',
    }
    const context = buildDayCloseContext(
      {
        ...timeline,
        tracks: [
          {
            addonId: 'redmine-addon',
            addonName: 'Redmine',
            totalSeconds: 0,
            items: [{ ...item('journal-1', '14:45:00', '14:45:00'), metadata }],
          },
        ],
      },
      [],
      {},
      dayStart,
      dayEnd,
    )

    expect(context.events).toMatchObject([
      {
        key: '#81129',
        eventType: metadata.eventType,
        hasNote: true,
        newStatus: 'Aguardando Teste',
        summary: metadata.summary,
      },
    ])
    expect(buildDayClosePrompt(timeline.date, context, '')).toContain(
      JSON.stringify(context.events),
    )
  })

  it('keeps GitLab events as context, excludes confirmed logged time, and keeps pending suggestions visible', () => {
    const context = buildDayCloseContext(
      timeline,
      [
        {
          id: 'confirmed-1',
          startDate: '2026-12-09T13:30:00Z',
          endDate: '2026-12-09T13:40:00Z',
          timeSpentSeconds: 600,
          pauseSeconds: 0,
          status: 'finished',
          createdAt: dayStart.toISOString(),
        },
        {
          id: 'pending-sug-1',
          startDate: '2026-12-09T13:00:00Z',
          endDate: '2026-12-09T13:18:00Z',
          timeSpentSeconds: 1080,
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
    const resolution = resolveDayCloseDrafts(
      [
        { ...proposal, blockId: 'invented' },
        { ...proposal, taskKey: 'unknown' },
        proposal,
        proposal,
      ],
      context,
    )

    expect(resolution).toMatchObject({
      unknownBlocks: 1,
      unknownTasks: 1,
      overlaps: 1,
    })
    expect(resolution.drafts).toHaveLength(1)
    expect(resolution.drafts).toContainEqual(
      expect.objectContaining({
        task,
        block: expect.objectContaining({ seconds: 1080 }),
      }),
    )
    expect(summarizeDayCloseResult(context, resolution)).toContain(
      'tarefa fora da lista enviada',
    )
  })

  it('explains when the observer provided events but no measured intervals', () => {
    const context = buildDayCloseContext(
      {
        ...timeline,
        tracks: timeline.tracks.filter(
          (track) => track.addonId === 'gitlab-addon',
        ),
      },
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )
    expect(
      summarizeDayCloseResult(context, resolveDayCloseDrafts([], context)),
    ).toBe(
      'Nenhum intervalo medido ficou disponível para sugerir horas. Eventos pontuais recebidos do Observar: 1.',
    )
  })

  it('consolidates multiple blockIds into a single suggestion draft', () => {
    const multiTimeline: AddonObserverTimelineSnapshot = {
      ...timeline,
      tracks: [
        {
          addonId: 'watcher-addon',
          addonName: 'Window Watcher',
          totalSeconds: 0,
          items: [
            {
              ...item('first', '09:00:00', '09:10:00'),
              metadata: { durationMeasured: true },
            },
            {
              ...item('second', '09:15:00', '09:25:00'),
              metadata: { durationMeasured: true },
            },
          ],
        },
      ],
    }

    const context = buildDayCloseContext(
      multiTimeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'b1',
          blockIds: ['b1', 'b2'],
          taskKey: 't1',
          description: 'Desenvolvimento contínuo',
          reason: 'Mesma tarefa em sequência',
        },
      ],
      context,
    )

    expect(resolution.drafts).toHaveLength(1)
    expect(resolution.drafts[0]?.block).toMatchObject({
      id: 'b1+b2',
      start: '2026-12-09T09:00:00.000Z',
      end: '2026-12-09T09:25:00.000Z',
      seconds: 1200,
    })
  })

  it('pre-consolidates 450+ noisy blocks before capping so evening intervals survive', () => {
    const denseItems: AddonObserverTimelineItem[] = []
    for (let idx = 0; idx < 450; idx += 1) {
      const startMs = dayStart.getTime() + 8 * 3600_000 + idx * 10_000
      denseItems.push({
        itemId: `morning-${idx}`,
        title: 'Dev #81129 — Editor Principal',
        startedAt: new Date(startMs).toISOString(),
        endedAt: new Date(startMs + 10_000).toISOString(),
        durationSeconds: 10,
        availableActions: [],
        metadata: { durationMeasured: true },
      })
    }

    denseItems.push({
      itemId: 'evening-block',
      title: 'Fix #99001 — Revisão final',
      startedAt: '2026-12-09T21:00:00.000Z',
      endedAt: '2026-12-09T21:30:00.000Z',
      durationSeconds: 1800,
      availableActions: [],
      metadata: { durationMeasured: true },
    })

    const denseTimeline: AddonObserverTimelineSnapshot = {
      ...timeline,
      tracks: [
        {
          addonId: 'watcher-addon',
          addonName: 'Window Watcher',
          totalSeconds: 6300,
          items: denseItems,
        },
      ],
    }

    const context = buildDayCloseContext(
      denseTimeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    expect(context.blocks.length).toBeLessThan(10)
    expect(context.blocks.some((b) => b.title.includes('#99001'))).toBe(true)
  })

  it('bridges micro-interruptions <= 120s without #ID inside consecutive work on the same ticket', () => {
    const consolidated = consolidateTimelineBlocks([
      {
        id: 'raw-1',
        title: 'Dev #81249',
        source: 'vscode',
        start: '2026-12-09T09:00:00.000Z',
        end: '2026-12-09T09:10:00.000Z',
        seconds: 600,
      },
      {
        id: 'raw-2',
        title: 'Terminal',
        source: 'terminal',
        start: '2026-12-09T09:10:00.000Z',
        end: '2026-12-09T09:10:45.000Z',
        seconds: 45,
      },
      {
        id: 'raw-3',
        title: 'Ajuste #81249',
        source: 'vscode',
        start: '2026-12-09T09:10:45.000Z',
        end: '2026-12-09T09:20:00.000Z',
        seconds: 555,
      },
    ])

    expect(consolidated).toHaveLength(1)
    expect(consolidated[0]).toMatchObject({
      id: 'b1',
      start: '2026-12-09T09:00:00.000Z',
      end: '2026-12-09T09:20:00.000Z',
      seconds: 1200,
    })
  })

  it('sanitizes database names, hashes, paths and URLs while preserving #ID', () => {
    const dirty =
      'Ajuste #81249 em Projeto.backend na tabela dbo.FaturaPedido (commit a1b2c3d4e5f6) visto em C:\\repo\\file.ts e https://git.local/mr/12'
    const clean = sanitizeSuggestedComment(dirty)

    expect(clean).toContain('#81249')
    expect(clean).not.toContain('FaturaPedido')
    expect(clean).not.toContain('a1b2c3d4e5f6')
    expect(clean).not.toContain('C:\\repo')
    expect(clean).not.toContain('https://')
    expect(clean).not.toContain('Projeto.backend')

    const sensitiveOnlyTimeline: AddonObserverTimelineSnapshot = {
      ...timeline,
      tracks: [
        {
          addonId: 'watcher-addon',
          addonName: 'Window Watcher',
          totalSeconds: 0,
          items: [
            {
              ...item('only-sensitive', '09:00:00', '09:10:00'),
              metadata: { durationMeasured: true },
            },
          ],
        },
      ],
    }

    const context = buildDayCloseContext(
      sensitiveOnlyTimeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'b1',
          taskKey: 't1',
          description: 'https://git.local/interno/commit/a1b2c3d4',
          reason: 'C:\\segredo\\arquivo.sql',
        },
      ],
      context,
    )

    expect(resolution.drafts[0]?.description).toBe('')
    expect(resolution.drafts[0]?.reason).toBe('Associação sugerida pela IA.')
  })

  it('evaluates punch days by user habit without hardcoded office hours', () => {
    expect(buildPunchContextSummary('2026-12-09', []).status).toBe('none')

    const nightHabitDays: CorePunchDay[] = [
      {
        date: '2026-12-07',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 0,
        marks: [
          {
            id: 'm1',
            kind: 'clock_in',
            timestamp: '2026-12-07T22:00:00',
            source: 'provider',
          },
          {
            id: 'm2',
            kind: 'clock_out',
            timestamp: '2026-12-08T06:00:00',
            source: 'provider',
          },
        ],
      },
      {
        date: '2026-12-08',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 0,
        marks: [
          {
            id: 'm3',
            kind: 'clock_in',
            timestamp: '2026-12-08T22:00:00',
            source: 'provider',
          },
          {
            id: 'm4',
            kind: 'clock_out',
            timestamp: '2026-12-09T06:00:00',
            source: 'provider',
          },
        ],
      },
      {
        date: '2026-12-09',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 0,
        marks: [
          {
            id: 'm5',
            kind: 'clock_in',
            timestamp: '2026-12-09T22:00:00',
            source: 'provider',
          },
          {
            id: 'm6',
            kind: 'clock_out',
            timestamp: '2026-12-10T06:00:00',
            source: 'provider',
          },
        ],
      },
    ]

    expect(buildPunchContextSummary('2026-12-09', nightHabitDays).status).toBe(
      'ok',
    )

    const missingTarget = buildPunchContextSummary('2026-12-10', nightHabitDays)
    expect(missingTarget.status).toBe('missing')

    const partialHabitDay: CorePunchDay[] = [
      {
        date: '2026-12-07',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 3600,
        marks: [
          {
            id: 'a1',
            kind: 'clock_in',
            timestamp: '2026-12-07T08:00:00',
            source: 'provider',
          },
          {
            id: 'a2',
            kind: 'break_start',
            timestamp: '2026-12-07T12:00:00',
            source: 'provider',
          },
          {
            id: 'a3',
            kind: 'break_end',
            timestamp: '2026-12-07T13:00:00',
            source: 'provider',
          },
          {
            id: 'a4',
            kind: 'clock_out',
            timestamp: '2026-12-07T17:00:00',
            source: 'provider',
          },
        ],
      },
      {
        date: '2026-12-08',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 3600,
        marks: [
          {
            id: 'b1',
            kind: 'clock_in',
            timestamp: '2026-12-08T08:00:00',
            source: 'provider',
          },
          {
            id: 'b2',
            kind: 'break_start',
            timestamp: '2026-12-08T12:00:00',
            source: 'provider',
          },
          {
            id: 'b3',
            kind: 'break_end',
            timestamp: '2026-12-08T13:00:00',
            source: 'provider',
          },
          {
            id: 'b4',
            kind: 'clock_out',
            timestamp: '2026-12-08T17:00:00',
            source: 'provider',
          },
        ],
      },
      {
        date: '2026-12-09',
        dayStatus: 'normal',
        workedSeconds: 14400,
        breakSeconds: 0,
        marks: [
          {
            id: 'c1',
            kind: 'clock_in',
            timestamp: '2026-12-09T08:00:00',
            source: 'provider',
          },
          {
            id: 'c2',
            kind: 'break_start',
            timestamp: '2026-12-09T12:00:00',
            source: 'provider',
          },
        ],
      },
    ]

    const incompleteDay = buildPunchContextSummary(
      '2026-12-09',
      partialHabitDay,
    )
    expect(incompleteDay.status).toBe('incoherent')
    expect(incompleteDay.incoherenceReason).toContain(
      'hábito recente (4 batidas/dia)',
    )

    const flaggedIncompleteDay = buildPunchContextSummary('2026-12-09', [
      {
        date: '2026-12-09',
        dayStatus: 'incomplete',
        workedSeconds: 14400,
        breakSeconds: 0,
        marks: [
          {
            id: 'd1',
            kind: 'clock_in',
            timestamp: '2026-12-09T08:00:00',
            source: 'provider',
          },
          {
            id: 'd2',
            kind: 'clock_out',
            timestamp: '2026-12-09T12:00:00',
            source: 'provider',
          },
        ],
      },
    ])
    expect(flaggedIncompleteDay.status).toBe('incoherent')

    const duplicateMarksDay = buildPunchContextSummary('2026-12-09', [
      {
        date: '2026-12-09',
        dayStatus: 'normal',
        workedSeconds: 28800,
        breakSeconds: 3600,
        marks: [
          {
            id: 'dup-1',
            kind: 'clock_in',
            timestamp: '2026-12-09T08:00:00',
            source: 'provider',
          },
          {
            id: 'dup-2',
            kind: 'clock_in',
            timestamp: '2026-12-09T08:02:00',
            source: 'provider',
          },
          {
            id: 'dup-3',
            kind: 'break_start',
            timestamp: '2026-12-09T12:00:00',
            source: 'provider',
          },
          {
            id: 'dup-4',
            kind: 'clock_out',
            timestamp: '2026-12-09T17:00:00',
            source: 'provider',
          },
        ],
      },
    ])
    expect(duplicateMarksDay.status).toBe('incoherent')
    expect(duplicateMarksDay.incoherenceReason).toContain('duplicada')

    const extraMarksDay = buildPunchContextSummary('2026-12-09', [
      ...partialHabitDay.filter((item) => item.date !== '2026-12-09'),
      {
        date: '2026-12-09',
        dayStatus: 'normal',
        workedSeconds: 30000,
        breakSeconds: 3600,
        marks: [
          {
            id: 'ex-1',
            kind: 'clock_in',
            timestamp: '2026-12-09T08:00:00',
            source: 'provider',
          },
          {
            id: 'ex-2',
            kind: 'break_start',
            timestamp: '2026-12-09T10:00:00',
            source: 'provider',
          },
          {
            id: 'ex-3',
            kind: 'break_end',
            timestamp: '2026-12-09T10:15:00',
            source: 'provider',
          },
          {
            id: 'ex-4',
            kind: 'break_start',
            timestamp: '2026-12-09T12:00:00',
            source: 'provider',
          },
          {
            id: 'ex-5',
            kind: 'break_end',
            timestamp: '2026-12-09T13:00:00',
            source: 'provider',
          },
          {
            id: 'ex-6',
            kind: 'clock_out',
            timestamp: '2026-12-09T18:00:00',
            source: 'provider',
          },
        ],
      },
    ])
    expect(extraMarksDay.status).toBe('incoherent')
    expect(extraMarksDay.incoherenceReason).toContain('acima do hábito recente')
  })

  it('preserves afternoon blocks beyond 200 distinct items and resolves localStart/localEnd extensions safely', () => {
    const distinctMorningItems: AddonObserverTimelineItem[] = []

    for (let idx = 0; idx < 220; idx += 1) {
      const startMs = dayStart.getTime() + 8 * 3600_000 + idx * 90_000
      distinctMorningItems.push({
        itemId: `unique-${idx}`,
        title: `Janela distinta ${idx}`,
        startedAt: new Date(startMs).toISOString(),
        endedAt: new Date(startMs + 25_000).toISOString(),
        durationSeconds: 25,
        availableActions: [],
        metadata: { durationMeasured: true },
      })
    }

    distinctMorningItems.push({
      itemId: 'late-afternoon-1',
      title: 'Merge #81824 — Ajuste final da tarde',
      startedAt: '2026-12-09T17:10:00.000Z',
      endedAt: '2026-12-09T17:50:00.000Z',
      durationSeconds: 2400,
      availableActions: [],
      metadata: { durationMeasured: true },
    })

    const fullDayContext = buildDayCloseContext(
      {
        ...timeline,
        tracks: [
          {
            addonId: 'watcher-addon',
            addonName: 'Window Watcher',
            totalSeconds: 7900,
            items: distinctMorningItems,
          },
        ],
      },
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    expect(fullDayContext.blocks.some((b) => b.title.includes('#81824'))).toBe(
      true,
    )

    const existingEntriesById = new Map([
      [
        'entry-1',
        {
          id: 'entry-1',
          taskId: '81129',
          startDate: '2026-12-09T09:00:00',
          endDate: '2026-12-09T10:00:00',
          timeSpentSeconds: 3600,
          pauseSeconds: 0,
          status: 'finished' as const,
          createdAt: '2026-12-09T10:00:00',
        },
      ],
      [
        'running-1',
        {
          id: 'running-1',
          taskId: '81129',
          startDate: '2026-12-09T14:00:00',
          timeSpentSeconds: 1200,
          pauseSeconds: 0,
          status: 'running' as const,
          createdAt: '2026-12-09T14:00:00',
        },
      ],
    ])

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'entry:entry-1',
          taskKey: 't1',
          operation: 'extend',
          targetEntryId: 'entry-1',
          localStart: '09:00',
          localEnd: '12:00',
          description: 'Continuação contínua #81129',
          reason: 'Mais 2 horas no mesmo contexto',
        },
        {
          blockId: 'entry:running-1',
          taskKey: 't1',
          operation: 'extend',
          targetEntryId: 'running-1',
          localStart: '14:00',
          localEnd: '15:00',
          description: 'Timer ativo',
          reason: 'Não deve estender running',
        },
        {
          blockId: 'entry:running-1',
          taskKey: 't1',
          operation: 'keep',
          targetEntryId: 'running-1',
          localStart: '14:00',
          localEnd: '14:20',
          description: 'Timer ativo via keep',
          reason: 'Também deve ser protegido contra keep destravado',
        },
      ],
      fullDayContext,
      undefined,
      { date: '2026-12-09', existingEntriesById },
    )

    expect(resolution.drafts).toHaveLength(1)
    expect(resolution.drafts[0]).toMatchObject({
      operation: 'extend',
      targetEntryId: 'entry-1',
      originalSeconds: 3600,
      block: { seconds: 10800 },
    })
  })

  it('preserves recurring tasks from recentEntries inside candidates even when workspace has > 100 tasks', () => {
    const manyTasks: Record<string, SyncTaskRxDBDTO> = {}

    for (let idx = 1; idx <= 115; idx += 1) {
      const id = `connection::${idx}`
      manyTasks[id] = {
        ...task,
        id,
        sourceId: String(idx),
        title: `Tarefa recente ${idx}`,
        updatedAt: `2026-12-09T10:${String(idx % 60).padStart(2, '0')}:00.000Z`,
      }
    }

    const supportTask: SyncTaskRxDBDTO = {
      ...task,
      id: 'connection::81147',
      sourceId: '81147',
      title: 'APOIO ENTRE MEMBROS DO TIME',
      updatedAt: '2025-01-01T00:00:00.000Z',
    }
    manyTasks[supportTask.id] = supportTask

    const context = buildDayCloseContext(
      timeline,
      [],
      manyTasks,
      dayStart,
      dayEnd,
      [
        {
          id: 'recent-support',
          taskId: '81147',
          connectionInstanceId: 'connection',
          startDate: '2026-12-08T14:00:00.000Z',
          endDate: '2026-12-08T14:30:00.000Z',
          timeSpentSeconds: 1800,
          pauseSeconds: 0,
          status: 'finished',
          createdAt: '2026-12-08T14:30:00.000Z',
        },
      ],
    )

    const candidateSourceIds = Array.from(context.tasks.values()).map(
      (item) => item.sourceId,
    )
    expect(candidateSourceIds).toContain('81147')
  })

  it('promotes Discord voice calls with real duration to blocks instead of point events', () => {
    const voiceTimeline: AddonObserverTimelineSnapshot = {
      date: '2026-12-28',
      idleIntervals: [],
      tracks: [
        {
          addonId: 'rastrokit-discord',
          addonName: 'Discord Presence',
          totalSeconds: 283,
          items: [
            {
              itemId: 'discord-call-1798457364459-1798457647093',
              title: 'ERP - #Voz 1',
              subtitle: 'Chamada de voz Discord',
              startedAt: '2026-12-09T11:29:24.459Z',
              endedAt: '2026-12-09T11:34:07.459Z',
              durationSeconds: 283,
              availableActions: [],
            },
          ],
        },
        {
          addonId: 'rastrokit-gitlab',
          addonName: 'GitLab',
          totalSeconds: 300,
          items: [
            {
              ...item('gitlab-evt-1', '12:50:00', '12:55:00'),
              metadata: { category: 'git_push', correlationKey: '#81129' },
            },
          ],
        },
      ],
    }

    const context = buildDayCloseContext(
      voiceTimeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )

    expect(context.blocks).toHaveLength(1)
    expect(context.blocks[0]).toMatchObject({
      title: 'ERP - #Voz 1',
      source: 'Discord Presence',
      seconds: 283,
    })
    expect(context.events).toHaveLength(1)
    expect(context.events[0]?.source).toBe('GitLab')
  })

  it('links task evidence, detects closed recurring tasks, and finds open successors', () => {
    const evidenceMap = buildTaskEvidenceSummaryMap(
      [
        {
          id: 'b1',
          title: 'chrome — #81129 Implementação',
          source: 'Window Watcher',
          start: '2026-12-09T13:00:00.000Z',
          end: '2026-12-09T13:20:00.000Z',
          seconds: 1200,
        },
      ],
      [{ title: 'Mesclou MR #81129', key: '#81129' }],
    )
    expect(evidenceMap.get('81129')).toMatchObject({
      observedSeconds: 1200,
      measuredBlocksCount: 1,
      explicitEventsCount: 1,
      hasExplicitEventToday: true,
    })

    const closedSupport: SyncTaskRxDBDTO = {
      ...task,
      id: 'connection::81147',
      sourceId: '81147',
      title: 'APOIO ENTRE MEMBROS DO TIME',
      status: { id: '3', name: 'Concluída' },
      updatedAt: '2026-12-01T10:00:00.000Z',
    }
    const openSuccessor: SyncTaskRxDBDTO = {
      ...task,
      id: 'connection::82010',
      sourceId: '82010',
      title: 'APOIO ENTRE MEMBROS DO TIME',
      status: { id: '2', name: 'Em andamento' },
      updatedAt: '2026-12-08T09:00:00.000Z',
    }

    const recurringMap = buildRecurringTaskMetadataMap({
      recentEntries: [
        {
          id: 'r1',
          taskId: '81147',
          connectionInstanceId: 'connection',
          startDate: '2026-12-08T12:00:00.000Z',
          endDate: '2026-12-08T12:30:00.000Z',
          timeSpentSeconds: 1800,
          pauseSeconds: 0,
          status: 'finished',
          createdAt: '2026-12-08T12:30:00.000Z',
        },
      ],
      candidateTasks: [closedSupport],
      allTasks: [closedSupport, openSuccessor],
      blockedTaskStatuses: ['Concluída'],
    })

    expect(recurringMap.get('connection::81147')).toEqual({
      isRecurringInHistory: true,
      recentEntriesCount: 1,
      blockedByQualityGate: true,
      possibleSuccessorRefs: ['82010'],
    })
  })

  it('resolves taskKey null proposals as taskless drafts without discarding them', () => {
    const context = buildDayCloseContext(
      timeline,
      [],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )
    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'b1',
          taskKey: null,
          activityId: null,
          description: 'Apoio entre membros do time no Discord',
          reason:
            'Tarefa recorrente fechada; usuário optou por deixar pendente sem tarefa.',
          operation: 'create',
          targetEntryId: null,
          localStart: '13:00',
          localEnd: '13:30',
        },
      ],
      context,
      undefined,
      { date: '2026-12-09' },
    )

    expect(resolution.unknownTasks).toBe(0)
    expect(resolution.drafts).toHaveLength(1)
    expect(resolution.drafts[0]).toMatchObject({
      task: null,
      description: 'Apoio entre membros do time no Discord',
      operation: 'create',
      block: { seconds: 1800 },
    })
  })

  it('preserves observed blocks overlapping confirmed entries when ignoreExistingEntries is enabled', () => {
    const confirmedEntry: TimeEntryRecordDTO = {
      id: 'confirmed-overlap',
      taskId: task.sourceId,
      connectionInstanceId: task.connectionInstanceId,
      startDate: '2026-12-09T13:00:00.000Z',
      endDate: '2026-12-09T13:20:00.000Z',
      timeSpentSeconds: 1200,
      pauseSeconds: 0,
      status: 'finished',
      createdAt: '2026-12-09T13:20:00.000Z',
    }

    const incremental = buildDayCloseContext(
      timeline,
      [confirmedEntry],
      { [task.id]: task },
      dayStart,
      dayEnd,
    )
    expect(incremental.covered).toBe(1)
    expect(incremental.blocks).toHaveLength(1)

    const rebuild = buildDayCloseContext(
      timeline,
      [confirmedEntry],
      { [task.id]: task },
      dayStart,
      dayEnd,
      [],
      { ignoreExistingEntries: true },
    )
    expect(rebuild.covered).toBe(0)
    expect(rebuild.blocks).toHaveLength(2)
  })

  it('attaches factual evidence proof (blocks, associated events, and punch windows) to resolved drafts', () => {
    const startBlock = new Date('2026-12-09T09:00:00')
    const endBlock = new Date('2026-12-09T10:00:00')
    const outsideStart = new Date('2026-12-09T19:00:00')
    const outsideEnd = new Date('2026-12-09T19:30:00')
    const eventAt = new Date('2026-12-09T09:45:00')

    const localDayStart = new Date('2026-12-09T00:00:00')
    const localDayEnd = new Date('2026-12-09T23:59:59')

    const localTimeline: AddonObserverTimelineSnapshot = {
      rangeStart: localDayStart.toISOString(),
      rangeEnd: localDayEnd.toISOString(),
      idleIntervals: [],
      tracks: [
        {
          addonId: 'discord',
          addonName: 'Discord Presence',
          items: [
            {
              itemId: 'call-1',
              title: '#Voz 1 — Alinhamento #42',
              startedAt: startBlock.toISOString(),
              endedAt: endBlock.toISOString(),
              durationSeconds: 3600,
              metadata: { category: 'voice_call', durationMeasured: true },
            },
            {
              itemId: 'work-outside',
              title: 'Ajuste #42',
              startedAt: outsideStart.toISOString(),
              endedAt: outsideEnd.toISOString(),
              durationSeconds: 1800,
            },
          ],
        },
        {
          addonId: 'gitlab',
          addonName: 'GitLab',
          items: [
            {
              itemId: 'mr-1',
              title: 'MR !91 relacionado a #42',
              startedAt: eventAt.toISOString(),
              referenceKey: '42',
            },
          ],
        },
      ],
    }

    const context = buildDayCloseContext(
      localTimeline,
      [],
      { [task.id]: task },
      localDayStart,
      localDayEnd,
    )

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'b1',
          taskKey: 't1',
          activityId: null,
          description: 'Alinhamento técnico #42',
          reason: 'Chamada e MR associados no período da manhã.',
          operation: 'create',
          targetEntryId: null,
          localStart: '09:00',
          localEnd: '10:00',
        },
        {
          blockId: 'b2',
          taskKey: 't1',
          activityId: null,
          description: 'Ajuste complementar #42',
          reason: 'Trabalho após o expediente.',
          operation: 'create',
          targetEntryId: null,
          localStart: '19:00',
          localEnd: '19:30',
        },
      ],
      context,
      undefined,
      {
        date: '2026-12-09',
        punchContext: {
          status: 'ok',
          incoherenceReason: null,
          recentHabitDays: [],
          targetDay: {
            date: '2026-12-09',
            marksCount: 2,
            workedSeconds: 14400,
            marks: [
              { time: '08:05', kind: 'in', source: 'provider' },
              { time: '12:05', kind: 'out', source: 'provider' },
            ],
          },
        },
      },
    )

    expect(resolution.drafts).toHaveLength(2)

    const morningDraft = resolution.drafts[0]
    expect(morningDraft.evidence).toMatchObject({
      punch: {
        status: 'within',
        matchedWindows: ['08:05–12:05'],
      },
    })
    expect(morningDraft.evidence?.blocks).toEqual([
      {
        id: 'b1',
        source: 'Discord Presence',
        title: '#Voz 1 — Alinhamento #42',
        startTime: '09:00',
        endTime: '10:00',
        seconds: 3600,
      },
    ])
    expect(morningDraft.evidence?.events).toEqual([
      {
        source: 'GitLab',
        title: 'MR !91 relacionado a #42',
        time: '09:45',
        key: null,
      },
    ])

    const eveningDraft = resolution.drafts[1]
    expect(eveningDraft.evidence?.punch).toEqual({
      status: 'outside',
      matchedWindows: [],
    })
  })

  it('detecta inversão de batidas pelo histórico habitual e turno aberto até o horário atual quando falta a entrada inicial', () => {
    const habitDay = (date: string): CorePunchDay => ({
      date,
      dayStatus: 'normal',
      workedSeconds: 28800,
      breakSeconds: 5400,
      expectedWorkSeconds: 28800,
      marks: [
        {
          id: `${date}-1`,
          kind: 'entry',
          timestamp: new Date(`${date}T08:00:00`).toISOString(),
          source: 'provider',
        },
        {
          id: `${date}-2`,
          kind: 'exit',
          timestamp: new Date(`${date}T12:00:00`).toISOString(),
          source: 'provider',
        },
        {
          id: `${date}-3`,
          kind: 'entry',
          timestamp: new Date(`${date}T13:30:00`).toISOString(),
          source: 'provider',
        },
        {
          id: `${date}-4`,
          kind: 'exit',
          timestamp: new Date(`${date}T17:30:00`).toISOString(),
          source: 'provider',
        },
      ],
    })

    const todayWithForgottenMorningEntry: CorePunchDay = {
      date: '2026-12-29',
      dayStatus: 'normal',
      workedSeconds: 5400,
      breakSeconds: 0,
      expectedWorkSeconds: 28800,
      marks: [
        {
          id: 'today-1',
          kind: 'entry',
          timestamp: new Date('2026-12-29T12:00:00').toISOString(),
          source: 'provider',
        },
        {
          id: 'today-2',
          kind: 'exit',
          timestamp: new Date('2026-12-29T13:30:00').toISOString(),
          source: 'provider',
        },
      ],
    }

    const summary = buildPunchContextSummary(
      '2026-12-29',
      [
        todayWithForgottenMorningEntry,
        habitDay('2026-12-28'),
        habitDay('2026-12-26'),
      ],
      { now: new Date('2026-12-29T14:00:00') },
    )

    expect(summary.status).toBe('incoherent')
    expect(summary.isToday).toBe(true)
    expect(summary.currentLocalTime).toBe('14:00')
    expect(summary.habitAlignment).toMatchObject({
      typicalMarksCount: 4,
      shiftedParityDetected: true,
      missingPastSlotTimes: ['08:00'],
      pendingFutureSlotTimes: ['17:30'],
      openShiftUpToCurrentTime: true,
    })
    expect(summary.incoherenceReason).toContain('14:00')
    expect(summary.incoherenceReason).toContain('08:00')

    const todayInProgressNormally: CorePunchDay = {
      date: '2026-12-29',
      dayStatus: 'incomplete',
      workedSeconds: 14400,
      breakSeconds: 5400,
      expectedWorkSeconds: 28800,
      marks: [
        {
          id: 'ok-1',
          kind: 'entry',
          timestamp: new Date('2026-12-29T08:00:00').toISOString(),
          source: 'provider',
        },
        {
          id: 'ok-2',
          kind: 'exit',
          timestamp: new Date('2026-12-29T12:00:00').toISOString(),
          source: 'provider',
        },
        {
          id: 'ok-3',
          kind: 'entry',
          timestamp: new Date('2026-12-29T13:30:00').toISOString(),
          source: 'provider',
        },
      ],
    }

    const normalSummary = buildPunchContextSummary(
      '2026-12-29',
      [todayInProgressNormally, habitDay('2026-12-28'), habitDay('2026-12-26')],
      { now: new Date('2026-12-29T14:00:00') },
    )

    expect(normalSummary.habitAlignment).toMatchObject({
      shiftedParityDetected: false,
      missingPastSlotTimes: [],
      pendingFutureSlotTimes: ['17:30'],
      openShiftUpToCurrentTime: true,
    })
    expect(normalSummary.incoherenceReason).toContain('14:00')
  })

  it('promove sugestões pendentes com duração real medida (ex.: Discord Presence) para blocks factuais sem promover palpites de duração zero', () => {
    const emptySnapshot: AddonObserverTimelineSnapshot = {
      tracks: [],
      idleIntervals: [],
    }

    const entries: TimeEntryRecordDTO[] = [
      {
        id: 'discord-voice-1',
        taskId: '',
        activityId: '',
        startDate: '2026-12-09T11:30:34.000Z',
        endDate: '2026-12-09T11:36:58.000Z',
        timeSpentSeconds: 384,
        pauseSeconds: 0,
        status: 'suggestion',
        source: 'addon',
        createdAt: '2026-12-09T11:36:58.000Z',
        comments: 'Chamada de voz no Discord (6 min)',
        addonSource: {
          id: 'rastrokit-discord',
          name: 'Discord Presence',
        },
      },
      {
        id: 'auto-suggest-zero-1',
        taskId: '79961',
        activityId: '27',
        startDate: '2026-12-09T12:00:00.000Z',
        endDate: '2026-12-09T12:00:00.000Z',
        timeSpentSeconds: 0,
        pauseSeconds: 0,
        status: 'suggestion',
        source: 'addon',
        createdAt: '2026-12-09T03:00:00.000Z',
        addonSource: {
          id: 'rastrokit-auto-suggest',
          name: 'Auto Suggest',
        },
      },
    ]

    const context = buildDayCloseContext(
      emptySnapshot,
      entries,
      {},
      dayStart,
      dayEnd,
    )

    expect(context.blocks).toHaveLength(1)
    expect(context.blocks[0]).toMatchObject({
      source: 'Discord Presence',
      title: 'Chamada de voz no Discord (6 min)',
      seconds: 384,
    })
  })

  it('preserva chamadas e apoios em horários sobrepostos sem descartá-los silenciosamente no resolveDayCloseDrafts', () => {
    const devTask: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::76594',
      sourceId: '76594',
      title: 'PRE-APROVACAO DE ORCAMENTOS',
    }
    const supportTask: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::81746',
      sourceId: '81746',
      title: 'APOIO ENTRE MEMBROS DO TIME 368',
    }

    const context = buildDayCloseContext(
      {
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 3600,
            items: [
              item(
                'w-dev',
                new Date('2026-12-29T09:00:00').toISOString(),
                new Date('2026-12-29T10:00:00').toISOString(),
                '#76594 - Desenvolvimento',
              ),
            ],
          },
        ],
        idleIntervals: [],
      },
      [
        {
          id: 'discord-voice-1',
          taskId: '',
          activityId: '',
          startDate: new Date('2026-12-29T09:20:00').toISOString(),
          endDate: new Date('2026-12-29T09:26:00').toISOString(),
          timeSpentSeconds: 360,
          pauseSeconds: 0,
          status: 'suggestion',
          source: 'addon',
          createdAt: new Date('2026-12-29T09:26:00').toISOString(),
          comments: 'Chamada de voz no Discord (6 min)',
          addonSource: {
            id: 'rastrokit-discord',
            name: 'Discord Presence',
          },
        },
      ],
      {
        [devTask.id]: devTask,
        [supportTask.id]: supportTask,
      },
      new Date('2026-12-29T00:00:00'),
      new Date('2026-12-29T23:59:59'),
    )

    const devKey = Array.from(context.tasks.entries()).find(
      ([, itemTask]) => itemTask.sourceId === '76594',
    )?.[0]
    const supportKey = Array.from(context.tasks.entries()).find(
      ([, itemTask]) => itemTask.sourceId === '81746',
    )?.[0]

    expect(devKey).toBeDefined()
    expect(supportKey).toBeDefined()

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'window:09:00-10:00',
          taskKey: devKey ? devKey : null,
          description: 'Desenvolvimento #76594',
          reason: 'Bloco principal',
          localStart: '09:00',
          localEnd: '10:00',
        },
        {
          blockId: 'window:09:20-09:26',
          taskKey: supportKey ? supportKey : null,
          description: 'Apoio técnico com Marcelo de Souza e Gabriel Sona',
          reason: 'Chamada Discord',
          localStart: '09:20',
          localEnd: '09:26',
        },
      ],
      context,
      undefined,
      { date: '2026-12-29' },
    )

    expect(resolution.overlaps).toBe(0)
    expect(resolution.drafts).toHaveLength(2)
    expect(resolution.drafts[0]?.task?.sourceId).toBe('76594')
    expect(resolution.drafts[1]?.task?.sourceId).toBe('81746')
    expect(Date.parse(resolution.drafts[0]!.block.end)).toBeLessThanOrEqual(
      Date.parse(resolution.drafts[1]!.block.start),
    )
    expect(
      resolution.drafts.reduce((sum, item) => sum + item.block.seconds, 0),
    ).toBe(3600)
  })

  it('recorta blocos container sobrepostos, remove duplicata contida e evita esticar apoio cruzando o almoço', () => {
    const t76594: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::76594',
      sourceId: '76594',
      title: 'PRE-APROVACAO DE ORCAMENTOS',
    }
    const t80216: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::80216',
      sourceId: '80216',
      title: 'CT-e',
    }
    const t79961: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::79961',
      sourceId: '79961',
      title: 'DAILY',
    }
    const t81746: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::81746',
      sourceId: '81746',
      title: 'APOIO',
    }
    const t79499: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::79499',
      sourceId: '79499',
      title: 'CISP v3.0',
    }
    const t79622: SyncTaskRxDBDTO = {
      ...task,
      id: 'conn-1::79622',
      sourceId: '79622',
      title: 'MAPEAMENTO XML',
    }

    const context = buildDayCloseContext(
      {
        date: '2026-12-29',
        tracks: [
          {
            addonId: 'window-watcher',
            addonName: 'Window Watcher',
            totalSeconds: 900,
            items: [
              {
                itemId: 'disc-1',
                title: 'Discord — @Gabriel Sona',
                startedAt: new Date('2026-12-29T10:18:00').toISOString(),
                endedAt: new Date('2026-12-29T10:21:00').toISOString(),
                durationSeconds: 180,
                metadata: { durationMeasured: true },
                availableActions: [],
              },
              {
                itemId: 'disc-2',
                title: 'Discord — @Sergio Júnior',
                startedAt: new Date('2026-12-29T15:55:00').toISOString(),
                endedAt: new Date('2026-12-29T15:58:00').toISOString(),
                durationSeconds: 180,
                metadata: { durationMeasured: true },
                availableActions: [],
              },
            ],
          },
        ],
        idleIntervals: [],
      },
      [],
      {
        [t76594.id]: t76594,
        [t80216.id]: t80216,
        [t79961.id]: t79961,
        [t81746.id]: t81746,
        [t79499.id]: t79499,
        [t79622.id]: t79622,
      },
      new Date('2026-12-29T00:00:00'),
      new Date('2026-12-29T23:59:59'),
    )

    const keyFor = (sourceId: string) =>
      Array.from(context.tasks.entries()).find(
        ([, t]) => t.sourceId === sourceId,
      )?.[0] ?? null

    const blockIds = context.blocks.map((b) => b.id)

    const resolution = resolveDayCloseDrafts(
      [
        {
          blockId: 'morning-fill',
          taskKey: keyFor('76594'),
          activityId: '9',
          description: 'Desenvolvimento (#76594)',
          reason: 'Manhã',
          localStart: '08:00',
          localEnd: '12:00',
        },
        {
          blockId: 'cte-1',
          taskKey: keyFor('80216'),
          activityId: '15',
          description: 'Integração (#80216)',
          reason: 'Merges',
          localStart: '08:27',
          localEnd: '09:06',
        },
        {
          blockId: 'daily-1',
          taskKey: keyFor('79961'),
          activityId: '27',
          description: 'Daily (#79961)',
          reason: 'Discord',
          localStart: '08:30',
          localEnd: '08:36',
        },
        {
          blockId: blockIds[0] ?? 'disc-1',
          blockIds,
          taskKey: keyFor('81746'),
          activityId: '18',
          description: 'Apoio técnico (#81746)',
          reason: 'Discord',
          localStart: '10:18',
          localEnd: '15:58',
        },
        {
          blockId: 'afternoon-fill',
          taskKey: keyFor('79499'),
          activityId: '14',
          description: 'Revisão CISP (#79499)',
          reason: 'Tarde',
          localStart: '13:30',
          localEnd: '17:59',
        },
        {
          blockId: 'afternoon-dup',
          taskKey: keyFor('79499'),
          activityId: '14',
          description: 'Revisão CISP (#79499)',
          reason: 'Duplicata contida',
          localStart: '14:00',
          localEnd: '17:59',
        },
        {
          blockId: 'xml-1',
          taskKey: keyFor('79622'),
          activityId: '14',
          description: 'Revisão XML (#79622)',
          reason: 'Code review',
          localStart: '14:45',
          localEnd: '15:06',
        },
      ],
      context,
      undefined,
      {
        date: '2026-12-29',
        punchContext: {
          status: 'ok',
          incoherenceReason: null,
          targetDay: {
            date: '2026-12-29',
            dayStatus: 'normal',
            marksCount: 4,
            workedSeconds: 30540,
            marks: [
              { time: '08:00', kind: 'entry', source: 'provider' },
              { time: '12:00', kind: 'exit', source: 'provider' },
              { time: '13:30', kind: 'entry', source: 'provider' },
              { time: '17:59', kind: 'exit', source: 'provider' },
            ],
          },
          recentHabitDays: [],
          habitAlignment: null,
        },
      },
    )

    const sourceIds = resolution.drafts.map((d) => d.task?.sourceId)
    expect(sourceIds).toContain('76594')
    expect(sourceIds).toContain('80216')
    expect(sourceIds).toContain('79961')
    expect(sourceIds).toContain('81746')
    expect(sourceIds).toContain('79499')
    expect(sourceIds).toContain('79622')
    expect(sourceIds.filter((id) => id === '79499')).toHaveLength(1)

    const supportDraft = resolution.drafts.find(
      (d) => d.task?.sourceId === '81746',
    )
    expect(supportDraft?.block.seconds).toBeLessThanOrEqual(900)

    const sorted = [...resolution.drafts].sort(
      (a, b) => Date.parse(a.block.start) - Date.parse(b.block.start),
    )
    for (let i = 0; i + 1 < sorted.length; i += 1) {
      expect(Date.parse(sorted[i]!.block.end)).toBeLessThanOrEqual(
        Date.parse(sorted[i + 1]!.block.start),
      )
    }

    const totalSeconds = resolution.drafts.reduce(
      (sum, d) => sum + d.block.seconds,
      0,
    )
    expect(totalSeconds).toBe(509 * 60)
  })
})
