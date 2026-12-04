import { format } from 'date-fns'
import { useTimelineContext } from 'dnd-timeline'
import { useMemo } from 'react'

import { cn } from '@/lib/utils'

import { generateAxisTicks } from '../monitoring-utils'

interface MonitoringTimelineAxisProps {
  readonly nowMs: number
  readonly showNowIndicator: boolean
}

export function MonitoringTimelineAxis({
  nowMs,
  showNowIndicator,
}: MonitoringTimelineAxisProps) {
  const { range, sidebarWidth } = useTimelineContext()

  const ticks = useMemo(() => generateAxisTicks(range), [range])
  const rangeDurationMs = Math.max(1, range.end - range.start)
  const nowPercent = ((nowMs - range.start) / rangeDurationMs) * 100
  const isNowVisible =
    showNowIndicator && nowMs >= range.start && nowMs <= range.end

  return (
    <div className="border-border/70 flex items-center border-b px-3.5 pb-2.5 select-none">
      <div
        style={{ width: `${sidebarWidth}px` }}
        className="text-muted-foreground shrink-0 pr-3 font-mono text-[11px] font-medium tracking-wider uppercase"
      >
        Linha do tempo
      </div>

      <div className="relative h-5 flex-1 overflow-hidden">
        {ticks.map((tickMs) => {
          const percent = ((tickMs - range.start) / rangeDurationMs) * 100
          const isNearStart = percent < 4
          const isNearEnd = percent > 96
          const isCoveredByNow =
            isNowVisible && Math.abs(percent - nowPercent) < 5

          if (isCoveredByNow) return null

          return (
            <div
              key={tickMs}
              style={{ left: `${percent}%` }}
              className={cn(
                'text-muted-foreground absolute top-0.5 font-mono text-[11px] leading-none',
                !isNearStart && !isNearEnd && '-translate-x-1/2',
                isNearEnd && '-translate-x-full',
              )}
            >
              {format(new Date(tickMs), 'HH:mm')}
            </div>
          )
        })}

        {isNowVisible && (
          <div
            style={{ left: `${nowPercent}%` }}
            className={cn(
              'absolute top-0 rounded-md bg-rose-500 px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold text-white shadow-xs',
              nowPercent < 4 && 'translate-x-0',
              nowPercent > 96 && '-translate-x-full',
              nowPercent >= 4 && nowPercent <= 96 && '-translate-x-1/2',
            )}
          >
            {format(new Date(nowMs), 'HH:mm')}
          </div>
        )}
      </div>
    </div>
  )
}
