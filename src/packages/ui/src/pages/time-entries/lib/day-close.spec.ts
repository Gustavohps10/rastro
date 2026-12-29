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
})
