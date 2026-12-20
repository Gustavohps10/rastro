import { describe, expect, it } from 'vitest'

import {
  groupByIssue,
  sortFlatEntries,
  type SuggestionRow,
} from './time-entries-utils'

function createEntry(overrides: Partial<SuggestionRow>): SuggestionRow {
  return {
    id: 'entry-1',
    task: { id: '100', title: 'Task 100' },
    activity: { id: '1', name: 'Dev' },
    comments: '',
    startDate: '2026-12-17T10:00:00.000Z',
    endDate: '2026-12-17T11:00:00.000Z',
    timeSpent: 3600,
    timeStatus: 'finished',
    syncStatus: 'synced',
    isSuggestion: false,
    ...overrides,
  }
}

describe('time-entries-utils sorting', () => {
  it('places pending suggestions above confirmed entries while keeping time descending within each tier in sortFlatEntries', () => {
    const confirmedNoon = createEntry({
      id: 'confirmed-noon',
      task: { id: '79961' },
      startDate: '2026-12-17T12:00:00.000Z',
      isSuggestion: false,
    })

    const suggestionLate = createEntry({
      id: 'suggestion-late',
      task: { id: '80714' },
      startDate: '2026-12-17T23:30:00.000Z',
      timeSpent: 0,
      isSuggestion: true,
    })

    const suggestionMorning = createEntry({
      id: 'suggestion-morning',
      task: { id: '76597' },
      startDate: '2026-12-17T08:58:00.000Z',
      timeSpent: 0,
      isSuggestion: true,
    })

    const confirmedAfternoon = createEntry({
      id: 'confirmed-afternoon',
      task: { id: '81610' },
      startDate: '2026-12-17T14:00:00.000Z',
      isSuggestion: false,
    })

    const sorted = sortFlatEntries([
      confirmedNoon,
      suggestionMorning,
      confirmedAfternoon,
      suggestionLate,
    ])

    expect(sorted.map((item) => item.id)).toEqual([
      'suggestion-late',
      'suggestion-morning',
      'confirmed-afternoon',
      'confirmed-noon',
    ])
  })

  it('places groups or standalone rows with suggestions above confirmed entries in groupByIssue', () => {
    const confirmedNoon = createEntry({
      id: 'confirmed-noon',
      task: { id: '79961' },
      startDate: '2026-12-17T12:00:00.000Z',
      isSuggestion: false,
    })

    const suggestionLate = createEntry({
      id: 'suggestion-late',
      task: { id: '80714' },
      startDate: '2026-12-17T23:30:00.000Z',
      timeSpent: 0,
      isSuggestion: true,
    })

    const suggestionMorning = createEntry({
      id: 'suggestion-morning',
      task: { id: '76597' },
      startDate: '2026-12-17T08:58:00.000Z',
      timeSpent: 0,
      isSuggestion: true,
    })

    const grouped = groupByIssue([
      confirmedNoon,
      suggestionMorning,
      suggestionLate,
    ])

    expect(grouped.map((item) => item.id)).toEqual([
      'suggestion-late',
      'suggestion-morning',
      'confirmed-noon',
    ])
  })
})
