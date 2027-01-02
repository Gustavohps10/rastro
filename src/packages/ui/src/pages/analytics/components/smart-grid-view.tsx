import { combine } from '@atlaskit/pragmatic-drag-and-drop/combine'
import {
  draggable,
  dropTargetForElements,
  monitorForElements,
} from '@atlaskit/pragmatic-drag-and-drop/element/adapter'
import type {
  AnalyticsColumnSchema,
  AnalyticsDatasetRow,
  AnalyticsPlanNode,
} from '@rastrokit/application'
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Columns3,
  FolderOpen,
  GripVertical,
  Pencil,
  Plus,
  Square,
  Trash2,
  Workflow,
} from 'lucide-react'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { resolveLucideIcon } from '@/lib/lucide-icon'
import { cn } from '@/lib/utils'

import type { AnalyticsSourceRevisions } from '../lib/analytics-plan'
import type {
  AnalyticsUpstreamSourceStatus,
  CanvasLayerMode,
  SpaceSectionConfig,
  SpaceWidgetConfig,
} from '../lib/analytics-types'
import {
  type AnalyticsSpaceConfig,
  type SpaceWorkflowNodeConfig,
  type WidgetColSpan,
  type WidgetRowSpan,
} from '../lib/analytics-types'
import { AnalyticsViewportPlaceholder } from './analytics-skeletons'
import { GenericWidgetRenderer } from './generic-widget-renderer'

const COL_SPAN_CLASSES: Record<WidgetColSpan, string> = {
  1: 'lg:col-span-1',
  2: 'lg:col-span-2',
  3: 'lg:col-span-3',
  4: 'lg:col-span-4',
  5: 'lg:col-span-5',
  6: 'lg:col-span-6',
  7: 'lg:col-span-7',
  8: 'lg:col-span-8',
  9: 'lg:col-span-9',
  10: 'lg:col-span-10',
  11: 'lg:col-span-11',
  12: 'lg:col-span-12',
}

const ROW_SPAN_CLASSES: Record<WidgetRowSpan, string> = {
  0.5: 'lg:row-span-1',
  1: 'lg:row-span-2',
  2: 'lg:row-span-4',
  3: 'lg:row-span-6',
  4: 'lg:row-span-8',
  5: 'lg:row-span-10',
  6: 'lg:row-span-12',
}

const ALL_COL_SPANS: WidgetColSpan[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

const ALL_ROW_SPANS: WidgetRowSpan[] = [0.5, 1, 2, 3, 4, 5, 6]

interface GridPlacement {
  colStart: number
  rowStart: number
}

function computeDenseGridPlacement(
  widgets: SpaceWidgetConfig[],
): Map<string, GridPlacement> {
  const gridCols = 12
  const occupied: boolean[][] = []

  const isFree = (
    row: number,
    col: number,
    rowTracks: number,
    colSpan: number,
  ): boolean => {
    for (let r = row; r < row + rowTracks; r += 1) {
      const rowArr = occupied[r]
      if (rowArr === undefined) continue

      for (let c = col; c < col + colSpan; c += 1) {
        if (rowArr[c] === true) return false
      }
    }

    return true
  }

  const markOccupied = (
    row: number,
    col: number,
    rowTracks: number,
    colSpan: number,
  ) => {
    for (let r = row; r < row + rowTracks; r += 1) {
      let rowArr = occupied[r]
      if (rowArr === undefined) {
        rowArr = []
        occupied[r] = rowArr
      }

      for (let c = col; c < col + colSpan; c += 1) {
        rowArr[c] = true
      }
    }
  }

  const placements = new Map<string, GridPlacement>()
  let bandTop = 1
  let bandBottom = 0

  for (const widget of widgets) {
    const colSpan = widget.colSpan
    const rowTracks = Math.max(1, Math.round(widget.rowSpan * 2))

    let placedRow: number | undefined = undefined
    let placedCol: number | undefined = undefined

    for (let c = 1; c <= gridCols - colSpan + 1; c += 1) {
      for (let r = bandTop; r <= bandBottom - rowTracks + 1; r += 1) {
        if (isFree(r, c, rowTracks, colSpan)) {
          placedRow = r
          placedCol = c
          break
        }
      }

      if (placedRow !== undefined) break
    }

    if (placedRow === undefined || placedCol === undefined) {
      if (bandBottom > 0) bandTop = bandBottom + 1
      bandBottom = bandTop + rowTracks - 1
      placedRow = bandTop
      placedCol = 1
    }

    markOccupied(placedRow, placedCol, rowTracks, colSpan)
    if (placedRow + rowTracks - 1 > bandBottom)
      bandBottom = placedRow + rowTracks - 1

    placements.set(widget.id, {
      colStart: placedCol,
      rowStart: placedRow,
    })
  }

  return placements
}

function moveWidgetId(
  ids: string[],
  fromIndex: number,
  toIndex: number,
): string[] {
  const next = [...ids]
  const [item] = next.splice(fromIndex, 1)
  if (item === undefined) return ids

  next.splice(toIndex, 0, item)
  return next
}

export interface SmartGridViewProps {
  onUnauthorized: (connectionIds: string[], message: string) => void
  widgetInputErrors: Record<string, string>
  warehousePlan: AnalyticsPlanNode[]
  sourceRevisions: AnalyticsSourceRevisions
  activeSpace: AnalyticsSpaceConfig
  upstreamStatusByNodeId: Record<string, AnalyticsUpstreamSourceStatus>
  onRetrySourceNode: (nodeId: string) => void
  resolveRowsForWorkflowNode: (node: SpaceWorkflowNodeConfig) => {
    columns: AnalyticsColumnSchema[]
    rows: AnalyticsDatasetRow[]
    rawCsvSample?: string
  }
  onGenericDrillDown: (
    sourceNode: SpaceWorkflowNodeConfig | undefined,
    categoryKey: string,
    categoryValue: string,
  ) => void
  onSetLayerMode: (mode: CanvasLayerMode) => void
  onUpdateWidgetLayout: (
    widgetId: string,
    layout: {
      colSpan?: WidgetColSpan
      rowSpan?: WidgetRowSpan
      icon?: string
      sectionId?: string
    },
  ) => void
  onReorderWidgets: (orderedVisibleIds: string[]) => void
  onAddSection?: (title: string, subtitle?: string) => void
  onUpdateSection?: (
    sectionId: string,
    patch: { title?: string; subtitle?: string },
  ) => void
  onDeleteSection?: (sectionId: string) => void
  onMoveSection?: (sectionId: string, direction: 'up' | 'down') => void
  overloadTolerancePct: number
  onSetOverloadTolerancePct: (val: number) => void
  idleTolerancePct: number
  onSetIdleTolerancePct: (val: number) => void
  estimationTolerancePct: number
  onSetEstimationTolerancePct: (val: number) => void
  isEditMode?: boolean
  showCardDetails?: boolean
}

interface SortableGridCardProps {
  widget: SpaceWidgetConfig
  placement: GridPlacement | undefined
  inputError: string | undefined
  isAnyDragging: boolean
  isEditMode: boolean
  showCardDetails: boolean
  onUnauthorized: (connectionIds: string[], message: string) => void
  warehousePlan: AnalyticsPlanNode[]
  sourceRevisions: AnalyticsSourceRevisions
  activeSpace: AnalyticsSpaceConfig
  upstreamStatus: AnalyticsUpstreamSourceStatus | undefined
  onRetrySourceNode: (nodeId: string) => void
  resolveRowsForWorkflowNode: SmartGridViewProps['resolveRowsForWorkflowNode']
  onGenericDrillDown: SmartGridViewProps['onGenericDrillDown']
  onUpdateWidgetLayout: SmartGridViewProps['onUpdateWidgetLayout']
  overloadTolerancePct: number
  onSetOverloadTolerancePct: (val: number) => void
  idleTolerancePct: number
  onSetIdleTolerancePct: (val: number) => void
  estimationTolerancePct: number
  onSetEstimationTolerancePct: (val: number) => void
  scheduleReveal: (reveal: () => void) => () => void
}

const MAX_IMMEDIATE_REVEALS = 2
const REVEAL_BATCH_SIZE = 2

function useViewportRevealScheduler(): (reveal: () => void) => () => void {
  const queueRef = useRef<Set<() => void>>(new Set())
  const immediateCountRef = useRef(0)
  const frameIdRef = useRef<number | null>(null)
  const timeoutIdRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearPendingSchedule = useCallback(() => {
    if (
      frameIdRef.current !== null &&
      typeof cancelAnimationFrame === 'function'
    ) {
      cancelAnimationFrame(frameIdRef.current)
    }
    frameIdRef.current = null

    if (timeoutIdRef.current !== null) {
      clearTimeout(timeoutIdRef.current)
      timeoutIdRef.current = null
    }
  }, [])

  const scheduleNextFlush = useCallback((flush: () => void) => {
    if (typeof requestAnimationFrame === 'function') {
      frameIdRef.current = requestAnimationFrame(flush)
      return
    }
    timeoutIdRef.current = setTimeout(flush, 0)
  }, [])

  const flushQueue = useCallback(() => {
    frameIdRef.current = null
    timeoutIdRef.current = null

    const queue = queueRef.current
    if (queue.size === 0) {
      immediateCountRef.current = 0
      return
    }

    const batch: Array<() => void> = []
    for (const reveal of queue) {
      batch.push(reveal)
      if (batch.length >= REVEAL_BATCH_SIZE) break
    }
    for (const reveal of batch) {
      queue.delete(reveal)
      reveal()
    }

    if (queue.size > 0) {
      scheduleNextFlush(flushQueue)
      return
    }

    immediateCountRef.current = 0
  }, [scheduleNextFlush])

  useEffect(() => {
    return () => {
      clearPendingSchedule()
      queueRef.current.clear()
      immediateCountRef.current = 0
    }
  }, [clearPendingSchedule])

  return useCallback(
    (reveal: () => void) => {
      if (immediateCountRef.current < MAX_IMMEDIATE_REVEALS) {
        immediateCountRef.current += 1
        reveal()
        if (frameIdRef.current === null && timeoutIdRef.current === null) {
          scheduleNextFlush(flushQueue)
        }
        return () => {}
      }

      const queue = queueRef.current
      queue.add(reveal)
      if (frameIdRef.current === null && timeoutIdRef.current === null) {
        scheduleNextFlush(flushQueue)
      }

      return () => {
        queue.delete(reveal)
      }
    },
    [flushQueue, scheduleNextFlush],
  )
}

const SortableGridCard = memo(function SortableGridCard({
  widget,
  placement,
  inputError,
  isAnyDragging,
  isEditMode,
  showCardDetails,
  onUnauthorized,
  warehousePlan,
  sourceRevisions,
  activeSpace,
  upstreamStatus,
  onRetrySourceNode,
  resolveRowsForWorkflowNode,
  onGenericDrillDown,
  onUpdateWidgetLayout,
  overloadTolerancePct,
  onSetOverloadTolerancePct,
  idleTolerancePct,
  onSetIdleTolerancePct,
  estimationTolerancePct,
  onSetEstimationTolerancePct,
  scheduleReveal,
}: SortableGridCardProps) {
  const handleRetrySource = useCallback(
    () => onRetrySourceNode(widget.sourceNodeId),
    [onRetrySourceNode, widget.sourceNodeId],
  )

  const cardRef = useRef<HTMLDivElement | null>(null)
  const handleRef = useRef<HTMLDivElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isDraggedOver, setIsDraggedOver] = useState(false)
  const [hasApproachedViewport, setHasApproachedViewport] = useState(
    () => typeof IntersectionObserver === 'undefined',
  )

  useEffect(() => {
    const card = cardRef.current
    if (card === null || hasApproachedViewport || inputError !== undefined)
      return

    let cancelReveal: (() => void) | null = null
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        observer.disconnect()
        cancelReveal = scheduleReveal(() => setHasApproachedViewport(true))
      },
      {
        root: card.closest('[data-slot="workspace-scroll"]'),
        rootMargin: '240px 0px',
      },
    )
    observer.observe(card)

    return () => {
      observer.disconnect()
      if (cancelReveal !== null) cancelReveal()
    }
  }, [hasApproachedViewport, inputError, scheduleReveal])

  useEffect(() => {
    if (!isEditMode) return

    const cardEl = cardRef.current
    const handleEl = handleRef.current
    if (cardEl === null || handleEl === null) return

    return combine(
      draggable({
        element: cardEl,
        dragHandle: handleEl,
        getInitialData: () => ({ widgetId: widget.id }),
        onDragStart: () => setIsDragging(true),
        onDrop: () => setIsDragging(false),
      }),
      dropTargetForElements({
        element: cardEl,
        canDrop: ({ source }) =>
          typeof source.data.widgetId === 'string' &&
          source.data.widgetId !== widget.id,
        getData: () => ({ widgetId: widget.id }),
        onDragEnter: () => setIsDraggedOver(true),
        onDragLeave: () => setIsDraggedOver(false),
        onDrop: () => setIsDraggedOver(false),
      }),
    )
  }, [isEditMode, widget.id])

  const colSpanClass = COL_SPAN_CLASSES[widget.colSpan]
  const rowSpanClass = ROW_SPAN_CLASSES[widget.rowSpan]

  let span4Variant: 'secondary' | 'ghost' = 'ghost'
  let span8Variant: 'secondary' | 'ghost' = 'ghost'
  let span12Variant: 'secondary' | 'ghost' = 'ghost'
  if (widget.colSpan === 4) span4Variant = 'secondary'
  if (widget.colSpan === 8) span8Variant = 'secondary'
  if (widget.colSpan === 12) span12Variant = 'secondary'

  let draggingStateAttr: '' | undefined = undefined
  if (isDragging) draggingStateAttr = ''

  let dragOverAttr: '' | undefined = undefined
  if (isDraggedOver) dragOverAttr = ''

  let placeholderTabIndex: number | undefined
  if (inputError === undefined && !hasApproachedViewport)
    placeholderTabIndex = 0

  const WidgetIcon = resolveLucideIcon(widget.icon)
  const isHalfRow = widget.rowSpan === 0.5
  let resolvedVisual = widget.widgetType
  if (widget.chartVisualType !== undefined)
    resolvedVisual = widget.chartVisualType
  const isHalfKpi = isHalfRow && resolvedVisual === 'kpi_card'

  let cardLayoutClass = 'flex-col justify-start gap-2 p-4'
  let headerClass = 'shrink-0 p-0'
  let contentClass = 'flex min-h-0 flex-1 flex-col p-0'
  if (isHalfRow) {
    cardLayoutClass = 'flex-row items-center justify-between gap-3 px-4 py-2.5'
    headerClass = 'w-1/3 min-w-0 shrink-0 p-0'
    contentClass = 'flex h-full min-w-0 flex-1 flex-col p-0'
  }

  if (isHalfKpi) {
    headerClass = 'min-w-0 flex-1 p-0'
    contentClass = 'flex shrink-0 items-center p-0'
    if (isEditMode) contentClass = 'flex shrink-0 items-center p-0 pr-14'
  }

  let sections: SpaceSectionConfig[] = []
  if (activeSpace.sections !== undefined) sections = activeSpace.sections

  let widgetSectionValue = '__none__'
  if (widget.sectionId !== undefined) widgetSectionValue = widget.sectionId

  let placementStyle:
    | (React.CSSProperties & {
        '--lg-col-start'?: string
        '--lg-row-start'?: string
      })
    | undefined = undefined
  if (placement !== undefined) {
    placementStyle = {
      '--lg-col-start': String(placement.colStart),
      '--lg-row-start': String(placement.rowStart),
    }
  }

  return (
    <Card
      ref={cardRef}
      data-slot="sortable-item"
      data-dragging={draggingStateAttr}
      data-drag-over={dragOverAttr}
      tabIndex={placeholderTabIndex}
      onFocus={() => setHasApproachedViewport(true)}
      style={placementStyle}
      className={cn(
        'border-border/70 relative flex h-full min-h-0 overflow-hidden shadow-xs transition-[border-color,background-color,box-shadow,opacity]',
        placement !== undefined &&
          'lg:[grid-column-start:var(--lg-col-start)] lg:[grid-row-start:var(--lg-row-start)]',
        cardLayoutClass,
        colSpanClass,
        rowSpanClass,
        isAnyDragging && !isDragging && !isDraggedOver && 'border-border/90',
        isDragging && 'border-muted-foreground/50 border-dashed opacity-40',
        isDraggedOver &&
          'border-primary bg-primary/10 ring-primary/40 border-2 border-dashed shadow-md ring-2',
      )}
    >
      {isDraggedOver && (
        <div className="bg-primary/5 pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-3 backdrop-blur-[1px]">
          <span className="border-primary bg-background/95 text-primary max-w-full truncate rounded-md border border-dashed px-3 py-1.5 text-xs font-semibold shadow-sm">
            Soltar aqui ({widget.colSpan}/12 · {widget.rowSpan}L)
          </span>
        </div>
      )}

      {isEditMode && (
        <div className="bg-background/90 absolute top-1.5 right-1.5 z-10 flex items-center gap-0.5 rounded-md border p-0.5 shadow-xs backdrop-blur-xs">
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-6"
                title={`Ajustar dimensões (${widget.colSpan}/12 × ${widget.rowSpan}L)`}
                aria-label={`Ajustar dimensões (${widget.colSpan}/12 × ${widget.rowSpan}L)`}
              >
                <Pencil className="size-3" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 space-y-3 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold">
                  Atalhos de largura
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant={span4Variant}
                    className="size-6"
                    title="4 Colunas (4/12)"
                    aria-label="4 Colunas (4/12)"
                    onClick={() =>
                      onUpdateWidgetLayout(widget.id, { colSpan: 4 })
                    }
                  >
                    <Square className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant={span8Variant}
                    className="size-6"
                    title="8 Colunas (8/12)"
                    aria-label="8 Colunas (8/12)"
                    onClick={() =>
                      onUpdateWidgetLayout(widget.id, { colSpan: 8 })
                    }
                  >
                    <Columns2 className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant={span12Variant}
                    className="size-6"
                    title="Largura Total (12/12)"
                    aria-label="Largura Total (12/12)"
                    onClick={() =>
                      onUpdateWidgetLayout(widget.id, { colSpan: 12 })
                    }
                  >
                    <Columns3 className="size-3" />
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Largura (Colunas)</span>
                  <span className="text-muted-foreground">
                    {widget.colSpan}/12
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {ALL_COL_SPANS.map((col) => {
                    let colVariant: 'default' | 'outline' = 'outline'
                    if (widget.colSpan === col) colVariant = 'default'

                    return (
                      <Button
                        key={col}
                        type="button"
                        size="sm"
                        variant={colVariant}
                        className="h-6 px-0 text-[11px]"
                        onClick={() =>
                          onUpdateWidgetLayout(widget.id, { colSpan: col })
                        }
                      >
                        {col}
                      </Button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>Altura (Linhas · 160px/L)</span>
                  <span className="text-muted-foreground">
                    {widget.rowSpan}L
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {ALL_ROW_SPANS.map((row) => {
                    let rowVariant: 'default' | 'outline' = 'outline'
                    if (widget.rowSpan === row) rowVariant = 'default'

                    return (
                      <Button
                        key={row}
                        type="button"
                        size="sm"
                        variant={rowVariant}
                        className="h-6 px-0 text-[11px]"
                        onClick={() =>
                          onUpdateWidgetLayout(widget.id, { rowSpan: row })
                        }
                      >
                        {row}L
                      </Button>
                    )
                  })}
                </div>
              </div>

              {sections.length > 0 && (
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold">Seção</Label>
                  <Select
                    value={widgetSectionValue}
                    onValueChange={(val) => {
                      if (val === '__none__') {
                        onUpdateWidgetLayout(widget.id, {
                          sectionId: undefined,
                        })
                        return
                      }

                      onUpdateWidgetLayout(widget.id, { sectionId: val })
                    }}
                  >
                    <SelectTrigger className="h-7 w-full text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="__none__">Sem seção</SelectItem>
                        {sections.map((section) => (
                          <SelectItem key={section.id} value={section.id}>
                            {section.title}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </PopoverContent>
          </Popover>

          <div
            ref={handleRef}
            role="button"
            tabIndex={0}
            data-slot="sortable-item-handle"
            className="text-muted-foreground hover:text-foreground hover:bg-accent inline-flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-sm select-none active:cursor-grabbing"
            title="Arrastar para reordenar"
            aria-label={`Arrastar ${widget.title}`}
          >
            <GripVertical className="size-3.5" />
          </div>
        </div>
      )}

      <CardHeader className={headerClass}>
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-1.5 truncate text-sm font-semibold">
            {WidgetIcon !== undefined && (
              <WidgetIcon className="text-muted-foreground size-4 shrink-0" />
            )}
            <span className="truncate">{widget.title}</span>
          </CardTitle>
          <CardDescription className="mt-0.5 truncate text-xs">
            {widget.subtitle}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent
        className={cn(contentClass, isAnyDragging && 'pointer-events-none')}
      >
        {inputError !== undefined && (
          <p role="alert" className="text-destructive text-sm">
            {inputError} Ajuste o gráfico no Background.
          </p>
        )}
        {inputError === undefined && !hasApproachedViewport && (
          <AnalyticsViewportPlaceholder widget={widget} />
        )}
        {inputError === undefined && hasApproachedViewport && (
          <GenericWidgetRenderer
            onUnauthorized={onUnauthorized}
            warehousePlan={warehousePlan}
            sourceRevisions={sourceRevisions}
            widget={widget}
            activeSpace={activeSpace}
            upstreamStatus={upstreamStatus}
            onRetrySource={handleRetrySource}
            resolveRowsForWorkflowNode={resolveRowsForWorkflowNode}
            onGenericDrillDown={onGenericDrillDown}
            overloadTolerancePct={overloadTolerancePct}
            onSetOverloadTolerancePct={onSetOverloadTolerancePct}
            idleTolerancePct={idleTolerancePct}
            onSetIdleTolerancePct={onSetIdleTolerancePct}
            estimationTolerancePct={estimationTolerancePct}
            onSetEstimationTolerancePct={onSetEstimationTolerancePct}
            showDetails={showCardDetails}
          />
        )}
      </CardContent>
    </Card>
  )
})

interface SmartWidgetGridProps {
  widgets: SpaceWidgetConfig[]
  widgetInputErrors: Record<string, string>
  isAnyDragging: boolean
  isEditMode: boolean
  showCardDetails: boolean
  onUnauthorized: (connectionIds: string[], message: string) => void
  warehousePlan: AnalyticsPlanNode[]
  sourceRevisions: AnalyticsSourceRevisions
  activeSpace: AnalyticsSpaceConfig
  upstreamStatusByNodeId: Record<string, AnalyticsUpstreamSourceStatus>
  onRetrySourceNode: (nodeId: string) => void
  resolveRowsForWorkflowNode: SmartGridViewProps['resolveRowsForWorkflowNode']
  onGenericDrillDown: SmartGridViewProps['onGenericDrillDown']
  onUpdateWidgetLayout: SmartGridViewProps['onUpdateWidgetLayout']
  overloadTolerancePct: number
  onSetOverloadTolerancePct: (val: number) => void
  idleTolerancePct: number
  onSetIdleTolerancePct: (val: number) => void
  estimationTolerancePct: number
  onSetEstimationTolerancePct: (val: number) => void
  scheduleReveal: (reveal: () => void) => () => void
}

function SmartWidgetGrid({
  widgets,
  widgetInputErrors,
  isAnyDragging,
  isEditMode,
  showCardDetails,
  onUnauthorized,
  warehousePlan,
  sourceRevisions,
  activeSpace,
  upstreamStatusByNodeId,
  onRetrySourceNode,
  resolveRowsForWorkflowNode,
  onGenericDrillDown,
  onUpdateWidgetLayout,
  overloadTolerancePct,
  onSetOverloadTolerancePct,
  idleTolerancePct,
  onSetIdleTolerancePct,
  estimationTolerancePct,
  onSetEstimationTolerancePct,
  scheduleReveal,
}: SmartWidgetGridProps) {
  const placements = computeDenseGridPlacement(widgets)

  return (
    <div className="grid w-full min-w-0 grid-flow-dense grid-cols-1 gap-3 lg:auto-rows-[74px] lg:grid-cols-12">
      {widgets.map((widget) => (
        <SortableGridCard
          key={widget.id}
          widget={widget}
          placement={placements.get(widget.id)}
          inputError={widgetInputErrors[widget.id]}
          isAnyDragging={isAnyDragging}
          isEditMode={isEditMode}
          showCardDetails={showCardDetails}
          onUnauthorized={onUnauthorized}
          warehousePlan={warehousePlan}
          sourceRevisions={sourceRevisions}
          activeSpace={activeSpace}
          upstreamStatus={upstreamStatusByNodeId[widget.sourceNodeId]}
          onRetrySourceNode={onRetrySourceNode}
          resolveRowsForWorkflowNode={resolveRowsForWorkflowNode}
          onGenericDrillDown={onGenericDrillDown}
          onUpdateWidgetLayout={onUpdateWidgetLayout}
          overloadTolerancePct={overloadTolerancePct}
          onSetOverloadTolerancePct={onSetOverloadTolerancePct}
          idleTolerancePct={idleTolerancePct}
          onSetIdleTolerancePct={onSetIdleTolerancePct}
          estimationTolerancePct={estimationTolerancePct}
          onSetEstimationTolerancePct={onSetEstimationTolerancePct}
          scheduleReveal={scheduleReveal}
        />
      ))}
    </div>
  )
}

export function SmartGridView({
  onUnauthorized,
  warehousePlan,
  widgetInputErrors,
  sourceRevisions,
  activeSpace,
  upstreamStatusByNodeId,
  onRetrySourceNode,
  resolveRowsForWorkflowNode,
  onGenericDrillDown,
  onSetLayerMode,
  onUpdateWidgetLayout,
  onReorderWidgets,
  onAddSection,
  onUpdateSection,
  onDeleteSection,
  onMoveSection,
  overloadTolerancePct,
  onSetOverloadTolerancePct,
  idleTolerancePct,
  onSetIdleTolerancePct,
  estimationTolerancePct,
  onSetEstimationTolerancePct,
  isEditMode = true,
  showCardDetails = true,
}: SmartGridViewProps) {
  const [newSectionOpen, setNewSectionOpen] = useState(false)
  const [newSectionTitle, setNewSectionTitle] = useState('')
  const [newSectionSubtitle, setNewSectionSubtitle] = useState('')
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null)
  const [editSectionTitle, setEditSectionTitle] = useState('')
  const [editSectionSubtitle, setEditSectionSubtitle] = useState('')

  const visibleWidgets = useMemo(
    () => activeSpace.widgets.filter((w) => w.visible),
    [activeSpace.widgets],
  )

  const sections = useMemo(() => {
    if (activeSpace.sections === undefined) return []

    return activeSpace.sections
  }, [activeSpace.sections])

  const [isAnyDragging, setIsAnyDragging] = useState(false)
  const scheduleReveal = useViewportRevealScheduler()

  useEffect(() => {
    return monitorForElements({
      canMonitor: ({ source }) => typeof source.data.widgetId === 'string',
      onDragStart: () => setIsAnyDragging(true),
      onDrop: ({ source, location }) => {
        setIsAnyDragging(false)

        const sourceId = source.data.widgetId
        if (typeof sourceId !== 'string') return

        const targetRecord = location.current.dropTargets.find(
          (target) => typeof target.data.widgetId === 'string',
        )
        if (targetRecord === undefined) return

        const targetId = targetRecord.data.widgetId
        if (typeof targetId !== 'string' || sourceId === targetId) return

        const visibleIds = visibleWidgets.map((w) => w.id)
        const oldIndex = visibleIds.indexOf(sourceId)
        const newIndex = visibleIds.indexOf(targetId)
        if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return

        onReorderWidgets(moveWidgetId(visibleIds, oldIndex, newIndex))
      },
    })
  }, [onReorderWidgets, visibleWidgets])

  if (visibleWidgets.length === 0) {
    return (
      <Card className="border-border/70 flex flex-col items-center justify-center p-12 text-center shadow-xs">
        <div className="bg-muted flex size-14 items-center justify-center rounded-full">
          <FolderOpen className="text-muted-foreground size-7" />
        </div>
        <h3 className="mt-4 text-base font-bold">
          Nenhum gráfico neste espaço ainda
        </h3>
        <p className="text-muted-foreground mt-1 max-w-md text-xs leading-relaxed">
          Este espaço está completamente em branco. Abra a aba Background para
          extrair (E), transformar (T) e publicar (L) os gráficos desejados.
        </p>
        <div className="mt-5 flex items-center gap-2">
          <Button
            size="sm"
            variant="default"
            className="gap-1.5 text-xs"
            onClick={() => onSetLayerMode('background')}
          >
            <Workflow className="size-3.5" />
            Abrir Background e Conectar Dados
          </Button>
        </div>
      </Card>
    )
  }

  const addSectionControl = isEditMode && onAddSection !== undefined && (
    <div className="flex items-center justify-end">
      <Popover open={newSectionOpen} onOpenChange={setNewSectionOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
          >
            <Plus className="size-3.5" />
            Nova seção
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 space-y-2.5 p-3">
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">Título da seção</Label>
            <Input
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="Ex: Resumo & Metas"
              className="h-8 text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-semibold">
              Subtítulo (opcional)
            </Label>
            <Input
              value={newSectionSubtitle}
              onChange={(e) => setNewSectionSubtitle(e.target.value)}
              placeholder="Descrição curta da seção"
              className="h-8 text-xs"
            />
          </div>
          <div className="flex justify-end gap-1.5 pt-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => setNewSectionOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              disabled={newSectionTitle.trim() === ''}
              onClick={() => {
                onAddSection(newSectionTitle, newSectionSubtitle)
                setNewSectionTitle('')
                setNewSectionSubtitle('')
                setNewSectionOpen(false)
              }}
            >
              Criar seção
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )

  if (sections.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {addSectionControl}
        <SmartWidgetGrid
          widgets={visibleWidgets}
          widgetInputErrors={widgetInputErrors}
          isAnyDragging={isAnyDragging}
          isEditMode={isEditMode}
          showCardDetails={showCardDetails}
          onUnauthorized={onUnauthorized}
          warehousePlan={warehousePlan}
          sourceRevisions={sourceRevisions}
          activeSpace={activeSpace}
          upstreamStatusByNodeId={upstreamStatusByNodeId}
          onRetrySourceNode={onRetrySourceNode}
          resolveRowsForWorkflowNode={resolveRowsForWorkflowNode}
          onGenericDrillDown={onGenericDrillDown}
          onUpdateWidgetLayout={onUpdateWidgetLayout}
          overloadTolerancePct={overloadTolerancePct}
          onSetOverloadTolerancePct={onSetOverloadTolerancePct}
          idleTolerancePct={idleTolerancePct}
          onSetIdleTolerancePct={onSetIdleTolerancePct}
          estimationTolerancePct={estimationTolerancePct}
          onSetEstimationTolerancePct={onSetEstimationTolerancePct}
          scheduleReveal={scheduleReveal}
        />
      </div>
    )
  }

  const sectionIds = new Set(sections.map((s) => s.id))
  const ungroupedWidgets = visibleWidgets.filter(
    (w) => w.sectionId === undefined || !sectionIds.has(w.sectionId),
  )

  return (
    <div className="flex flex-col gap-6">
      {addSectionControl}

      {sections.map((section, sectionIndex) => {
        const sectionWidgets = visibleWidgets.filter(
          (w) => w.sectionId === section.id,
        )

        if (!isEditMode && sectionWidgets.length === 0) return null

        return (
          <section key={section.id} className="flex flex-col gap-3">
            <div className="border-border/60 flex flex-wrap items-center justify-between gap-2 border-b pb-1.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-sm font-semibold">
                    {section.title}
                  </h3>
                  <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium">
                    {sectionWidgets.length}
                  </span>
                </div>
                {section.subtitle !== undefined &&
                  section.subtitle.trim() !== '' && (
                    <p className="text-muted-foreground truncate text-xs">
                      {section.subtitle}
                    </p>
                  )}
              </div>

              {isEditMode && (
                <div className="flex shrink-0 items-center gap-1">
                  {onMoveSection !== undefined && (
                    <>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        disabled={sectionIndex === 0}
                        title="Mover seção para cima"
                        aria-label={`Mover ${section.title} para cima`}
                        onClick={() => onMoveSection(section.id, 'up')}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-6"
                        disabled={sectionIndex === sections.length - 1}
                        title="Mover seção para baixo"
                        aria-label={`Mover ${section.title} para baixo`}
                        onClick={() => onMoveSection(section.id, 'down')}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                    </>
                  )}

                  {onUpdateSection !== undefined && (
                    <Popover
                      open={editingSectionId === section.id}
                      onOpenChange={(open) => {
                        if (!open) {
                          setEditingSectionId(null)
                          return
                        }

                        setEditingSectionId(section.id)
                        setEditSectionTitle(section.title)
                        let currentSub = ''
                        if (section.subtitle !== undefined)
                          currentSub = section.subtitle
                        setEditSectionSubtitle(currentSub)
                      }}
                    >
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="size-6"
                          title="Editar seção"
                          aria-label={`Editar seção ${section.title}`}
                        >
                          <Pencil className="size-3" />
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        className="w-72 space-y-2.5 p-3"
                      >
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold">
                            Título
                          </Label>
                          <Input
                            value={editSectionTitle}
                            onChange={(e) =>
                              setEditSectionTitle(e.target.value)
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] font-semibold">
                            Subtítulo
                          </Label>
                          <Input
                            value={editSectionSubtitle}
                            onChange={(e) =>
                              setEditSectionSubtitle(e.target.value)
                            }
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5 pt-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs"
                            onClick={() => setEditingSectionId(null)}
                          >
                            Cancelar
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 text-xs"
                            disabled={editSectionTitle.trim() === ''}
                            onClick={() => {
                              onUpdateSection(section.id, {
                                title: editSectionTitle,
                                subtitle: editSectionSubtitle,
                              })
                              setEditingSectionId(null)
                            }}
                          >
                            Salvar
                          </Button>
                        </div>
                      </PopoverContent>
                    </Popover>
                  )}

                  {onDeleteSection !== undefined && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-destructive hover:text-destructive size-6"
                      title="Excluir seção"
                      aria-label={`Excluir seção ${section.title}`}
                      onClick={() => onDeleteSection(section.id)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </div>

            {sectionWidgets.length > 0 && (
              <SmartWidgetGrid
                widgets={sectionWidgets}
                widgetInputErrors={widgetInputErrors}
                isAnyDragging={isAnyDragging}
                isEditMode={isEditMode}
                showCardDetails={showCardDetails}
                onUnauthorized={onUnauthorized}
                warehousePlan={warehousePlan}
                sourceRevisions={sourceRevisions}
                activeSpace={activeSpace}
                upstreamStatusByNodeId={upstreamStatusByNodeId}
                onRetrySourceNode={onRetrySourceNode}
                resolveRowsForWorkflowNode={resolveRowsForWorkflowNode}
                onGenericDrillDown={onGenericDrillDown}
                onUpdateWidgetLayout={onUpdateWidgetLayout}
                overloadTolerancePct={overloadTolerancePct}
                onSetOverloadTolerancePct={onSetOverloadTolerancePct}
                idleTolerancePct={idleTolerancePct}
                onSetIdleTolerancePct={onSetIdleTolerancePct}
                estimationTolerancePct={estimationTolerancePct}
                onSetEstimationTolerancePct={onSetEstimationTolerancePct}
                scheduleReveal={scheduleReveal}
              />
            )}

            {sectionWidgets.length === 0 && isEditMode && (
              <div className="border-border/60 text-muted-foreground rounded-lg border border-dashed p-6 text-center text-xs">
                Nenhum gráfico nesta seção. Abra o lápis de um card para movê-lo
                para cá.
              </div>
            )}
          </section>
        )
      })}

      {ungroupedWidgets.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="border-border/60 flex items-center gap-2 border-b pb-1.5">
            <h3 className="text-sm font-semibold">Outros Gráficos</h3>
            <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-[10px] font-medium">
              {ungroupedWidgets.length}
            </span>
          </div>
          <SmartWidgetGrid
            widgets={ungroupedWidgets}
            widgetInputErrors={widgetInputErrors}
            isAnyDragging={isAnyDragging}
            isEditMode={isEditMode}
            showCardDetails={showCardDetails}
            onUnauthorized={onUnauthorized}
            warehousePlan={warehousePlan}
            sourceRevisions={sourceRevisions}
            activeSpace={activeSpace}
            upstreamStatusByNodeId={upstreamStatusByNodeId}
            onRetrySourceNode={onRetrySourceNode}
            resolveRowsForWorkflowNode={resolveRowsForWorkflowNode}
            onGenericDrillDown={onGenericDrillDown}
            onUpdateWidgetLayout={onUpdateWidgetLayout}
            overloadTolerancePct={overloadTolerancePct}
            onSetOverloadTolerancePct={onSetOverloadTolerancePct}
            idleTolerancePct={idleTolerancePct}
            onSetIdleTolerancePct={onSetIdleTolerancePct}
            estimationTolerancePct={estimationTolerancePct}
            onSetEstimationTolerancePct={onSetEstimationTolerancePct}
            scheduleReveal={scheduleReveal}
          />
        </section>
      )}
    </div>
  )
}
