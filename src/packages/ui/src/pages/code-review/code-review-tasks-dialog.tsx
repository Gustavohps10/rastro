import type {
  CodeReviewItemDetailDTO,
  CodeReviewItemDTO,
} from '@rastrokit/application'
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

import { parseUserRegExp } from './code-review-correlation'
import {
  type CodeReviewTasksConfig,
  DEFAULT_TASKS_CONFIG,
  extractRelatedTaskRefs,
  type TaskTargetField,
} from './code-review-tasks'

interface CodeReviewTasksDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly config: CodeReviewTasksConfig
  readonly selectedItem: CodeReviewItemDTO | null
  readonly selectedDetail: CodeReviewItemDetailDTO | null
  readonly sampleItems: readonly CodeReviewItemDTO[]
  readonly onSave: (next: CodeReviewTasksConfig) => void
}

const TARGET_OPTIONS: ReadonlyArray<{
  readonly id: TaskTargetField
  readonly label: string
}> = [
  { id: 'title', label: 'Título' },
  { id: 'branch', label: 'Branch' },
  { id: 'description', label: 'Descrição' },
  { id: 'commits', label: 'Commits' },
]

export function CodeReviewTasksDialog({
  open,
  onOpenChange,
  config,
  selectedItem,
  selectedDetail,
  sampleItems,
  onSave,
}: CodeReviewTasksDialogProps) {
  const [draft, setDraft] = useState<CodeReviewTasksConfig>(config)

  useEffect(() => {
    if (!open) return
    setDraft(config)
  }, [config, open])

  const parsedCustom = useMemo(
    () => parseUserRegExp(draft.customRegex),
    [draft.customRegex],
  )

  const livePreview = useMemo(() => {
    if (selectedItem) {
      const refs = extractRelatedTaskRefs(selectedItem, selectedDetail, draft)
      return {
        label: 'Extraídas do PR atual',
        keys: refs.map((r) => r.displayKey),
      }
    }

    const keys: string[] = []
    const seen = new Set<string>()
    for (const item of sampleItems) {
      const refs = extractRelatedTaskRefs(item, null, draft)
      for (const ref of refs) {
        if (!seen.has(ref.lookupId) && keys.length < 8) {
          seen.add(ref.lookupId)
          keys.push(ref.displayKey)
        }
      }
    }
    return {
      label: 'Amostra dos PRs carregados',
      keys,
    }
  }, [draft, sampleItems, selectedDetail, selectedItem])

  const toggleTarget = (target: TaskTargetField) => {
    setDraft((prev) => {
      const exists = prev.targets.includes(target)
      if (exists && prev.targets.length === 1) return prev
      if (exists) {
        return {
          ...prev,
          targets: prev.targets.filter((t) => t !== target),
        }
      }
      return {
        ...prev,
        targets: [...prev.targets, target],
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Regras de Tarefas Relacionadas</DialogTitle>
          <DialogDescription>
            Defina como identificar múltiplas tarefas no PR (incluindo commits)
            para consultar no cache local e nos DataSources conectados.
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

              <label className="border-border/70 bg-card/50 hover:bg-muted/50 flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 sm:col-span-2">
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
                  <span className="font-mono font-medium">/issues/12345</span>{' '}
                  <span className="text-muted-foreground">
                    em links na descrição ou commits
                  </span>
                </span>
              </label>
            </div>
          </div>

          {/* Targets */}
          <div className="border-border/70 space-y-2 border-t pt-3">
            <div className="text-foreground font-medium">
              Onde procurar tarefas
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {TARGET_OPTIONS.map((opt) => {
                const active = draft.targets.includes(opt.id)
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleTarget(opt.id)}
                    className={cn(
                      'cursor-pointer rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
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
          </div>

          {/* Custom Team Regex */}
          <div className="border-border/70 space-y-2 border-t pt-3">
            <label
              htmlFor="cr-tasks-custom-regex"
              className="text-foreground block font-medium"
            >
              Regex customizada da equipe (opcional)
            </label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <Input
                id="cr-tasks-custom-regex"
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
                placeholder="Prefixo (#)"
                className="h-8 font-mono text-xs"
              />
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
                {livePreview.label}
              </span>
              <span className="text-foreground font-mono text-[11px] tabular-nums">
                {livePreview.keys.length} tarefa(s)
              </span>
            </div>

            {livePreview.keys.length === 0 ? (
              <p className="text-muted-foreground text-[11px]">
                Nenhuma tarefa identificada com os padrões atuais.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {livePreview.keys.map((key) => (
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
            onClick={() => setDraft(DEFAULT_TASKS_CONFIG)}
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
