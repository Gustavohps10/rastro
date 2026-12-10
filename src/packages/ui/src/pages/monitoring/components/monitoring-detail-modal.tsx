import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Plus,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import type { PendingTimeEntryDraft } from '@/stores/pendingTimeEntryDraftStore'

import {
  formatDuration,
  formatTimeRange,
  type MonitoringSelection,
  type MonitoringSessionBreakdownItem,
} from '../monitoring-utils'

interface MonitoringDetailModalProps {
  readonly selected: MonitoringSelection | null
  readonly onClose: () => void
  readonly onOpenTimeEntries: () => void
  readonly onCreateTimeEntry: (draft: PendingTimeEntryDraft) => void
}

function buildObservedItemComment(laneLabel: string, title: string): string {
  const normalizedLane = laneLabel.trim()
  const normalizedTitle = title.trim()

  if (
    !normalizedLane ||
    normalizedLane.toLowerCase() === normalizedTitle.toLowerCase()
  ) {
    return normalizedTitle
  }

  return `${normalizedLane} — ${normalizedTitle}`
}

function buildObservedSessionComment(
  laneLabel: string,
  breakdown: readonly MonitoringSessionBreakdownItem[],
): string {
  const firstEntry = breakdown[0]
  if (breakdown.length === 1 && firstEntry) {
    return buildObservedItemComment(laneLabel, firstEntry.title)
  }

  const topTitles = breakdown
    .slice(0, 3)
    .map((entry) => entry.title.trim())
    .filter((title) => title.length > 0)

  if (topTitles.length === 0) {
    return laneLabel
  }

  return `${laneLabel} — ${topTitles.join(', ')}`
}

export function MonitoringDetailModal({
  selected,
  onClose,
  onOpenTimeEntries,
  onCreateTimeEntry,
}: MonitoringDetailModalProps) {
  const handleOpenChange = (open: boolean) => {
    if (!open) {
      onClose()
    }
  }

  return (
    <Dialog open={selected !== null} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-2xl">
        {selected?.kind === 'observed' && (
          <>
            <DialogHeader className="pr-6">
              <div className="flex items-start gap-3">
                {selected.iconUrl ? (
                  <img
                    src={selected.iconUrl}
                    alt=""
                    className="mt-0.5 size-8 shrink-0 rounded-md object-contain"
                  />
                ) : (
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-sky-500/40 bg-sky-500/15">
                    <Activity className="size-4 text-sky-600 dark:text-sky-400" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="truncate text-base">
                      {selected.laneLabel}
                    </DialogTitle>
                    <Badge
                      variant="outline"
                      className="rounded-md font-mono text-[11px]"
                    >
                      {formatDuration(selected.durationSeconds)}
                    </Badge>
                  </div>

                  <DialogDescription className="text-xs">
                    {selected.addonName} · Sessão{' '}
                    {formatTimeRange(selected.startMs, selected.endMs)} ·{' '}
                    {selected.focusCount}{' '}
                    {selected.focusCount === 1 ? 'foco' : 'focos'} ·{' '}
                    {selected.breakdown.length}{' '}
                    {selected.breakdown.length === 1
                      ? 'janela/aba'
                      : 'janelas/abas'}{' '}
                    (agrupado por título igual)
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <div className="border-border/60 min-h-0 flex-1 space-y-1.5 overflow-y-auto border-t pt-3 pr-1">
              {selected.breakdown.map((entry) => (
                <div
                  key={entry.key}
                  className="bg-muted/25 border-border/60 flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{entry.title}</div>
                    {entry.subtitle && (
                      <div className="text-muted-foreground text-xs break-words">
                        {entry.subtitle}
                      </div>
                    )}
                    <div className="text-muted-foreground text-[11px]">
                      {entry.focusCount}{' '}
                      {entry.focusCount === 1 ? 'foco' : 'focos'} ·{' '}
                      {formatTimeRange(entry.firstStartMs, entry.lastEndMs)}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <div className="bg-muted hidden h-1.5 w-20 overflow-hidden rounded-sm sm:block">
                      <div
                        style={{ width: `${entry.percentage}%` }}
                        className="h-full bg-sky-500"
                      />
                    </div>

                    <span className="w-14 text-right font-mono text-[11px] font-semibold">
                      {formatDuration(entry.totalSeconds)}
                    </span>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 rounded-md px-2 text-[11px]"
                      onClick={() =>
                        onCreateTimeEntry({
                          startDate: new Date(entry.firstStartMs).toISOString(),
                          endDate: new Date(entry.lastEndMs).toISOString(),
                          durationSeconds: entry.totalSeconds,
                          comments: buildObservedItemComment(
                            selected.laneLabel,
                            entry.title,
                          ),
                        })
                      }
                    >
                      <Plus className="size-3" />
                      Apontar
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <DialogFooter className="border-border/60 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-md text-xs"
                onClick={onClose}
              >
                Fechar
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 rounded-md text-xs"
                onClick={() =>
                  onCreateTimeEntry({
                    startDate: new Date(selected.startMs).toISOString(),
                    endDate: new Date(selected.endMs).toISOString(),
                    durationSeconds: selected.durationSeconds,
                    comments: buildObservedSessionComment(
                      selected.laneLabel,
                      selected.breakdown,
                    ),
                  })
                }
              >
                <Plus className="size-3.5" />
                Apontar sessão ({formatDuration(selected.durationSeconds)})
              </Button>
            </DialogFooter>
          </>
        )}

        {selected?.kind === 'gap' && (
          <>
            <DialogHeader className="pr-6">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-amber-500/40 bg-amber-500/15">
                  <AlertTriangle className="size-4 text-amber-600 dark:text-amber-400" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-base">
                      Intervalo não apontado (Gap)
                    </DialogTitle>
                    <Badge
                      variant="outline"
                      className="rounded-md border-amber-500/50 bg-amber-500/10 font-mono text-[11px] text-amber-700 dark:text-amber-300"
                    >
                      {formatDuration(selected.durationSeconds)}
                    </Badge>
                  </div>

                  <DialogDescription className="text-xs">
                    {formatTimeRange(selected.startMs, selected.endMs)} · Houve
                    atividade observada sem apontamento correspondente.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <DialogFooter className="border-border/60 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-md text-xs"
                onClick={onClose}
              >
                Fechar
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 rounded-md text-xs"
                onClick={() =>
                  onCreateTimeEntry({
                    startDate: new Date(selected.startMs).toISOString(),
                    endDate: new Date(selected.endMs).toISOString(),
                    durationSeconds: selected.durationSeconds,
                    comments: '',
                  })
                }
              >
                <Plus className="size-3.5" />
                Criar apontamento
              </Button>
            </DialogFooter>
          </>
        )}

        {selected?.kind === 'tracked' && (
          <>
            <DialogHeader className="pr-6">
              <div className="flex items-start gap-3">
                <div
                  className={cn(
                    'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border',
                    selected.isPending
                      ? 'border-amber-500/40 bg-amber-500/15'
                      : 'border-emerald-500/40 bg-emerald-500/15',
                  )}
                >
                  {selected.isPending ? (
                    <Clock className="size-4 text-amber-600 dark:text-amber-400" />
                  ) : (
                    <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="truncate text-base">
                      {selected.title}
                    </DialogTitle>
                    <Badge
                      variant="outline"
                      className="rounded-md font-mono text-[11px]"
                    >
                      {formatDuration(selected.durationSeconds)}
                    </Badge>
                  </div>

                  <DialogDescription className="text-xs">
                    {selected.taskId ? `#${selected.taskId} · ` : ''}
                    {formatTimeRange(selected.startMs, selected.endMs)}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <DialogFooter className="border-border/60 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-md text-xs"
                onClick={onClose}
              >
                Fechar
              </Button>
              <Button
                type="button"
                size="sm"
                className="rounded-md text-xs"
                onClick={onOpenTimeEntries}
              >
                Ver em Apontamentos
              </Button>
            </DialogFooter>
          </>
        )}

        {selected?.kind === 'idle' && (
          <>
            <DialogHeader className="pr-6">
              <div className="flex items-start gap-3">
                <div className="bg-muted mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border">
                  <Coffee className="size-4 text-amber-600 dark:text-amber-400" />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-base">
                      Intervalo Ocioso (AFK)
                    </DialogTitle>
                    <Badge
                      variant="outline"
                      className="rounded-md font-mono text-[11px]"
                    >
                      {formatDuration(selected.durationSeconds)}
                    </Badge>
                  </div>

                  <DialogDescription className="text-xs">
                    {formatTimeRange(selected.startMs, selected.endMs)} · Tempo
                    sem interação detectada no sistema.
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <DialogFooter className="border-border/60 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-md text-xs"
                onClick={onClose}
              >
                Fechar
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
