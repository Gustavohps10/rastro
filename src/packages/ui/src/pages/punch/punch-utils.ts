import type {
  CorePunchActionKind,
  CorePunchDayStatus,
  CorePunchKind,
} from '@rastrokit/application'

export interface CalendarCell {
  readonly dateKey: string
  readonly dayNumber: number
  readonly inCurrentMonth: boolean
}

export function toLocalDateKey(date: Date): string {
  const year = String(date.getFullYear())
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getMonthRange(
  year: number,
  monthIndex: number,
): {
  readonly startDate: string
  readonly endDate: string
} {
  const firstDay = new Date(year, monthIndex, 1)
  const lastDay = new Date(year, monthIndex + 1, 0)

  return {
    startDate: toLocalDateKey(firstDay),
    endDate: toLocalDateKey(lastDay),
  }
}

export function buildMonthCalendarCells(
  year: number,
  monthIndex: number,
): readonly CalendarCell[] {
  const firstDay = new Date(year, monthIndex, 1)
  const startWeekday = firstDay.getDay()
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cells: CalendarCell[] = []

  for (let offset = startWeekday; offset > 0; offset -= 1) {
    const prevDate = new Date(year, monthIndex, 1 - offset)
    cells.push({
      dateKey: toLocalDateKey(prevDate),
      dayNumber: prevDate.getDate(),
      inCurrentMonth: false,
    })
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const current = new Date(year, monthIndex, day)
    cells.push({
      dateKey: toLocalDateKey(current),
      dayNumber: day,
      inCurrentMonth: true,
    })
  }

  const trailingCount = (7 - (cells.length % 7)) % 7

  for (let day = 1; day <= trailingCount; day += 1) {
    const nextDate = new Date(year, monthIndex + 1, day)
    cells.push({
      dateKey: toLocalDateKey(nextDate),
      dayNumber: nextDate.getDate(),
      inCurrentMonth: false,
    })
  }

  return cells
}

export function formatDurationCompact(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${String(minutes).padStart(2, '0')}m`
}

export function formatSignedDurationCompact(totalSeconds: number): string {
  const rounded = Math.trunc(totalSeconds)
  if (Math.abs(rounded) < 60) return '0m'

  const prefix = rounded > 0 ? '+' : '-'
  return `${prefix}${formatDurationCompact(Math.abs(rounded))}`
}

export function formatShortDateBr(dateKey: string): string {
  if (dateKey.length < 10) return dateKey
  return `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`
}

export function isNonWorkDayStatus(
  status: CorePunchDayStatus | undefined,
): boolean {
  return status === 'holiday' || status === 'leave' || status === 'off_day'
}

export interface MonthPunchTotals {
  readonly workedSeconds: number
  readonly expectedSeconds: number
  readonly workedDaysCount: number
}

export function computeMonthPunchTotals(
  days: ReadonlyArray<{
    readonly workedSeconds: number
    readonly reportedWorkedSeconds?: number
    readonly expectedWorkSeconds?: number
    readonly dayStatus?: CorePunchDayStatus
    readonly marks: ReadonlyArray<{ readonly id: string }>
  }>,
): MonthPunchTotals {
  let workedSeconds = 0
  let expectedSeconds = 0
  let workedDaysCount = 0

  for (const day of days) {
    const dayWorked =
      day.reportedWorkedSeconds !== undefined
        ? day.reportedWorkedSeconds
        : day.workedSeconds

    if (dayWorked > 0) {
      workedSeconds += dayWorked
      workedDaysCount += 1
    }

    if (
      !isNonWorkDayStatus(day.dayStatus) &&
      day.expectedWorkSeconds !== undefined &&
      day.expectedWorkSeconds > 0
    ) {
      expectedSeconds += day.expectedWorkSeconds
    }
  }

  return {
    workedSeconds,
    expectedSeconds,
    workedDaysCount,
  }
}

export interface LoggedCoverage {
  readonly percentage: number
  readonly clampedBarPercent: number
  readonly status: 'empty' | 'partial' | 'complete' | 'over'
}

export function computeLoggedCoverage(
  workedSeconds: number,
  loggedSeconds: number,
): LoggedCoverage | null {
  if (workedSeconds <= 0 && loggedSeconds <= 0) return null

  if (workedSeconds <= 0) {
    return {
      percentage: 100,
      clampedBarPercent: 100,
      status: 'over',
    }
  }

  const percentage = Math.round((loggedSeconds / workedSeconds) * 100)
  const clampedBarPercent = Math.min(100, Math.max(0, percentage))

  if (percentage === 0) {
    return { percentage: 0, clampedBarPercent: 0, status: 'empty' }
  }

  if (percentage > 105) {
    return { percentage, clampedBarPercent: 100, status: 'over' }
  }

  if (percentage >= 98) {
    return { percentage, clampedBarPercent, status: 'complete' }
  }

  return { percentage, clampedBarPercent, status: 'partial' }
}

export function resolveEffectiveDailyBalance(day: {
  readonly dailyBalanceSeconds?: number
  readonly workedSeconds: number
  readonly reportedWorkedSeconds?: number
  readonly expectedWorkSeconds?: number
  readonly dayStatus?: CorePunchDayStatus
  readonly marks: ReadonlyArray<{ readonly id: string }>
}): number | undefined {
  if (day.dailyBalanceSeconds !== undefined) {
    return day.dailyBalanceSeconds
  }

  if (isNonWorkDayStatus(day.dayStatus)) return undefined
  if (day.marks.length === 0 || day.marks.length % 2 === 1) return undefined
  if (day.expectedWorkSeconds === undefined || day.expectedWorkSeconds <= 0) {
    return undefined
  }

  const effectiveWorked =
    day.reportedWorkedSeconds !== undefined
      ? day.reportedWorkedSeconds
      : day.workedSeconds

  return effectiveWorked - day.expectedWorkSeconds
}

export function formatMarkTime(timestamp: string): string {
  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return '--:--'
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

export function formatPunchKindLabel(kind: CorePunchKind): string {
  if (kind === 'clock_in') return 'Entrada'
  if (kind === 'break_start') return 'Início intervalo'
  if (kind === 'break_end') return 'Fim intervalo'
  if (kind === 'clock_out') return 'Saída'
  return 'Batida'
}

export function inferNextManualPunchKind(
  existingCount: number,
): CorePunchActionKind {
  if (existingCount === 0) return 'clock_in'
  if (existingCount === 1) return 'break_start'
  if (existingCount === 2) return 'break_end'
  if (existingCount % 2 === 1) return 'clock_out'
  return 'clock_in'
}

export function buildIsoTimestampForDateAndTime(
  dateKey: string,
  timeHm: string,
): string | null {
  const parts = timeHm.split(':')
  if (parts.length !== 2) return null

  const hours = Number(parts[0])
  const minutes = Number(parts[1])

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null
  }

  const year = Number(dateKey.slice(0, 4))
  const month = Number(dateKey.slice(5, 7)) - 1
  const day = Number(dateKey.slice(8, 10))
  const localDate = new Date(year, month, day, hours, minutes, 0, 0)

  if (!Number.isFinite(localDate.getTime())) return null
  return localDate.toISOString()
}

export interface ReconciliationSummary {
  readonly deltaSeconds: number
  readonly status: 'balanced' | 'under_logged' | 'over_logged'
  readonly label: string
}

export function computeReconciliationSummary(
  workedSeconds: number,
  loggedSeconds: number,
): ReconciliationSummary {
  const deltaSeconds = loggedSeconds - workedSeconds
  const absDelta = Math.abs(deltaSeconds)

  if (absDelta < 60) {
    return {
      deltaSeconds: 0,
      status: 'balanced',
      label: 'Conciliado',
    }
  }

  if (deltaSeconds < 0) {
    return {
      deltaSeconds,
      status: 'under_logged',
      label: `Faltam ${formatDurationCompact(absDelta)} apontar`,
    }
  }

  return {
    deltaSeconds,
    status: 'over_logged',
    label: `+${formatDurationCompact(absDelta)} acima do expediente`,
  }
}
