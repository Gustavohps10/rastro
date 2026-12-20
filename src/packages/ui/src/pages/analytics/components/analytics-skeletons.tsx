import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

import type { SpaceWidgetConfig } from '../lib/analytics-types'

const BAR_HEIGHTS = [
  'h-[35%]',
  'h-[57%]',
  'h-[46%]',
  'h-[79%]',
  'h-[65%]',
  'h-[90%]',
  'h-[71%]',
]

export function AnalyticsViewportPlaceholder({
  widget,
}: {
  widget: SpaceWidgetConfig
}) {
  let minHeightClass = 'min-h-24'
  if (widget.rowSpan === 0.5) minHeightClass = 'min-h-8'

  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={`bg-muted/40 flex flex-1 rounded-md ${minHeightClass}`}
    />
  )
}

export function AnalyticsWidgetSkeleton({
  widget,
}: {
  widget: SpaceWidgetConfig
}) {
  let visual = widget.widgetType
  if (widget.chartVisualType !== undefined) visual = widget.chartVisualType

  if (visual === 'kpi_card')
    return (
      <div
        aria-hidden="true"
        className="flex min-h-8 flex-1 items-center justify-end"
      >
        <Skeleton className="h-6 w-20 max-w-full" />
      </div>
    )

  if (visual === 'pie_donut')
    return (
      <div
        aria-hidden="true"
        className="flex min-h-24 flex-1 items-center justify-center gap-4"
      >
        <Skeleton className="aspect-square w-20 [mask-image:radial-gradient(circle,transparent_32%,black_33%_64%,transparent_65%)] sm:w-24" />
        <div className="space-y-2">
          <Skeleton className="h-2 w-16" />
          <Skeleton className="h-2 w-12" />
          <Skeleton className="h-2 w-14" />
        </div>
      </div>
    )

  if (
    visual === 'pivot_matrix' ||
    visual === 'tree_grid' ||
    visual === 'conditional_table' ||
    visual === 'calendar_heatmap' ||
    visual === 'matrix_heatmap'
  )
    return <AnalyticsTableSkeleton />

  return <ChartPlotSkeleton />
}

export function AnalyticsTableSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="grid min-h-24 flex-1 grid-cols-4 content-center gap-2 px-2"
    >
      {Array.from({ length: 12 }, (_, index) => (
        <Skeleton key={index} className="h-4" />
      ))}
    </div>
  )
}

function ChartPlotSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex min-h-24 flex-1 flex-col justify-end gap-2 px-2 pb-1"
    >
      <div className="border-border flex min-h-20 flex-1 items-end justify-around gap-3 border-b border-l px-3 pt-3">
        {BAR_HEIGHTS.map((height) => (
          <Skeleton
            key={height}
            className={`min-h-4 w-full max-w-8 rounded-b-none ${height}`}
          />
        ))}
      </div>
      <div className="flex justify-between pl-3">
        <Skeleton className="h-2 w-8" />
        <Skeleton className="h-2 w-8" />
        <Skeleton className="h-2 w-8" />
      </div>
    </div>
  )
}

export function AnalyticsPageSkeleton() {
  return (
    <div
      role="status"
      aria-label="Carregando Analytics"
      className="flex flex-col gap-4"
    >
      <Card
        aria-hidden="true"
        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
      >
        <Skeleton className="h-8 w-40" />
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          <Skeleton className="size-8" />
        </div>
      </Card>
      <div
        aria-hidden="true"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <Card
            key={index}
            className="flex items-center justify-between gap-3 px-4 py-3"
          >
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-12" />
          </Card>
        ))}
      </div>
      <div aria-hidden="true" className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <Card key={index} className="flex min-h-48 flex-col gap-3 p-4">
            <CardHeader className="gap-2 p-0">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-2 w-20" />
            </CardHeader>
            <CardContent className="flex flex-1 p-0">
              <ChartPlotSkeleton />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
