import type { CodeReviewItemDTO } from '@rastrokit/application'
import { AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

import {
  type CodeReviewCorrelationConfig,
  type CorrelationTargetField,
  DEFAULT_CORRELATION_CONFIG,
  parseUserRegExp,
  resolveCorrelationKey,
} from './code-review-correlation'

interface CodeReviewCorrelationDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly config: CodeReviewCorrelationConfig
  readonly sampleItems: readonly CodeReviewItemDTO[]
  readonly onSave: (next: CodeReviewCorrelationConfig) => void
}

const TARGET_OPTIONS: ReadonlyArray<{
  readonly id: CorrelationTargetField
  readonly label: string
}> = [
  { id: 'title', label: 'Título' },
  { id: 'branch', label: 'Branch' },
  { id: 'description', label: 'Descrição' },
]

export function CodeReviewCorrelationDialog({
  open,
  onOpenChange,
  config,
  sampleItems,
  onSave,
}: CodeReviewCorrelationDialogProps) {
  const [draft, setDraft] = useState<CodeReviewCorrelationConfig>(config)

  useEffect(() => {
    if (!open) return
    setDraft(config)
  }, [config, open])

  const parsedCustom = useMemo(
    () => parseUserRegExp(draft.customRegex),
    [draft.customRegex],
  )

  const livePreview = useMemo(() => {
    if (sampleItems.length === 0) {
      return { matchedCount: 0, total: 0, samples: [] as string[] }
    }

    let matchedCount = 0
    const uniqueKeys: string[] = []
    const seen = new Set<string>()

    for (const item of sampleItems) {
      const key = resolveCorrelationKey(item, draft, parsedCustom.regex)
      if (!key) continue
      matchedCount += 1
      if (!seen.has(key) && uniqueKeys.length < 6) {
        seen.add(key)
        uniqueKeys.push(key)
      }
    }

    return {
      matchedCount,
      total: sampleItems.length,
      samples: uniqueKeys,
    }
  }, [draft, parsedCustom.regex, sampleItems])

  const toggleTarget = (target: CorrelationTargetField) => {
    setDraft((prev) => {
      const exists = prev.customTargets.includes(target)
      if (exists && prev.customTargets.length === 1) return prev
      if (exists) {
        return {
          ...prev,
          customTargets: prev.customTargets.filter((t) => t !== target),
        }
      }
      return {
        ...prev,
        customTargets: [...prev.customTargets, target],
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Regras de PRs Relacionados</DialogTitle>
          <DialogDescription>
            Defina como o Rastro identifica o código da tarefa ou agrupa PRs/MRs
            da mesma entrega entre repositórios.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 text-xs">
          {/* Presets */}
          <div className="space-y-2">
            <div className="text-foreground font-medium">Padrões rápidos</div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <label className="border-border/70 bg-card/50 hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={draft.enableHashNumber}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enableHashNumber: e.target.checked,
                    }))
                  }
                />
                <span>
                  <span className="font-mono font-medium">#12345</span>{' '}
                  <span className="text-muted-foreground">(Redmine / Git)</span>
                </span>
              </label>

              <label className="border-border/70 bg-card/50 hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={draft.enableTicketKey}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enableTicketKey: e.target.checked,
                    }))
                  }
                />
                <span>
                  <span className="font-mono font-medium">PROJ-123</span>{' '}
                  <span className="text-muted-foreground">(Jira / Linear)</span>
                </span>
              </label>

              <label className="border-border/70 bg-card/50 hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={draft.enableDescriptionIssueRef}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enableDescriptionIssueRef: e.target.checked,
                    }))
                  }
                />
                <span>
                  <span className="font-mono font-medium">/issues/123</span>{' '}
                  <span className="text-muted-foreground">na descrição</span>
                </span>
              </label>

              <label className="border-border/70 bg-card/50 hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2">
                <input
                  type="checkbox"
                  checked={draft.enableSameBranchFallback}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enableSameBranchFallback: e.target.checked,
                    }))
                  }
                />
                <span>Mesma branch de origem</span>
              </label>
            </div>
          </div>

          {/* Custom Team Regex */}
          <div className="border-border/70 space-y-2.5 border-t pt-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="cr-custom-regex"
                className="text-foreground font-medium"
              >
                Regex customizada da equipe (opcional)
              </label>
              <span className="text-muted-foreground text-[11px]">
                Prioridade máxima
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <Input
                id="cr-custom-regex"
                value={draft.customRegex}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customRegex: e.target.value }))
                }
                placeholder="Ex: task[_-](\d+)"
                className="h-8 font-mono text-xs sm:col-span-3"
              />
              <Input
                value={draft.customPrefix}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    customPrefix: e.target.value,
                  }))
                }
                placeholder="Prefixo (ex: #)"
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-muted-foreground mr-1 text-[11px]">
                Aplicar em:
              </span>
              {TARGET_OPTIONS.map((opt) => {
                const active = draft.customTargets.includes(opt.id)
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleTarget(opt.id)}
                    className={cn(
                      'cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
                      active
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {parsedCustom.error && (
              <div className="border-destructive/40 bg-destructive/10 text-destructive flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px]">
                <AlertCircle className="size-3.5 shrink-0" />
                <span>Regex inválida: {parsedCustom.error}</span>
              </div>
            )}
          </div>

          {/* Live Test Preview */}
          <div className="border-border/70 bg-muted/30 space-y-1.5 rounded-lg border p-3">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground flex items-center gap-1.5 text-[11px] font-medium">
                <CheckCircle2 className="size-3.5 text-emerald-500" />
                Teste ao vivo nos PRs carregados
              </span>
              <span className="text-foreground font-mono text-[11px] tabular-nums">
                {livePreview.matchedCount} / {livePreview.total} PR(s)
              </span>
            </div>

            {livePreview.samples.length === 0 ? (
              <p className="text-muted-foreground text-[11px]">
                Nenhuma chave extraída com as regras atuais.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {livePreview.samples.map((key) => (
                  <span
                    key={key}
                    className="border-border bg-background rounded border px-1.5 py-0.5 font-mono text-[11px]"
                  >
                    {key}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="flex items-center justify-between sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={() => setDraft(DEFAULT_CORRELATION_CONFIG)}
          >
            <RotateCcw className="size-3.5" />
            Padrão
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={Boolean(parsedCustom.error)}
              onClick={() => {
                onSave(draft)
                onOpenChange(false)
              }}
            >
              Salvar regras
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
