import { describe, expect, it } from 'vitest'

import {
  buildIsoTimestampForDateAndTime,
  buildMonthCalendarCells,
  computeLoggedCoverage,
  computeReconciliationSummary,
  formatDurationCompact,
  inferNextManualPunchKind,
} from './punch-utils'

describe('punch-utils', () => {
  it('builds a full 7-column calendar grid for any month', () => {
    const cells = buildMonthCalendarCells(2026, 11)
    expect(cells.length % 7).toBe(0)
    expect(cells.filter((cell) => cell.inCurrentMonth)).toHaveLength(31)
    expect(cells.some((cell) => cell.dateKey === '2026-12-07')).toBe(true)
  })

  it('infers next logical manual punch kind in sequence', () => {
    expect(inferNextManualPunchKind(0)).toBe('clock_in')
    expect(inferNextManualPunchKind(1)).toBe('break_start')
    expect(inferNextManualPunchKind(2)).toBe('break_end')
    expect(inferNextManualPunchKind(3)).toBe('clock_out')
    expect(inferNextManualPunchKind(4)).toBe('clock_in')
  })

  it('computes reconciliation status between worked and logged seconds', () => {
    expect(computeReconciliationSummary(8 * 3600, 8 * 3600).status).toBe(
      'balanced',
    )

    const under = computeReconciliationSummary(8 * 3600, 7 * 3600 + 1800)
    expect(under.status).toBe('under_logged')
    expect(under.label).toBe('Faltam 30m apontar')

    const over = computeReconciliationSummary(7 * 3600, 8 * 3600)
    expect(over.status).toBe('over_logged')
    expect(over.label).toBe('+1h acima do expediente')
  })

  it('formats durations and validates HH:mm input', () => {
    expect(formatDurationCompact(0)).toBe('0m')
    expect(formatDurationCompact(3600)).toBe('1h')
    expect(formatDurationCompact(3600 + 5 * 60)).toBe('1h 05m')
    expect(
      buildIsoTimestampForDateAndTime('2026-12-07', '08:30'),
    ).not.toBeNull()
    expect(buildIsoTimestampForDateAndTime('2026-12-07', '25:99')).toBeNull()
  })

  it('computes logged coverage percentage and status accurately', () => {
    expect(computeLoggedCoverage(0, 0)).toBeNull()
    expect(computeLoggedCoverage(8 * 3600, 0)).toEqual({
      percentage: 0,
      clampedBarPercent: 0,
      status: 'empty',
    })
    expect(computeLoggedCoverage(8 * 3600, 4 * 3600)).toEqual({
      percentage: 50,
      clampedBarPercent: 50,
      status: 'partial',
    })
    expect(computeLoggedCoverage(8 * 3600, 8 * 3600)).toEqual({
      percentage: 100,
      clampedBarPercent: 100,
      status: 'complete',
    })
    expect(computeLoggedCoverage(8 * 3600, 9 * 3600)).toEqual({
      percentage: 113,
      clampedBarPercent: 100,
      status: 'over',
    })
  })
})
