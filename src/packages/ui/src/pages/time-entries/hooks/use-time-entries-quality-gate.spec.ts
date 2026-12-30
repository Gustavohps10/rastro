import {
  type BillingBlueprint,
  createDefaultDisabledBlueprint,
} from '@rastrokit/application'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import React from 'react'
import { describe, expect, it, vi } from 'vitest'

import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'

import {
  groupEntriesByLocalDayKey,
  useTimeEntriesQualityGate,
} from './use-time-entries-quality-gate'

const baseBlueprint = createDefaultDisabledBlueprint()
const activeBlueprint: BillingBlueprint = {
  ...baseBlueprint,
  enabled: true,
  rules: {
    ...baseBlueprint.rules,
    minCommentLength: {
      ...baseBlueprint.rules.minCommentLength,
      enforcement: 'warn',
      minChars: 10,
    },
    maxEntryDuration: {
      ...baseBlueprint.rules.maxEntryDuration,
      enforcement: 'warn',
      maxMinutes: 240,
    },
  },
}

const stableBridge = {
  localPersistence: { request: vi.fn() },
  events: { emit: vi.fn() },
}

vi.mock('@/hooks', () => ({
  useHostBridge: () => stableBridge,
}))

vi.mock('@/stores/syncStore', () => ({
  useSyncStore: () => undefined,
}))

const stableOverrides = {}
const stableResolveBlueprint = () => activeBlueprint
const stableApproveOverride = vi.fn(async () => true)

vi.mock('@/hooks/use-quality-gate', () => ({
  useQualityGate: () => ({
    hasAnyActiveBlueprint: true,
    overridesByEntryId: stableOverrides,
    resolveBlueprintForConnection: stableResolveBlueprint,
    approveEntryOverride: stableApproveOverride,
  }),
}))

function buildEntry(dayIndex: number, rowIndex: number): SyncTimeEntryRxDBDTO {
  const day = 20 + dayIndex
  const startHour = 8 + Math.floor((rowIndex * 20) / 60)
  const startMin = (rowIndex * 20) % 60
  const endTotalMin = startHour * 60 + startMin + 15
  const endHour = Math.floor(endTotalMin / 60)
  const endMin = endTotalMin % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  const dateStr = `2026-12-${pad(day)}`

  return {
    id: `entry-d${dayIndex}-r${rowIndex}`,
    connectionInstanceId: 'conn-1',
    dataSourceId: 'redmine',
    _deleted: false,
    syncStatus: 'synced',
    syncError: null,
    syncFailure: null,
    remoteId: `rem-${dayIndex}-${rowIndex}`,
    lastPulledAt: null,
    lastPushedAt: null,
    task: { id: 'conn-1::76594' },
    activity: { id: '9', name: 'Desenvolvimento' },
    user: { id: 'u1', name: 'Dev' },
    startDate: `${dateStr}T${pad(startHour)}:${pad(startMin)}:00.000Z`,
    endDate: `${dateStr}T${pad(endHour)}:${pad(endMin)}:00.000Z`,
    timeSpent: 0.25,
    comments: `Desenvolvimento da rotina #76594 bloco ${rowIndex}`,
    timeStatus: 'finished',
    type: 'manual',
    source: 'manual',
    createdAt: `${dateStr}T${pad(startHour)}:${pad(startMin)}:00.000Z`,
    updatedAt: `${dateStr}T${pad(startHour)}:${pad(startMin)}:00.000Z`,
  }
}

describe('useTimeEntriesQualityGate worst-case performance & referential stability', () => {
  it('preserves untouched day evaluations and handleAutoFixDayQualityGate identity when editing 1 row across 7 days (140 entries)', () => {
    const days = Array.from({ length: 7 }, (_, i) => new Date(2026, 11, 20 + i))
    const allEntries: SyncTimeEntryRxDBDTO[] = []

    for (let d = 0; d < 7; d += 1) {
      for (let r = 0; r < 20; r += 1) {
        allEntries.push(buildEntry(d, r))
      }
    }

    const entriesByDay = groupEntriesByLocalDayKey(allEntries)
    const draftsByDay = {}
    const tasksById = {}
    const activitiesByConnection = {}
    const activities: never[] = []
    const memberIdsByConnection = {}
    const handleSaveRow = vi.fn(async () => undefined)
    const handleSaveRowsBatch = vi.fn(async () => undefined)
    const handleDirectUpdateRow = vi.fn(async () => true)
    const handleDeleteEntry = vi.fn(async () => undefined)
    const handleAcceptSuggestion = vi.fn(async () => true)
    const handleAcceptAllSuggestions = vi.fn(async () => undefined)
    const setEditingRows = vi.fn()
    const setTempData = vi.fn()
    const setRowBeingEdited = vi.fn()
    const setTaskLookupOpen = vi.fn()

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        children,
      )

    const { result, rerender } = renderHook(
      ({
        tempDataByDay,
      }: {
        tempDataByDay: Record<
          string,
          Record<string, Partial<SyncTimeEntryRxDBDTO>>
        >
      }) =>
        useTimeEntriesQualityGate({
          db: null,
          days,
          entriesByDay,
          draftsByDay,
          tempDataByDay,
          tasksById,
          activitiesByConnection,
          activities,
          memberIdsByConnection,
          handleSaveRow,
          handleSaveRowsBatch,
          handleDirectUpdateRow,
          handleDeleteEntry,
          handleAcceptSuggestion,
          handleAcceptAllSuggestions,
          setEditingRows,
          setTempData,
          setRowBeingEdited,
          setTaskLookupOpen,
        }),
      {
        wrapper,
        initialProps: {
          tempDataByDay: {},
        },
      },
    )

    const initialByDay = result.current.dayQualityGateByDayKey
    const initialAutoFix = result.current.handleAutoFixDayQualityGate

    // Simulate editing 1 single row on Day 6 (2026-12-26)
    const t0 = performance.now()
    rerender({
      tempDataByDay: {
        '2026-12-26': {
          'entry-d6-r0': { comments: 'Ajuste' },
        },
      },
    })
    const elapsedMs = performance.now() - t0

    const nextByDay = result.current.dayQualityGateByDayKey
    const nextAutoFix = result.current.handleAutoFixDayQualityGate

    // Untouched days (2026-12-20..25) MUST preserve exact object references so React.memo skips them!
    for (let d = 0; d < 6; d += 1) {
      const key = `2026-12-${20 + d}`
      expect(nextByDay[key]).toBe(initialByDay[key])
    }

    // Edited day (2026-12-26) MUST reflect the new evaluation
    expect(nextByDay['2026-12-26']).not.toBe(initialByDay['2026-12-26'])

    // Callback passed to every TimeEntriesDaySection MUST remain referentially stable
    expect(nextAutoFix).toBe(initialAutoFix)

    // Re-evaluating only 1 day out of 7 (140 entries total) must stay fast
    expect(elapsedMs).toBeLessThan(50)
  })
})
