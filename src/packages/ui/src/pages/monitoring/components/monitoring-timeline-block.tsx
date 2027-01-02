import { useItem, useTimelineContext } from 'dnd-timeline'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
} from 'lucide-react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

import {
  formatDuration,
  formatTimeRange,
  type MonitoringBlockVariant,
  type MonitoringTimelineItem,
} from '../monitoring-utils'

interface MonitoringTimelineBlockProps {
  readonly item: MonitoringTimelineItem
  readonly isSelected: boolean
  readonly onSelect: (item: MonitoringTimelineItem) => void
}

function getVariantClasses(variant: MonitoringBlockVariant): string {
  switch (variant) {
    case 'tracked-synced':
      return 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 hover:bg-emerald-500/25 dark:text-emerald-300'
    case 'tracked-pending':
      return 'border-amber-500/60 bg-amber-500/15 text-amber-800 hover:bg-amber-500/25 dark:text-amber-300'
    case 'gap':
      return 'border-dashed border-amber-500/70 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20 dark:text-amber-300'
    case 'idle':
      return 'border-border bg-muted/70 text-muted-foreground hover:bg-muted'
    case 'observed-indigo':
      return 'border-indigo-500/50 bg-indigo-500/15 text-indigo-800 hover:bg-indigo-500/25 dark:text-indigo-300'
    case 'observed-violet':
      return 'border-violet-500/50 bg-violet-500/15 text-violet-800 hover:bg-violet-500/25 dark:text-violet-300'
    case 'observed-teal':
      return 'border-teal-500/50 bg-teal-500/15 text-teal-800 hover:bg-teal-500/25 dark:text-teal-300'
    case 'observed-sky':
      return 'border-sky-500/50 bg-sky-500/15 text-sky-800 hover:bg-sky-500/25 dark:text-sky-300'
  }
}

interface MonitoringBlockIconProps {
  readonly item: MonitoringTimelineItem
}

function MonitoringBlockIcon({ item }: MonitoringBlockIconProps) {
  if (item.iconUrl) {
    return (
      <img
        src={item.iconUrl}
        alt=""
        className="size-3.5 shrink-0 rounded-sm object-contain"
      />
    )
  }

  switch (item.variant) {
    case 'tracked-synced':
      return <CheckCircle2 className="size-3.5 shrink-0" />
    case 'tracked-pending':
      return <Clock className="size-3.5 shrink-0" />
    case 'gap':
      return <AlertTriangle className="size-3.5 shrink-0" />
    case 'idle':
      return <Coffee className="size-3 shrink-0" />
    case 'observed-sky':
    case 'observed-indigo':
    case 'observed-violet':
    case 'observed-teal':
      return <Activity className="size-3.5 shrink-0" />
  }
}

export function MonitoringTimelineBlock({
  item,
  isSelected,
  onSelect,
}: MonitoringTimelineBlockProps) {
  const { valueToPixels } = useTimelineContext()
  const { setNodeRef, itemStyle, itemContentStyle } = useItem({
    id: item.id,
    span: item.span,
    disabled: true,
  })

  const durationLabel = formatDuration(item.durationSeconds)
  const rawWidthPx = valueToPixels(item.span.end - item.span.start)
  const hasMeasuredWidth = Number.isFinite(rawWidthPx) && rawWidthPx > 0
  const effectiveWidthPx = hasMeasuredWidth ? Math.max(8, rawWidthPx) : 0
  const isCluster =
    item.clusteredItems !== undefined && item.clusteredItems.length > 1
  const showCompactLabel =
    hasMeasuredWidth && effectiveWidthPx >= 34 && effectiveWidthPx < 84
  const showTitle = !hasMeasuredWidth || effectiveWidthPx >= 84

  return (
    <div
      ref={setNodeRef}
      style={{ ...itemStyle, minWidth: '8px' }}
      className="top-1 bottom-1 hover:z-20"
    >
      <div
        style={{ ...itemContentStyle, width: '100%' }}
        className="h-full px-[1px]"
      >
        <TooltipProvider delayDuration={80}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => onSelect(item)}
                className={cn(
                  'box-border flex h-full w-full cursor-pointer items-center overflow-hidden rounded-[4px] border text-left text-[11px] font-medium transition-all hover:brightness-110',
                  showTitle && 'justify-between gap-1.5 rounded-md px-2',
                  showCompactLabel && 'justify-center rounded-md px-1',
                  !showTitle && !showCompactLabel && 'justify-center px-0',
                  getVariantClasses(item.variant),
                  isSelected && 'ring-primary/70 z-10 ring-2',
                )}
              >
                {showTitle && (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate">{item.title}</span>
                    {item.isRunning && (
                      <span className="size-1.5 shrink-0 animate-pulse rounded-full bg-amber-500" />
                    )}
                  </span>
                )}

                {(showTitle || showCompactLabel) && (
                  <span className="shrink-0 font-mono text-[10px] opacity-90">
                    {isCluster && !showTitle
                      ? `×${item.clusteredItems?.length}`
                      : durationLabel}
                  </span>
                )}
              </button>
            </TooltipTrigger>

            <TooltipContent
              side="top"
              sideOffset={6}
              className="bg-popover text-popover-foreground z-50 max-w-xs rounded-lg border p-3 shadow-md"
            >
              <div className="flex items-start gap-2.5">
                <div className="bg-muted/60 mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border">
                  <MonitoringBlockIcon item={item} />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold">
                      {item.title}
                    </p>
                    <span className="bg-muted shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium">
                      {durationLabel}
                    </span>
                  </div>
                  <p className="text-muted-foreground text-[11px]">
                    {item.sourceName} ·{' '}
                    {formatTimeRange(item.span.start, item.span.end)}
                  </p>

                  {item.sessionBreakdown &&
                    item.sessionBreakdown.length > 1 && (
                      <div className="border-border/60 mt-1.5 space-y-1 border-t pt-1.5">
                        {item.sessionBreakdown.slice(0, 5).map((entry) => (
                          <div
                            key={entry.key}
                            className="flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="truncate">{entry.title}</span>
                            <span className="text-muted-foreground shrink-0 font-mono text-[10px]">
                              {formatDuration(entry.totalSeconds)}
                            </span>
                          </div>
                        ))}
                        {item.sessionBreakdown.length > 5 && (
                          <p className="text-muted-foreground text-[10px]">
                            +{item.sessionBreakdown.length - 5} abas/janelas...
                          </p>
                        )}
                      </div>
                    )}

                  {isCluster && item.clusteredItems && (
                    <div className="border-border/60 mt-1.5 space-y-1 border-t pt-1.5">
                      {item.clusteredItems.slice(0, 5).map((child) => (
                        <div
                          key={child.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="truncate">{child.title}</span>
                          <span className="text-muted-foreground shrink-0 font-mono text-[10px]">
                            {formatDuration(child.durationSeconds)}
                          </span>
                        </div>
                      ))}
                      {item.clusteredItems.length > 5 && (
                        <p className="text-muted-foreground text-[10px]">
                          +{item.clusteredItems.length - 5} blocos...
                        </p>
                      )}
                    </div>
                  )}

                  {item.subtitle && (
                    <p className="text-muted-foreground truncate text-[11px]">
                      {item.subtitle}
                    </p>
                  )}
                </div>
              </div>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </div>
  )
}
