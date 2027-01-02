import {
  CheckCircle,
  ChevronDown,
  ChevronRight,
  Layers,
  Loader2,
  RotateCcw,
  Terminal,
  XCircle,
} from 'lucide-react'
import React from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { cn } from '@/lib/utils'
import type { AddonJobItem } from '@/stores/addonJobsStore'

import { SafeAddonLogo } from './addons-manager-ui'

export interface AddonsQueueViewProps {
  jobs: AddonJobItem[]
  expandedJobLogIds: Record<string, boolean>
  onToggleJobLogs: (jobId: string) => void
  onRetryJob: (jobId: string) => void
}

export function AddonsQueueView({
  jobs,
  expandedJobLogIds,
  onToggleJobLogs,
  onRetryJob,
}: AddonsQueueViewProps) {
  if (jobs.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <Layers className="text-muted-foreground/40 mb-3 size-12" />
        <h3 className="text-foreground text-base font-semibold">
          Nenhuma operação na fila
        </h3>
        <p className="text-muted-foreground mt-1 max-w-sm text-xs">
          Instalações e atualizações manuais ou automáticas aparecerão aqui com
          progresso em tempo real sem interromper sua navegação.
        </p>
      </div>
    )
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-8 py-6">
      <div className="space-y-3">
        {jobs.map((job) => {
          const isExpanded = Boolean(expandedJobLogIds[job.id])
          const operationLabel =
            job.operation === 'update' ? 'Atualização' : 'Instalação'

          return (
            <div
              key={job.id}
              data-testid={`addon-queue-item-${job.addonId}`}
              className={cn(
                'bg-card rounded-lg border p-4 shadow-xs transition-colors',
                job.status === 'error' &&
                  'border-destructive/50 bg-destructive/5',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="bg-muted/50 flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md border p-1.5 shadow-2xs">
                    <SafeAddonLogo
                      src={job.logo}
                      alt={job.addonName}
                      className="size-full rounded-sm object-contain"
                      fallbackIconClassName="size-4 text-muted-foreground/60"
                    />
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="text-foreground truncate text-sm font-semibold">
                      {job.addonName}
                    </span>
                    <Badge variant="outline" className="font-mono text-[10px]">
                      v{job.version}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {operationLabel}
                    </Badge>
                    {job.source === 'auto' && (
                      <Badge
                        variant="outline"
                        className="border-primary/30 bg-primary/10 text-primary text-[10px]"
                      >
                        Automático
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {job.status === 'queued' && (
                    <Badge variant="secondary" className="text-[10px]">
                      Na fila
                    </Badge>
                  )}
                  {job.status === 'running' && (
                    <Badge
                      variant="secondary"
                      className="border-primary/20 bg-primary/10 text-primary gap-1 text-[10px]"
                    >
                      <Loader2 className="size-3 animate-spin" />
                      Em andamento
                    </Badge>
                  )}
                  {job.status === 'done' && (
                    <Badge
                      variant="outline"
                      className="gap-1 border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-500"
                    >
                      <CheckCircle className="size-3" />
                      Concluído
                    </Badge>
                  )}
                  {job.status === 'error' && (
                    <Badge variant="destructive" className="gap-1 text-[10px]">
                      <XCircle className="size-3" />
                      Falha
                    </Badge>
                  )}
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="text-muted-foreground flex items-center justify-between font-mono text-[11px]">
                  <span>
                    {job.status === 'queued'
                      ? 'Aguardando slot disponível...'
                      : job.status === 'running'
                        ? `${operationLabel} em andamento...`
                        : job.status === 'done'
                          ? `${operationLabel} concluída`
                          : (job.errorMessage ?? 'Erro ao processar addon')}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {job.progress}%
                  </span>
                </div>
                <Progress
                  value={job.progress}
                  className={cn(
                    'h-1.5',
                    job.status === 'done' &&
                      '[&>[data-slot=progress-indicator]]:bg-emerald-500',
                    job.status === 'error' &&
                      '[&>[data-slot=progress-indicator]]:bg-destructive',
                  )}
                />
              </div>

              <div className="border-border/50 mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-2.5">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  data-testid={`addon-queue-logs-toggle-${job.addonId}`}
                  onClick={() => onToggleJobLogs(job.id)}
                  className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1 text-xs transition-colors"
                >
                  {isExpanded ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                  <Terminal className="size-3" />
                  <span>
                    {isExpanded ? 'Ocultar logs' : `Logs (${job.logs.length})`}
                  </span>
                </button>

                {job.status === 'error' && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`addon-queue-retry-btn-${job.addonId}`}
                    onClick={() => onRetryJob(job.id)}
                    className="h-7 cursor-pointer gap-1.5 px-2.5 text-xs"
                  >
                    <RotateCcw className="size-3" />
                    Tentar novamente
                  </Button>
                )}
              </div>

              {isExpanded && (
                <div className="border-border bg-muted/30 mt-2.5 max-h-40 overflow-y-auto overscroll-contain rounded-md border p-2.5 font-mono text-[11px]">
                  <div className="space-y-1">
                    {job.logs.map((log) => (
                      <div key={log.id} className="flex gap-2">
                        <span className="text-muted-foreground/60 shrink-0">
                          [
                          {new Date(log.timestamp).toLocaleTimeString([], {
                            hour12: false,
                          })}
                          ]
                        </span>
                        <span
                          className={cn(
                            log.type === 'success' &&
                              'font-semibold text-emerald-500',
                            log.type === 'error' &&
                              'text-destructive font-semibold',
                            log.type === 'info' && 'text-foreground/80',
                          )}
                        >
                          {log.message}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
