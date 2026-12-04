import { groupItemsToSubrows, useRow, useTimelineContext } from 'dnd-timeline'
import type { ReactNode } from 'react'
import { useMemo } from 'react'

import { cn } from '@/lib/utils'

import {
  clusterVisualItemsForRange,
  generateAxisTicks,
  type MonitoringTimelineItem,
} from '../monitoring-utils'
import { MonitoringTimelineBlock } from './monitoring-timeline-block'

interface MonitoringTimelineRowProps {
  readonly id: string
  readonly sidebar: ReactNode
  readonly items: readonly MonitoringTimelineItem[]
  readonly selectedItemId: string | null
  readonly onSelectItem: (item: MonitoringTimelineItem) => void
  readonly nowMs: number
  readonly showNowIndicator: boolean
  readonly emptyLabel?: string
  readonly compact?: boolean
}

export function MonitoringTimelineRow({
  id,
  sidebar,
  items,
  selectedItemId,
  onSelectItem,
  nowMs,
  showNowIndicator,
  emptyLabel = 'Sem blocos neste período',
  compact = false,
}: MonitoringTimelineRowProps) {
  const { setNodeRef, rowWrapperStyle, rowStyle, rowSidebarStyle } = useRow({
    id,
    disabled: true,
  })
  const { range, valueToPixels } = useTimelineContext()

  const ticks = useMemo(() => generateAxisTicks(range), [range])
  const nowOffsetPx = valueToPixels(nowMs - range.start)
  const isNowVisible =
    showNowIndicator && nowMs >= range.start && nowMs <= range.end

  const subrows = useMemo(() => {
    const visualItems = clusterVisualItemsForRange(items, range, valueToPixels)
    const grouped = groupItemsToSubrows(visualItems, range)
    const rowSubrows = grouped[id]
    if (!rowSubrows || rowSubrows.length === 0) {
      return [[]]
    }
    return rowSubrows
  }, [items, range, valueToPixels, id])

  const rowHeightClass = compact ? 'h-8' : 'h-10'

  return (
    <div style={rowWrapperStyle} className="items-stretch">
      <div style={rowSidebarStyle} className="flex shrink-0 items-center pr-3">
        {sidebar}
      </div>

      <div
        ref={setNodeRef}
        style={rowStyle}
        className="border-border/70 bg-muted/25 relative flex-1 overflow-hidden rounded-md border"
      >
        {ticks.map((tickMs) => {
          const leftPx = valueToPixels(tickMs - range.start)

          return (
            <div
              key={tickMs}
              style={{ left: `${leftPx}px` }}
              className="bg-border/40 pointer-events-none absolute top-0 bottom-0 w-px"
            />
          )
        })}

        {isNowVisible && (
          <div
            style={{ left: `${nowOffsetPx}px` }}
            className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-rose-500/80"
          />
        )}

        {items.length === 0 && (
          <div
            className={cn(
              'text-muted-foreground/70 flex items-center justify-center text-[11px]',
              rowHeightClass,
            )}
          >
            {emptyLabel}
          </div>
        )}

        {items.length > 0 &&
          subrows.map((subrowItems, subrowIndex) => (
            <div
              key={`${id}-subrow-${subrowIndex}`}
              className={cn('relative w-full', rowHeightClass)}
            >
              {subrowItems.map((item) => (
                <MonitoringTimelineBlock
                  key={item.id}
                  item={item}
                  isSelected={selectedItemId === item.id}
                  onSelect={onSelectItem}
                />
              ))}
            </div>
          ))}
      </div>
    </div>
  )
}
