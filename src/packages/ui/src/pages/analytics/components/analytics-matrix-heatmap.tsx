import type { AnalyticsDatasetRow } from '@rastrokit/application'
import type { CSSProperties } from 'react'
import { useMemo } from 'react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

interface AnalyticsMatrixHeatmapProps {
  columnsMeta: Array<{ name: string; label: string; type: string }>
  rows: AnalyticsDatasetRow[]
  category: string
  series: string[]
  metricLabel: string
}

const LEGEND_RATIOS = [0, 0.25, 0.5, 0.75, 1]
const WEEKDAY_ORDER = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom']
const FULL_DAY_HOURS = Array.from(
  { length: 24 },
  (_, hour) => `${String(hour).padStart(2, '0')}h`,
)

function toNumericCell(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw

  if (typeof raw === 'string') {
    const parsed = Number(raw)
    if (Number.isFinite(parsed)) return parsed
  }

  return 0
}

function resolveHeatmapCellStyle(
  value: number,
  maxValue: number,
): CSSProperties {
  if (value <= 0.01 || maxValue <= 0)
    return {
      backgroundColor: 'transparent',
      borderColor: 'var(--border)',
    }

  const ratio = Math.min(value / maxValue, 1)
  return {
    backgroundColor: 'var(--chart-2)',
    opacity: Math.min(0.15 + Math.sqrt(ratio) * 0.85, 1),
    borderColor: 'transparent',
  }
}

export function AnalyticsMatrixHeatmap({
  columnsMeta,
  rows,
  category,
  series,
  metricLabel,
}: AnalyticsMatrixHeatmapProps) {
  const { columns, orderedRows, maxValue } = useMemo(() => {
    const colNames = series.filter((col) => col !== category && col !== 'total')
    const labelByName = new Map<string, string>()

    for (const col of columnsMeta) {
      labelByName.set(col.name, col.label)
    }

    const baseCols = colNames.map((name) => {
      const label = labelByName.get(name)
      let resolvedLabel = name
      if (label !== undefined && label.trim().length > 0) resolvedLabel = label

      return {
        name,
        label: resolvedLabel,
      }
    })

    const isHourlyClockMatrix =
      baseCols.length > 0 &&
      baseCols.every((col) => /^\d{2}h$/u.test(col.label))

    let resolvedCols = baseCols
    if (isHourlyClockMatrix) {
      const byHour = new Map<string, { name: string; label: string }>()
      for (const col of baseCols) {
        byHour.set(col.label, col)
      }

      resolvedCols = FULL_DAY_HOURS.map((hourLabel) => {
        const existing = byHour.get(hourLabel)
        if (existing !== undefined) return existing

        return { name: `__empty_${hourLabel}`, label: hourLabel }
      })
    }

    let peak = 0

    for (const row of rows) {
      for (const col of colNames) {
        const val = toNumericCell(row[col])
        if (val > peak) peak = val
      }
    }

    const isWeekdayMatrix =
      rows.length > 0 &&
      rows.every((row) => WEEKDAY_ORDER.includes(String(row[category])))

    let normalizedRows = rows
    if (isWeekdayMatrix) {
      const byDay = new Map<string, AnalyticsDatasetRow>()
      for (const row of rows) {
        byDay.set(String(row[category]), row)
      }

      normalizedRows = WEEKDAY_ORDER.map((day) => {
        const existing = byDay.get(day)
        if (existing !== undefined) return existing

        return { [category]: day }
      })
    }

    return {
      columns: resolvedCols,
      orderedRows: normalizedRows,
      maxValue: peak,
    }
  }, [category, columnsMeta, rows, series])

  const formatter = useMemo(
    () =>
      new Intl.NumberFormat('pt-BR', {
        maximumFractionDigits: 2,
      }),
    [],
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col justify-between gap-2 overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[60px] text-xs">Dia</TableHead>
              {columns.map((col) => (
                <TableHead
                  key={col.name}
                  className="p-1 text-center text-[11px] font-medium"
                >
                  {col.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {orderedRows.map((row, rowIndex) => {
              const rawLabel = row[category]
              let rowLabel = ''
              if (rawLabel !== undefined && rawLabel !== null)
                rowLabel = String(rawLabel)

              return (
                <TableRow key={`${rowLabel}-${rowIndex}`}>
                  <TableCell className="py-1 pr-2 text-xs font-medium whitespace-nowrap">
                    {rowLabel}
                  </TableCell>
                  {columns.map((col) => {
                    const value = toNumericCell(row[col.name])
                    const formatted = formatter.format(value)
                    let titleText = 'Nenhuma atividade'
                    if (value > 0)
                      titleText = `${rowLabel} • ${col.label}: ${formatted} (${metricLabel})`

                    return (
                      <TableCell
                        key={`${rowIndex}-${col.name}`}
                        className="p-0.5 text-center"
                      >
                        <div
                          title={titleText}
                          aria-label={titleText}
                          className="h-7 min-w-5 rounded-md border transition-opacity"
                          style={resolveHeatmapCellStyle(value, maxValue)}
                        />
                      </TableCell>
                    )
                  })}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <div className="text-muted-foreground flex items-center justify-end gap-1 text-[11px]">
        <span>Menos</span>
        {LEGEND_RATIOS.map((ratio) => (
          <span
            key={ratio}
            className="size-2.5 rounded-[2px] border"
            style={resolveHeatmapCellStyle(ratio, 1)}
          />
        ))}
        <span>Mais</span>
      </div>
    </div>
  )
}
