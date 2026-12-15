import type { AddonObserverTimelineTrackSummary } from '@rastrokit/application'
import { useTimelineContext } from 'dnd-timeline'
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Clock,
  Coffee,
  Settings,
} from 'lucide-react'
import { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'

import {
  formatDuration,
  type MonitoringAddonLane,
  type MonitoringTimelineItem,
} from '../monitoring-utils'
import { MonitoringTimelineAxis } from './monitoring-timeline-axis'
import { MonitoringTimelineRow } from './monitoring-timeline-row'

export interface AddonTimelineGroup {
  readonly track: AddonObserverTimelineTrackSummary
  readonly lanes: readonly MonitoringAddonLane[]
  readonly canConfigure: boolean
}

interface MonitoringTimelineBoardProps {
  readonly trackedItems: readonly MonitoringTimelineItem[]
  readonly idleItems: readonly MonitoringTimelineItem[]
  readonly addonGroups: readonly AddonTimelineGroup[]
  readonly trackedCount: number
  readonly gapCount: number
  readonly totalIdleSeconds: number
  readonly selectedItemId: string | null
  readonly onSelectItem: (item: MonitoringTimelineItem) => void
  readonly onOpenAddonSettings: (addonId: string) => void
  readonly nowMs: number
  readonly showNowIndicator: boolean
}

const COLLAPSED_SECTIONS_STORAGE_KEY = 'rastro:watch:collapsed-sections'

function loadCollapsedSections(): Record<string, boolean> {
  if (typeof window === 'undefined') return {}

  try {
    const raw = window.localStorage.getItem(COLLAPSED_SECTIONS_STORAGE_KEY)
    if (!raw) return {}

    const parsed: Record<string, boolean> = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }

    const sanitized: Record<string, boolean> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (value === true) {
        sanitized[key] = true
      }
    }

    return sanitized
  } catch {
    return {}
  }
}

function saveCollapsedSections(state: Record<string, boolean>): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(
      COLLAPSED_SECTIONS_STORAGE_KEY,
      JSON.stringify(state),
    )
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function MonitoringTimelineBoard({
  trackedItems,
  idleItems,
  addonGroups,
  trackedCount,
  gapCount,
  totalIdleSeconds,
  selectedItemId,
  onSelectItem,
  onOpenAddonSettings,
  nowMs,
  showNowIndicator,
}: MonitoringTimelineBoardProps) {
  const { setTimelineRef, style } = useTimelineContext()
  const [collapsedSections, setCollapsedSections] = useState<
    Record<string, boolean>
  >(() => loadCollapsedSections())

  const toggleSection = (sectionId: string) => {
    setCollapsedSections((prev) => {
      const next = {
        ...prev,
        [sectionId]: !prev[sectionId],
      }
      saveCollapsedSections(next)
      return next
    })
  }

  const isCoreOpen = !collapsedSections['rastro-core']

  return (
    <TooltipProvider delayDuration={250}>
      <div
        ref={setTimelineRef}
        style={style}
        className="bg-card/50 flex flex-1 flex-col gap-3.5 overflow-y-auto rounded-lg border p-4"
      >
        <MonitoringTimelineAxis
          nowMs={nowMs}
          showNowIndicator={showNowIndicator}
        />

        <Collapsible
          open={isCoreOpen}
          onOpenChange={() => toggleSection('rastro-core')}
          className="bg-background/60 flex flex-col gap-2.5 rounded-lg border p-3.5"
        >
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 text-left"
            >
              <div className="flex items-center gap-1.5">
                {isCoreOpen ? (
                  <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
                )}
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
                  Entradas de Tempo &amp; Ociosidade
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Badge
                  variant="outline"
                  className="rounded-md font-mono text-[10px] text-emerald-700 dark:text-emerald-300"
                >
                  {trackedCount}{' '}
                  {trackedCount === 1
                    ? 'entrada de tempo'
                    : 'entradas de tempo'}
                </Badge>

                {gapCount > 0 && (
                  <Badge
                    variant="outline"
                    className="rounded-md border-amber-500/50 bg-amber-500/10 font-mono text-[10px] text-amber-700 dark:text-amber-300"
                  >
                    {gapCount} {gapCount === 1 ? 'gap' : 'gaps'}
                  </Badge>
                )}

                {totalIdleSeconds > 0 && (
                  <Badge
                    variant="outline"
                    className="rounded-md font-mono text-[10px]"
                  >
                    {formatDuration(totalIdleSeconds)} AFK
                  </Badge>
                )}
              </div>
            </button>
          </CollapsibleTrigger>

          <CollapsibleContent className="flex flex-col gap-2.5">
            <MonitoringTimelineRow
              id="core-tracked"
              sidebar={
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <Clock className="size-3.5 shrink-0" />
                  <span>Apontado</span>
                </div>
              }
              items={trackedItems}
              selectedItemId={selectedItemId}
              onSelectItem={onSelectItem}
              nowMs={nowMs}
              showNowIndicator={showNowIndicator}
              emptyLabel="Nenhuma entrada de tempo registrado nesta data"
            />

            <MonitoringTimelineRow
              id="core-idle"
              sidebar={
                <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
                  <Coffee className="size-3.5 shrink-0" />
                  <span>Ociosidade (AFK)</span>
                </div>
              }
              items={idleItems}
              selectedItemId={selectedItemId}
              onSelectItem={onSelectItem}
              nowMs={nowMs}
              showNowIndicator={showNowIndicator}
              emptyLabel="Sem intervalos ociosos registrados"
              compact
            />
          </CollapsibleContent>
        </Collapsible>

        {addonGroups.length === 0 && (
          <div className="border-border/60 bg-muted/10 text-muted-foreground rounded-lg border border-dashed p-6 text-center text-xs">
            Nenhum addon observador registrou blocos de atividade para esta
            data.
          </div>
        )}

        {addonGroups.map(({ track, lanes, canConfigure }) => {
          const totalSessions = lanes.reduce(
            (sum, lane) => sum + lane.items.length,
            0,
          )
          const sectionId = `addon:${track.addonId}`
          const isOpen = !collapsedSections[sectionId]

          return (
            <Collapsible
              key={track.addonId}
              open={isOpen}
              onOpenChange={() => toggleSection(sectionId)}
              className="bg-background/60 flex flex-col gap-2.5 rounded-lg border p-3.5"
            >
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      className="flex cursor-pointer items-center gap-2 text-left"
                    >
                      {isOpen ? (
                        <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
                      ) : (
                        <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
                      )}
                      {track.addonIconUrl ? (
                        <img
                          src={track.addonIconUrl}
                          alt=""
                          className="size-4 shrink-0 rounded-sm object-contain"
                        />
                      ) : (
                        <div className="bg-muted flex size-5 shrink-0 items-center justify-center rounded-md border">
                          <Activity className="text-muted-foreground size-3" />
                        </div>
                      )}
                      <span className="text-xs font-semibold">
                        {track.addonName}
                      </span>
                    </button>
                  </CollapsibleTrigger>

                  {canConfigure && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={`Configurar ${track.addonName}`}
                          onClick={() => onOpenAddonSettings(track.addonId)}
                          className="group/gear text-muted-foreground/60 hover:bg-muted hover:text-foreground focus-visible:ring-ring inline-flex size-6 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 focus-visible:ring-1 focus-visible:outline-none"
                        >
                          <Settings className="size-3.5 transition-transform duration-200 group-hover/gear:rotate-45" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="top">
                        Configurar {track.addonName}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>

                <Badge
                  variant="outline"
                  className="rounded-md font-mono text-[10px]"
                >
                  {totalSessions} {totalSessions === 1 ? 'sessão' : 'sessões'} ·{' '}
                  {track.items.length}{' '}
                  {track.items.length === 1 ? 'foco' : 'focos'} ·{' '}
                  {formatDuration(track.totalSeconds)}
                </Badge>
              </div>

              <CollapsibleContent className="flex flex-col gap-2.5">
                {lanes.length === 0 && (
                  <MonitoringTimelineRow
                    id={`addon-${track.addonId}-empty`}
                    sidebar={
                      <span className="text-muted-foreground truncate text-xs">
                        Atividades capturadas
                      </span>
                    }
                    items={[]}
                    selectedItemId={selectedItemId}
                    onSelectItem={onSelectItem}
                    nowMs={nowMs}
                    showNowIndicator={showNowIndicator}
                    emptyLabel="Sem blocos neste período"
                  />
                )}

                {lanes.map((lane) => (
                  <MonitoringTimelineRow
                    key={lane.rowId}
                    id={lane.rowId}
                    sidebar={
                      <div className="flex w-full min-w-0 items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {lane.iconUrl ? (
                            <img
                              src={lane.iconUrl}
                              alt=""
                              className="size-4 shrink-0 rounded-sm object-contain"
                            />
                          ) : (
                            <Activity className="text-muted-foreground size-3.5 shrink-0" />
                          )}
                          <span
                            title={lane.label}
                            className="truncate text-xs font-medium"
                          >
                            {lane.label}
                          </span>
                        </div>
                        <span className="text-muted-foreground shrink-0 font-mono text-[10px]">
                          {lane.isEventGroup && lane.focusCount}
                          {!lane.isEventGroup &&
                            formatDuration(lane.totalSeconds)}
                        </span>
                      </div>
                    }
                    items={lane.items}
                    selectedItemId={selectedItemId}
                    onSelectItem={onSelectItem}
                    nowMs={nowMs}
                    showNowIndicator={showNowIndicator}
                    emptyLabel="Sem blocos neste período"
                  />
                ))}
              </CollapsibleContent>
            </Collapsible>
          )
        })}
      </div>
    </TooltipProvider>
  )
}
