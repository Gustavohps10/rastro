import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import { useTasksQuery } from './use-tasks-query'
import { useTimeEntriesQuery } from './use-time-entries-query'

const { mockStoreState } = vi.hoisted(() => ({
  mockStoreState: {
    db: null as unknown,
    statuses: {},
  },
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: (selector: (state: typeof mockStoreState) => unknown) =>
    selector(mockStoreState),
}))

describe('RxDB warm-cache subscription deduplication', () => {
  it('skips initial setQueryData and toMutableJSON when QueryClient already has matching timeEntries and tasks', () => {
    const from = new Date('2026-12-14T00:00:00.000Z')
    const to = new Date('2026-12-20T23:59:59.999Z')
    const fromIso = new Date('2026-12-14T00:00:00.000Z')
    fromIso.setHours(0, 0, 0, 0)
    const toIso = new Date('2026-12-20T23:59:59.999Z')
    toIso.setHours(23, 59, 59, 999)

    const cachedEntry = {
      id: 'te-1',
      dataSourceId: 'redmine',
      connectionInstanceId: 'conn-1',
      syncStatus: 'synced' as const,
      syncError: null,
      remoteId: '1',
      lastPulledAt: null,
      lastPushedAt: null,
      task: { id: 'TASK-1' },
      activity: { id: 'dev', name: 'Dev' },
      user: { id: 'u1' },
      startDate: '2026-12-15T09:00:00.000Z',
      endDate: '2026-12-15T10:00:00.000Z',
      timeSpent: 3600,
      comments: 'Cached',
      timeStatus: 'finished' as const,
      type: 'manual' as const,
      createdAt: '2026-12-15T09:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
      _deleted: false,
    }

    const cachedTask = {
      id: 'TASK-1',
      sourceId: '1',
      connectionInstanceId: 'conn-1',
      dataSourceId: 'redmine',
      title: 'Cached Task',
      status: { id: 'open', name: 'Open' },
      priority: { id: 'normal', name: 'Normal' },
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z',
      _deleted: false,
    }

    const entryToJson = vi.fn(() => ({ ...cachedEntry }))
    const taskToJson = vi.fn(() => ({ ...cachedTask }))

    let entrySubscriber: ((docs: unknown[]) => void) | null = null
    let taskSubscriber: ((docs: unknown[]) => void) | null = null

    mockStoreState.db = {
      name: 'db-warm-test',
      timeEntries: {
        find: () => ({
          exec: async () => [],
          $: {
            subscribe: (cb: (docs: unknown[]) => void) => {
              entrySubscriber = cb
              cb([
                {
                  primary: 'te-1',
                  updatedAt: cachedEntry.updatedAt,
                  syncStatus: cachedEntry.syncStatus,
                  timeStatus: cachedEntry.timeStatus,
                  toMutableJSON: entryToJson,
                },
              ])
              return { unsubscribe: vi.fn() }
            },
          },
        }),
      },
      tasks: {
        find: () => ({
          exec: async () => [],
          $: {
            subscribe: (cb: (docs: unknown[]) => void) => {
              taskSubscriber = cb
              cb([
                {
                  primary: 'TASK-1',
                  updatedAt: cachedTask.updatedAt,
                  toMutableJSON: taskToJson,
                },
              ])
              return { unsubscribe: vi.fn() }
            },
          },
        }),
      },
    }

    const queryClient = new QueryClient({
      defaultOptions: { queries: { staleTime: 60_000 } },
    })
    queryClient.setQueryData(
      [
        'time-entries-range',
        'db-warm-test',
        fromIso.toISOString(),
        toIso.toISOString(),
        'all',
      ],
      [cachedEntry],
    )
    queryClient.setQueryData(['tasks', 'db-warm-test', 'all', ''], [cachedTask])

    const setQueryDataSpy = vi.spyOn(queryClient, 'setQueryData')

    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        children,
      )

    const entriesHook = renderHook(() => useTimeEntriesQuery({ from, to }), {
      wrapper,
    })
    const tasksHook = renderHook(() => useTasksQuery(), { wrapper })

    expect(entriesHook.result.current.data[0]).toBe(cachedEntry)
    expect(tasksHook.result.current.data[0]).toBe(cachedTask)
    expect(entryToJson).not.toHaveBeenCalled()
    expect(taskToJson).not.toHaveBeenCalled()
    expect(setQueryDataSpy).not.toHaveBeenCalled()

    act(() => {
      entrySubscriber?.([
        {
          primary: 'te-1',
          updatedAt: '2026-12-15T11:00:00.000Z',
          syncStatus: 'synced',
          timeStatus: 'finished',
          toMutableJSON: entryToJson,
        },
      ])
      taskSubscriber?.([
        {
          primary: 'TASK-1',
          updatedAt: '2026-12-15T11:00:00.000Z',
          toMutableJSON: taskToJson,
        },
      ])
    })

    expect(entryToJson).toHaveBeenCalledTimes(1)
    expect(taskToJson).toHaveBeenCalledTimes(1)
    expect(setQueryDataSpy).toHaveBeenCalledTimes(2)
  })
})
