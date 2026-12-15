import type { AnalyticsDatasetRow } from '@rastrokit/application'
import { addDays, format, parseISO, startOfWeek, subDays } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useMemo } from 'react'

import { cn } from '@/lib/utils'

interface AnalyticsCalendarHeatmapProps {
  rows: AnalyticsDatasetRow[]
  category: string
  metric: string
  metricLabel: string
}

const WEEKDAY_LABELS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const DEFAULT_WEEKS_WINDOW = 20

function toIsoDateKey(raw: unknown): string | undefined {
  if (raw instanceof Date && Number.isFinite(raw.getTime()))
    return raw.toISOString().slice(0, 10)

  if (typeof raw !== 'string') return undefined

  const trimmed = raw.trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(trimmed)) return undefined

  return trimmed
}

function toNumericValue(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw

  if (typeof raw === 'string') {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return parsed
  }

  return 0
}

function resolveIntensityClass(value: number, maxValue: number): string {
  if (value <= 0 || maxValue <= 0) return 'bg-muted/50 border-border/40'

  const ratio = value / maxValue
  if (ratio <= 0.25) return 'bg-primary/25 border-primary/30'
  if (ratio <= 0.5) return 'bg-primary/45 border-primary/50'
  if (ratio <= 0.75) return 'bg-primary/70 border-primary/75'

  return 'bg-primary border-primary'
}

export function AnalyticsCalendarHeatmap({
  rows,
  category,
  metric,
  metricLabel,
}: AnalyticsCalendarHeatmapProps) {
  const { weeks, maxValue, activeDays, formattedMetricLabel } = useMemo(() => {
    const totalsByDay = new Map<string, number>()
    let minDateKey: string | undefined
    let maxDateKey: string | undefined
    let peak = 0

    for (const row of rows) {
      const dateKey = toIsoDateKey(row[category])
      if (dateKey === undefined) continue

      const value = toNumericValue(row[metric])
      const previous = totalsByDay.get(dateKey)
      let nextTotal = value
      if (previous !== undefined) nextTotal = previous + value

      totalsByDay.set(dateKey, nextTotal)
      if (nextTotal > peak) peak = nextTotal

      if (minDateKey === undefined || dateKey < minDateKey) minDateKey = dateKey
      if (maxDateKey === undefined || dateKey > maxDateKey) maxDateKey = dateKey
    }

    const endAnchor =
      maxDateKey !== undefined ? parseISO(maxDateKey) : new Date()
    const defaultStart = subDays(endAnchor, DEFAULT_WEEKS_WINDOW * 7 - 1)
    let startAnchor = defaultStart

    if (minDateKey !== undefined) {
      const parsedMin = parseISO(minDateKey)
      if (parsedMin < defaultStart) startAnchor = parsedMin
    }

    const gridStart = startOfWeek(startAnchor, { weekStartsOn: 1 })
    const weekColumns: Array<{
      weekKey: string
      days: Array<{ dateKey: string; label: string; value: number }>
    }> = []

    let cursor = gridStart
    let guard = 0
    const maxWeeks = 54

    while (cursor <= endAnchor && guard < maxWeeks) {
      const weekDays: Array<{ dateKey: string; label: string; value: number }> =
        []

      for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
        const dayDate = addDays(cursor, dayIndex)
        const dateKey = format(dayDate, 'yyyy-MM-dd')
        const storedValue = totalsByDay.get(dateKey)
        let value = 0
        if (storedValue !== undefined) value = storedValue

        weekDays.push({
          dateKey,
          label: format(dayDate, "dd 'de' MMM, yyyy", { locale: ptBR }),
          value,
        })
      }

      weekColumns.push({
        weekKey: format(cursor, 'yyyy-MM-dd'),
        days: weekDays,
      })

      cursor = addDays(cursor, 7)
      guard += 1
    }

    let nonZeroDays = 0
    for (const val of totalsByDay.values()) {
      if (val > 0) nonZeroDays += 1
    }

    return {
      weeks: weekColumns,
      maxValue: peak,
      activeDays: nonZeroDays,
      formattedMetricLabel:
        metricLabel.trim().length > 0 ? metricLabel : metric,
    }
  }, [category, metric, metricLabel, rows])

  const numberFormatter = useMemo(
    () =>
      new Intl.NumberFormat('pt-BR', {
        maximumFractionDigits: 2,
      }),
    [],
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden py-1">
      <div className="flex min-h-0 flex-1 items-center gap-2 overflow-x-auto pb-1">
        <div className="text-muted-foreground flex shrink-0 flex-col justify-between gap-1 text-[10px] leading-3">
          {WEEKDAY_LABELS.map((day) => (
            <span key={day} className="flex h-3 items-center">
              {day}
            </span>
          ))}
        </div>

        <div className="flex items-start gap-1">
          {weeks.map((week) => (
            <div key={week.weekKey} className="flex flex-col gap-1">
              {week.days.map((day) => {
                const formattedValue = numberFormatter.format(day.value)
                const titleText = `${day.label}: ${formattedValue} (${formattedMetricLabel})`

                return (
                  <div
                    key={day.dateKey}
                    title={titleText}
                    aria-label={titleText}
                    className={cn(
                      'size-3 rounded-[3px] border transition-colors',
                      resolveIntensityClass(day.value, maxValue),
                    )}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="text-muted-foreground flex items-center justify-between gap-2 text-[11px]">
        <span>
          {activeDays} {activeDays === 1 ? 'dia ativo' : 'dias ativos'}
        </span>

        <div className="flex items-center gap-1">
          <span>Menos</span>
          <span className="bg-muted/50 border-border/40 size-2.5 rounded-[2px] border" />
          <span className="bg-primary/25 border-primary/30 size-2.5 rounded-[2px] border" />
          <span className="bg-primary/45 border-primary/50 size-2.5 rounded-[2px] border" />
          <span className="bg-primary/70 border-primary/75 size-2.5 rounded-[2px] border" />
          <span className="bg-primary border-primary size-2.5 rounded-[2px] border" />
          <span>Mais</span>
        </div>
      </div>
    </div>
  )
}
