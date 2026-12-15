import { format, isValid, parseISO } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  ArrowRight,
  Calendar,
  Clock,
  ExternalLink,
  FolderKanban,
  History,
  Timer,
  User,
  Users,
} from 'lucide-react'
import React from 'react'

import { SafeAddonLogo } from '@/components/addons-manager/addons-manager-view'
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
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import type { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'

export interface TaskDetailDialogProps {
  readonly task: SyncTaskRxDBDTO | null
  readonly timeEntries: readonly SyncTimeEntryRxDBDTO[]
  readonly providerLogoUrl?: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
}

function formatIsoDate(iso?: string | null): string {
  if (!iso) return '—'

  const parsed = parseISO(iso)
  if (!isValid(parsed)) return iso

  return format(parsed, 'dd/MM/yyyy', { locale: ptBR })
}

function formatIsoDateTime(iso?: string | null): string {
  if (!iso) return '—'

  const parsed = parseISO(iso)
  if (!isValid(parsed)) return iso

  return format(parsed, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })
}

function formatSecondsCompact(seconds: number): string {
  if (seconds <= 0) return '0m'

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.round((seconds % 3600) / 60)

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`

  return `${hours}h ${minutes}m`
}

function formatHoursDecimal(hours?: number | null): string {
  if (hours === null || hours === undefined) return '—'

  return formatSecondsCompact(Math.round(hours * 3600))
}

export const TaskDetailDialog = React.memo(function TaskDetailDialog({
  task,
  timeEntries,
  providerLogoUrl,
  open,
  onOpenChange,
}: TaskDetailDialogProps) {
  if (!task) return null

  const totalLocalSeconds = timeEntries.reduce(
    (acc, entry) => acc + (entry.timeSpent ?? 0),
    0,
  )

  const estimatedTotalHours = (task.estimatedTimes ?? []).reduce(
    (acc, est) => acc + est.hours,
    0,
  )

  const journals = [...(task.statusChanges ?? [])].sort((a, b) =>
    b.changedAt.localeCompare(a.changedAt),
  )

  const participants = task.participants ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="task-detail-dialog"
        className="flex max-h-[85vh] w-[95vw] min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
      >
        <DialogHeader className="shrink-0 border-b px-6 py-4 pr-12">
          <div className="mb-1.5 flex flex-wrap items-center gap-2">
            <div className="bg-muted/60 border-border/60 flex size-5 shrink-0 items-center justify-center overflow-hidden rounded-sm border p-0.5">
              <SafeAddonLogo
                src={providerLogoUrl}
                alt={task.dataSourceId}
                className="size-full object-contain"
                fallbackIconClassName="size-3 text-muted-foreground"
              />
            </div>

            <Badge
              variant="secondary"
              className="font-mono text-xs font-semibold tabular-nums"
            >
              #{task.sourceId}
            </Badge>

            {task.status?.name && (
              <Badge
                variant="secondary"
                className="bg-muted/70 text-foreground/90 border-border/60 border text-xs font-medium"
              >
                {task.status.name}
              </Badge>
            )}

            {task.priority?.name && (
              <Badge
                variant="outline"
                className="bg-muted/40 text-muted-foreground border-border/60 text-xs font-normal"
              >
                {task.priority.name}
              </Badge>
            )}

            {task.projectName && (
              <span className="text-muted-foreground flex items-center gap-1 text-xs">
                <FolderKanban className="size-3.5" />
                {task.projectName}
              </span>
            )}
          </div>

          <DialogTitle className="text-foreground text-lg leading-snug font-bold">
            {task.title}
          </DialogTitle>

          <DialogDescription className="text-muted-foreground text-xs">
            Atualizado em {formatIsoDateTime(task.updatedAt)} · Fonte:{' '}
            {task.dataSourceId}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Coluna Principal: Descrição, Journals e Entradas de Tempo */}
            <div className="space-y-6 lg:col-span-2">
              <section className="space-y-2">
                <h3 className="text-muted-foreground text-xs font-semibold tracking-wider uppercase">
                  Descrição
                </h3>

                {task.description && task.description.trim().length > 0 ? (
                  <div className="bg-muted/20 text-foreground rounded-lg border p-4 text-sm leading-relaxed whitespace-pre-wrap">
                    {task.description}
                  </div>
                ) : (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-xs italic">
                    Nenhuma descrição informada nesta tarefa.
                  </p>
                )}
              </section>

              <Separator />

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                    <History className="size-3.5" />
                    Histórico & Journals
                  </h3>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {journals.length}
                  </Badge>
                </div>

                {journals.length === 0 ? (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-xs italic">
                    Nenhum journal ou mudança de status registrado até o
                    momento.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {journals.map((change, index) => (
                      <div
                        key={`${change.changedAt}-${index}`}
                        className="bg-card rounded-lg border p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-foreground font-semibold">
                            {change.changedBy.name}
                          </span>
                          <span className="text-muted-foreground font-mono text-[11px]">
                            {formatIsoDateTime(change.changedAt)}
                          </span>
                        </div>

                        {(change.fromStatus || change.toStatus) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px]">
                              {change.fromStatus || '—'}
                            </Badge>
                            <ArrowRight className="text-muted-foreground size-3" />
                            <Badge variant="secondary" className="text-[10px]">
                              {change.toStatus || '—'}
                            </Badge>
                          </div>
                        )}

                        {change.description &&
                          change.description.trim().length > 0 && (
                            <p className="text-muted-foreground mt-2 leading-relaxed whitespace-pre-wrap">
                              {change.description}
                            </p>
                          )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <Separator />

              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                    <Timer className="size-3.5" />
                    Entradas de Tempo Vinculados
                  </h3>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    {timeEntries.length} ·{' '}
                    {formatSecondsCompact(totalLocalSeconds)}
                  </Badge>
                </div>

                {timeEntries.length === 0 ? (
                  <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-xs italic">
                    Nenhuma entrada de tempo local vinculado a esta tarefa.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {timeEntries.slice(0, 15).map((entry) => (
                      <div
                        key={entry.id}
                        className="bg-muted/20 flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-foreground truncate font-medium">
                            {entry.comments && entry.comments.trim().length > 0
                              ? entry.comments
                              : 'Sem comentário'}
                          </p>
                          <p className="text-muted-foreground mt-0.5 text-[11px]">
                            {entry.user?.name ?? 'Usuário'} ·{' '}
                            {formatIsoDate(entry.startDate)}
                          </p>
                        </div>

                        <Badge
                          variant="outline"
                          className="shrink-0 font-mono text-[11px]"
                        >
                          {formatSecondsCompact(entry.timeSpent ?? 0)}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Coluna Lateral: Pessoas, Relacionados, Tempo e Datas */}
            <aside className="space-y-4">
              <div className="bg-muted/20 space-y-3 rounded-lg border p-4">
                <h4 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                  <User className="size-3.5" />
                  Pessoas
                </h4>

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Responsável</span>
                    <span className="text-foreground truncate font-medium">
                      {task.assignedTo?.name ?? 'Não atribuído'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Autor</span>
                    <span className="text-foreground truncate font-medium">
                      {task.author?.name ?? '—'}
                    </span>
                  </div>
                </div>

                {participants.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-2">
                      <h5 className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold uppercase">
                        <Users className="size-3" />
                        Relacionados ({participants.length})
                      </h5>
                      <div className="flex flex-wrap gap-1.5">
                        {participants.map((person) => (
                          <Badge
                            key={`${person.id}-${person.role.id}`}
                            variant="secondary"
                            className="text-[11px] font-normal"
                          >
                            {person.name}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              <div className="bg-muted/20 space-y-3 rounded-lg border p-4">
                <h4 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                  <Clock className="size-3.5" />
                  Tempo & Progresso
                </h4>

                {typeof task.doneRatio === 'number' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Progresso</span>
                      <span className="font-mono font-semibold">
                        {task.doneRatio}%
                      </span>
                    </div>
                    <Progress value={task.doneRatio} className="h-1.5" />
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      Apontado (provedor)
                    </span>
                    <span className="font-mono font-medium">
                      {formatHoursDecimal(task.spentHours)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      Apontado (local)
                    </span>
                    <span className="font-mono font-medium">
                      {formatSecondsCompact(totalLocalSeconds)}
                    </span>
                  </div>

                  {estimatedTotalHours > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Estimado</span>
                      <span className="font-mono font-medium">
                        {formatHoursDecimal(estimatedTotalHours)}
                      </span>
                    </div>
                  )}
                </div>

                {task.estimatedTimes && task.estimatedTimes.length > 0 && (
                  <>
                    <Separator />
                    <div className="space-y-1.5">
                      <span className="text-muted-foreground text-[11px] font-semibold uppercase">
                        Estimativas por Tipo
                      </span>
                      {task.estimatedTimes.map((est) => (
                        <div
                          key={est.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-muted-foreground truncate">
                            {est.name}
                          </span>
                          <span className="font-mono font-medium">
                            {formatHoursDecimal(est.hours)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <div className="bg-muted/20 space-y-2 rounded-lg border p-4 text-xs">
                <h4 className="text-muted-foreground flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase">
                  <Calendar className="size-3.5" />
                  Datas
                </h4>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Início</span>
                  <span className="font-mono">
                    {formatIsoDate(task.startDate)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Entrega</span>
                  <span className="font-mono">
                    {formatIsoDate(task.dueDate)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Criada em</span>
                  <span className="font-mono">
                    {formatIsoDate(task.createdAt)}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        </div>

        <DialogFooter className="bg-muted/20 flex shrink-0 items-center justify-between gap-2 border-t px-6 py-3 sm:justify-between">
          <div>
            {task.url && (
              <Button variant="outline" size="sm" asChild className="gap-1.5">
                <a href={task.url} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" />
                  Abrir no provedor
                </a>
              </Button>
            )}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
})
