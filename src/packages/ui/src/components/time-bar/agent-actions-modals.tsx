'use client'

import type { LocalCommandRequest } from '@rastrokit/application'
import {
  Check,
  Clock,
  Copy,
  FileText,
  Info,
  LoaderCircle,
  Plus,
  RotateCcw,
  SquareTerminal,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import antigravityImg from '@/assets/ia-agents/antigravity/icon.png'
import claudeImg from '@/assets/ia-agents/claude-code/icon.svg'
import codexColorImg from '@/assets/ia-agents/codex/icon-color.svg'
import opencodeDarkImg from '@/assets/ia-agents/opencode/icon-dark.svg'
import opencodeLightImg from '@/assets/ia-agents/opencode/icon-light.svg'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useDataSourceConnections } from '@/contexts/DataSourceConnectionsContext'
import { cn } from '@/lib/utils'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import {
  DAY_CLOSE_PROMPT_LIMIT,
  type DayCloseDraft,
  DEFAULT_DAY_CLOSE_PROMPT,
  saveDayClosePrompt,
} from '@/pages/time-entries/lib/day-close'
import {
  type DayCloseAgentKind,
  parseDayCloseCommandLine,
} from '@/pages/time-entries/lib/day-close-command'

import type { AgentCommandPreview } from './agent-actions-runner'
import {
  AGENT_CONTEXT_PARAMETERS,
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  DEFAULT_DAILY_SUMMARY_PROMPT,
} from './agent-actions-store'
import { AgentMarkdown } from './agent-markdown'

export interface AgentPresetOption {
  readonly kind: DayCloseAgentKind
  readonly label: string
  readonly defaultCommand: string
  readonly imageSrc: string | null
  readonly darkImageSrc?: string | null
}

export const AGENT_PRESET_OPTIONS: readonly AgentPresetOption[] = [
  {
    kind: 'codex',
    label: 'Codex',
    defaultCommand: 'codex',
    imageSrc: codexColorImg,
  },
  {
    kind: 'claude',
    label: 'Claude Code',
    defaultCommand: 'claude',
    imageSrc: claudeImg,
  },
  {
    kind: 'agy',
    label: 'Antigravity',
    defaultCommand: 'agy',
    imageSrc: antigravityImg,
  },
  {
    kind: 'opencode',
    label: 'OpenCode',
    defaultCommand: 'opencode',
    imageSrc: opencodeLightImg,
    darkImageSrc: opencodeDarkImg,
  },
  {
    kind: 'custom',
    label: 'Shell / Outro',
    defaultCommand: '',
    imageSrc: null,
  },
]

export function resolveAgentKind(command: string): DayCloseAgentKind {
  const parsed = parseDayCloseCommandLine(command)
  if (!parsed) return 'custom'
  return parsed.kind
}

export function resolveAgentPreset(command: string): AgentPresetOption {
  const kind = resolveAgentKind(command)
  const matched = AGENT_PRESET_OPTIONS.find((item) => item.kind === kind)
  if (matched) return matched
  return AGENT_PRESET_OPTIONS[4]
}

function getPresetOpticalClass(
  kind: DayCloseAgentKind,
  baseClass: string,
): string {
  if (kind === 'opencode') return 'h-4 w-auto'
  if (kind === 'claude') return 'h-5.5 w-5.5'
  if (kind === 'codex') return 'h-5.5 w-5.5'
  if (kind === 'agy') return 'h-5 w-5'
  return baseClass
}

function PresetGlyph({
  preset,
  className,
  opticalNormalize = false,
}: {
  readonly preset: AgentPresetOption
  readonly className: string
  readonly opticalNormalize?: boolean
}) {
  let sizedClass = className
  if (opticalNormalize) {
    sizedClass = getPresetOpticalClass(preset.kind, className)
  }

  if (preset.imageSrc && preset.darkImageSrc) {
    return (
      <>
        <img
          src={preset.imageSrc}
          alt={preset.label}
          className={cn('rounded-xs object-contain dark:hidden', sizedClass)}
        />
        <img
          src={preset.darkImageSrc}
          alt={preset.label}
          className={cn(
            'hidden rounded-xs object-contain dark:block',
            sizedClass,
          )}
        />
      </>
    )
  }

  if (preset.imageSrc) {
    return (
      <img
        src={preset.imageSrc}
        alt={preset.label}
        className={cn('rounded-xs object-contain', sizedClass)}
      />
    )
  }

  return <SquareTerminal className={cn('text-muted-foreground', sizedClass)} />
}

export function AgentBrandIcon({
  command,
  isSpinning = false,
  size = 'md',
}: {
  readonly command: string
  readonly isSpinning?: boolean
  readonly size?: 'sm' | 'md'
}) {
  const preset = resolveAgentPreset(command)
  const boxClass = size === 'sm' ? 'size-6' : 'size-7'
  const imgClass = size === 'sm' ? 'size-3.5' : 'size-4'

  return (
    <span
      className={cn(
        'border-border/70 bg-background/80 relative inline-flex shrink-0 items-center justify-center border',
        isSpinning ? 'rounded-full border-transparent' : 'rounded-md',
        boxClass,
      )}
    >
      {isSpinning && (
        <span
          aria-hidden="true"
          className="border-primary/25 border-t-primary pointer-events-none absolute inset-0 animate-spin rounded-full border-2"
        />
      )}
      <PresetGlyph preset={preset} className={imgClass} />
    </span>
  )
}

function formatTimeRange(startIso: string, endIso: string): string {
  return `${startIso.slice(11, 16)}–${endIso.slice(11, 16)}`
}

function formatDurationLabel(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60

  if (hours === 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) {
    const k = tokens / 1000
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}k`
  }
  return String(tokens)
}

function createDraftAction(): AgentActionDefinition {
  return {
    id: `custom-${Date.now()}`,
    name: '',
    description: '',
    command: 'codex',
    prompt: '',
    isBuiltin: false,
  }
}

interface AgentActionsConfigDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly workspaceId: string
  readonly actions: readonly AgentActionDefinition[]
  readonly initialActionId: string | null
  readonly createNewInitially: boolean
  readonly onSaveActions: (actions: readonly AgentActionDefinition[]) => void
  readonly onPreparePreview: (
    action: AgentActionDefinition,
  ) => Promise<AgentCommandPreview>
}

function AgentConfigCommandPreview({
  action,
  onPrepare,
}: {
  readonly action: AgentActionDefinition
  readonly onPrepare: (
    action: AgentActionDefinition,
  ) => Promise<AgentCommandPreview>
}) {
  const [snapshot, setSnapshot] = useState<{
    readonly command: string
    readonly prompt: string
    readonly result: AgentCommandPreview
  }>()
  const [preparing, setPreparing] = useState(false)
  const current =
    snapshot?.command === action.command && snapshot.prompt === action.prompt
      ? snapshot.result
      : undefined

  const generate = async () => {
    setPreparing(true)
    try {
      const result = await onPrepare(action)
      setSnapshot({ command: action.command, prompt: action.prompt, result })
    } finally {
      setPreparing(false)
    }
  }

  return (
    <section className="border-border flex min-w-0 flex-col gap-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-medium">Prévia do stdin</h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void generate()}
          disabled={preparing}
        >
          {current === undefined && 'Gerar prévia'}
          {current !== undefined && 'Atualizar prévia'}
        </Button>
      </div>
      {preparing && (
        <p className="text-muted-foreground text-xs" role="status">
          Preparando a entrada com o contexto do workspace…
        </p>
      )}
      {!preparing && current?.ok === false && (
        <p className="text-destructive text-xs" role="alert">
          {current.message}
        </p>
      )}
      {!preparing && current?.ok === true && (
        <>
          <AgentStdinExcerpt stdin={current.request.stdin} />
          <Collapsible className="border-border border-t pt-2">
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground w-full justify-start"
              >
                Ver comando completo
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="pt-2">
              <AgentExecutionDetails
                command={{ request: current.request, started: false }}
              />
            </CollapsibleContent>
          </Collapsible>
        </>
      )}
    </section>
  )
}

export function AgentActionsConfigDialog({
  open,
  onOpenChange,
  workspaceId,
  actions,
  initialActionId,
  createNewInitially,
  onSaveActions,
  onPreparePreview,
}: AgentActionsConfigDialogProps) {
  const [draftActions, setDraftActions] = useState<AgentActionDefinition[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    if (!open) return

    const cloned = actions.map((item) => ({ ...item }))

    if (createNewInitially) {
      const created = createDraftAction()
      cloned.push(created)
      setDraftActions(cloned)
      setSelectedId(created.id)
      return
    }

    setDraftActions(cloned)

    if (initialActionId) {
      const exists = cloned.some((item) => item.id === initialActionId)
      if (exists) {
        setSelectedId(initialActionId)
        return
      }
    }

    const [firstAction] = cloned
    if (firstAction) {
      setSelectedId(firstAction.id)
    }
  }, [actions, createNewInitially, initialActionId, open])

  const matchedAction = draftActions.find((item) => item.id === selectedId)
  const selectedAction = matchedAction ? matchedAction : null

  useEffect(() => {
    if (!open || !selectedAction) return
    if (selectedAction.name === '') {
      nameInputRef.current?.focus()
    }
  }, [open, selectedAction?.id])

  const updateSelected = (patch: Partial<AgentActionDefinition>) => {
    if (!selectedAction) return

    setDraftActions((prev) =>
      prev.map((item) =>
        item.id === selectedAction.id ? { ...item, ...patch } : item,
      ),
    )
  }

  const handleAddAction = () => {
    const created = createDraftAction()
    setDraftActions((prev) => [...prev, created])
    setSelectedId(created.id)
  }

  const handleDeleteSelected = () => {
    if (!selectedAction || selectedAction.isBuiltin) return

    const next = draftActions.filter((item) => item.id !== selectedAction.id)
    setDraftActions(next)
    const [fallback] = next
    setSelectedId(fallback ? fallback.id : '')
  }

  const handleInsertParameter = (token: string) => {
    if (!selectedAction) return

    const textarea = promptTextareaRef.current
    const currentText = selectedAction.prompt

    if (!textarea) {
      const spacer =
        currentText.length > 0 && !currentText.endsWith(' ') ? ' ' : ''
      updateSelected({
        prompt: `${currentText}${spacer}${token}`.slice(
          0,
          DAY_CLOSE_PROMPT_LIMIT,
        ),
      })
      return
    }

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const before = currentText.slice(0, start)
    const after = currentText.slice(end)
    const nextPrompt = `${before}${token}${after}`.slice(
      0,
      DAY_CLOSE_PROMPT_LIMIT,
    )
    updateSelected({ prompt: nextPrompt })

    requestAnimationFrame(() => {
      textarea.focus()
      const caret = Math.min(start + token.length, nextPrompt.length)
      textarea.setSelectionRange(caret, caret)
    })
  }

  const handleSaveAll = () => {
    const cleaned: AgentActionDefinition[] = []

    for (const item of draftActions) {
      const trimmedName = item.name.trim()
      const trimmedCommand = item.command.trim()

      if (!trimmedName) {
        toast.error('Informe um nome para o comando antes de salvar.')
        setSelectedId(item.id)
        nameInputRef.current?.focus()
        return
      }

      if (!trimmedCommand) {
        toast.error(`Informe o comando CLI para "${trimmedName}".`)
        setSelectedId(item.id)
        return
      }

      if (item.id === 'day-close') {
        saveDayClosePrompt(workspaceId, item.prompt.trim())
      }

      cleaned.push({
        ...item,
        name: trimmedName,
        description: item.description.trim(),
        command: trimmedCommand,
        prompt: item.prompt.slice(0, DAY_CLOSE_PROMPT_LIMIT),
      })
    }

    setDraftActions(cleaned)
    onSaveActions(cleaned)
    toast.success('Comandos de IA salvos.')
  }

  const currentKind = selectedAction
    ? resolveAgentKind(selectedAction.command)
    : 'custom'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[95vw] max-w-4xl min-w-0 flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-4xl">
        <DialogHeader className="shrink-0 border-b px-6 py-4 pr-10">
          <DialogTitle>Configurar Comandos e Agentes</DialogTitle>
          <DialogDescription>
            Configure cada comando uma vez para executar com um clique na barra
            do timer ou no widget flutuante.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <aside className="bg-muted/20 flex shrink-0 flex-col border-b md:w-56 md:border-r md:border-b-0">
            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto overscroll-contain p-3.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-muted-foreground text-[11px] font-semibold tracking-wide uppercase">
                  Comandos
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 gap-1 px-1.5 text-[11px]"
                  onClick={handleAddAction}
                >
                  <Plus className="size-3" />
                  Novo
                </Button>
              </div>

              <div className="flex flex-col gap-1">
                {draftActions.map((item) => {
                  const isActive = item.id === selectedId
                  const hasName = item.name.trim().length > 0

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors',
                        isActive
                          ? 'bg-background text-foreground ring-border font-medium shadow-2xs ring-1'
                          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                      )}
                    >
                      <AgentBrandIcon command={item.command} size="sm" />
                      <span
                        className={cn(
                          'min-w-0 flex-1 truncate',
                          !hasName && 'text-muted-foreground italic',
                        )}
                      >
                        {hasName ? item.name : 'Novo comando'}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </aside>

          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5">
            {selectedAction ? (
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="agent-action-name" className="text-xs">
                      Nome
                    </Label>
                    {!selectedAction.isBuiltin && (
                      <button
                        type="button"
                        onClick={handleDeleteSelected}
                        className="text-destructive hover:text-destructive/80 inline-flex items-center gap-1 text-[11px]"
                      >
                        <Trash2 className="size-3" />
                        Excluir
                      </button>
                    )}
                  </div>
                  <Input
                    ref={nameInputRef}
                    id="agent-action-name"
                    value={selectedAction.name}
                    onChange={(event) =>
                      updateSelected({ name: event.target.value })
                    }
                    placeholder="Ex: Resumo da daily"
                  />
                </div>

                <div className="flex flex-col gap-3">
                  <Label className="text-xs font-medium">
                    Agente / Executor
                  </Label>
                  <ToggleGroup
                    type="single"
                    value={currentKind}
                    aria-label="Atalhos de agente"
                    className="grid w-full grid-cols-2 gap-2 sm:grid-cols-5"
                  >
                    {AGENT_PRESET_OPTIONS.map((preset) => (
                      <ToggleGroupItem
                        key={preset.kind}
                        value={preset.kind}
                        onClick={() => {
                          if (preset.defaultCommand) {
                            updateSelected({ command: preset.defaultCommand })
                          }
                        }}
                        className="h-auto min-h-[68px] flex-col items-center justify-center gap-1.5 rounded-lg border px-2 py-2.5 text-xs whitespace-normal first:rounded-lg last:rounded-lg"
                      >
                        <span className="flex size-6 shrink-0 items-center justify-center">
                          <PresetGlyph
                            preset={preset}
                            className="size-4.5"
                            opticalNormalize
                          />
                        </span>
                        <span className="leading-tight">{preset.label}</span>
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="agent-action-cmd" className="text-xs">
                      Comando CLI
                    </Label>
                    <Input
                      id="agent-action-cmd"
                      value={selectedAction.command}
                      onChange={(event) =>
                        updateSelected({ command: event.target.value })
                      }
                      placeholder="codex, claude, agy, opencode ou comando local"
                      className="font-mono text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="agent-action-prompt" className="text-xs">
                      Instruções para o agente
                    </Label>
                    <div className="flex items-center gap-2">
                      {(selectedAction.id === 'day-close' ||
                        selectedAction.id === 'daily-summary') && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() =>
                            updateSelected({
                              prompt:
                                selectedAction.id === 'day-close'
                                  ? DEFAULT_DAY_CLOSE_PROMPT
                                  : DEFAULT_DAILY_SUMMARY_PROMPT,
                            })
                          }
                        >
                          <RotateCcw className="size-3" />
                          Restaurar padrão
                        </Button>
                      )}
                      <span className="text-muted-foreground text-[11px] tabular-nums">
                        {selectedAction.prompt.length}/{DAY_CLOSE_PROMPT_LIMIT}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground text-[11px]">
                      Variáveis:
                    </span>
                    {AGENT_CONTEXT_PARAMETERS.map((param) => (
                      <Tooltip key={param.token}>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            onClick={() => handleInsertParameter(param.token)}
                            className="border-border/80 bg-muted/40 text-primary hover:border-primary/50 hover:bg-primary/10 rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors"
                          >
                            {param.token}
                          </button>
                        </TooltipTrigger>
                        <TooltipContent
                          side="top"
                          className="flex max-w-xs flex-col gap-1 p-2.5 text-xs"
                        >
                          <p className="font-medium">{param.description}</p>
                          <code className="bg-muted/70 text-muted-foreground block rounded px-1.5 py-1 font-mono text-[10px] break-all">
                            {param.example}
                          </code>
                        </TooltipContent>
                      </Tooltip>
                    ))}
                  </div>

                  <PromptHighlightedTextarea
                    textareaRef={promptTextareaRef}
                    id="agent-action-prompt"
                    value={selectedAction.prompt}
                    maxLength={DAY_CLOSE_PROMPT_LIMIT}
                    onChange={(nextPrompt) =>
                      updateSelected({ prompt: nextPrompt })
                    }
                    placeholder="Ex: Analise {{observer}} em {{date}} e gere sugestões de entrada de tempo, ou escreva um resumo da daily em Markdown…"
                  />
                </div>
                <AgentConfigCommandPreview
                  key={selectedAction.id}
                  action={selectedAction}
                  onPrepare={onPreparePreview}
                />
              </div>
            ) : (
              <div className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-xs">
                Selecione um comando na barra lateral ou crie um novo.
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="bg-background flex shrink-0 items-center justify-end gap-2 border-t px-6 py-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button type="button" onClick={handleSaveAll}>
            Salvar alterações
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const KNOWN_PARAMETER_TOKENS = new Set(
  AGENT_CONTEXT_PARAMETERS.map((param) => param.token),
)

function renderHighlightedPrompt(text: string) {
  const parts = text.split(/(\{\{[a-zA-Z0-9_]+\}\})/g)

  return parts.map((part, index) => {
    if (!part) return null

    if (KNOWN_PARAMETER_TOKENS.has(part)) {
      return (
        <mark
          key={`${index}-${part}`}
          className="bg-primary/20 text-primary ring-primary/40 rounded-[3px] ring-1"
        >
          {part}
        </mark>
      )
    }

    if (/^\{\{[a-zA-Z0-9_]+\}\}$/.test(part)) {
      return (
        <mark
          key={`${index}-${part}`}
          className="bg-muted text-muted-foreground ring-border rounded-[3px] ring-1"
        >
          {part}
        </mark>
      )
    }

    return <span key={`${index}-txt`}>{part}</span>
  })
}

function PromptHighlightedTextarea({
  textareaRef,
  id,
  value,
  maxLength,
  placeholder,
  onChange,
}: {
  readonly textareaRef: React.RefObject<HTMLTextAreaElement | null>
  readonly id: string
  readonly value: string
  readonly maxLength: number
  readonly placeholder: string
  readonly onChange: (value: string) => void
}) {
  const backdropRef = useRef<HTMLDivElement | null>(null)

  const syncScroll = () => {
    const textarea = textareaRef.current
    const backdrop = backdropRef.current
    if (!textarea || !backdrop) return
    backdrop.scrollTop = textarea.scrollTop
    backdrop.scrollLeft = textarea.scrollLeft
  }

  useEffect(() => {
    syncScroll()
  }, [value])

  const backdropText = value.endsWith('\n') ? `${value} ` : value

  return (
    <div className="bg-input/20 dark:bg-input/30 relative min-h-[140px] w-full rounded-md">
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="text-foreground pointer-events-none absolute inset-0 overflow-hidden rounded-md border border-transparent px-3 py-2 font-sans text-xs leading-relaxed break-words whitespace-pre-wrap select-none"
      >
        {value ? renderHighlightedPrompt(backdropText) : null}
      </div>

      <Textarea
        ref={textareaRef}
        id={id}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        onScroll={syncScroll}
        rows={6}
        placeholder={placeholder}
        className="caret-foreground selection:bg-primary/25 placeholder:text-muted-foreground/60 relative min-h-[140px] resize-y bg-transparent px-3 py-2 font-sans text-xs leading-relaxed text-transparent md:text-xs dark:bg-transparent"
      />
    </div>
  )
}

interface AgentActionResponseDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly result: AgentActionExecutionResult | null
  readonly saving: boolean
  readonly busy: boolean
  readonly progressText: string | null
  readonly onCancel: () => void
  readonly onEdit: (actionId: string) => void
  readonly loadActivitiesByConnection: () => Promise<
    Readonly<Record<string, SyncMetadataItem[]>>
  >
  readonly onSaveDrafts: (params: {
    readonly date: string
    readonly drafts: readonly DayCloseDraft[]
    readonly selectedIds: ReadonlySet<string>
    readonly activityIds: Readonly<Record<string, string>>
  }) => Promise<{ readonly savedCount: number; readonly error: string | null }>
  readonly onRerun: (actionId: string) => void
  readonly onDismissResult: (actionId: string) => void
}

function AgentStdinExcerpt({ stdin }: { readonly stdin: string }) {
  const maxCharacters = 560
  return (
    <pre className="bg-muted/50 rounded-md p-2 text-xs break-words whitespace-pre-wrap">
      {stdin.slice(0, maxCharacters)}
      {stdin.length > maxCharacters && '…'}
    </pre>
  )
}

function quoteShellToken(token: string): string {
  if (/^[a-zA-Z0-9_./:@=-]+$/.test(token)) return token
  return `'${token.replace(/'/g, `'\\''`)}'`
}

function formatLiteralShellCommand(request: LocalCommandRequest): string {
  const tokens = [request.executable, ...request.args].map(quoteShellToken)
  const baseCommand = tokens.join(' ')
  if (!request.stdin) return baseCommand
  return `${baseCommand} <<'EOF'\n${request.stdin}\nEOF`
}

function AgentExecutionDetails({
  command,
  diagnostic,
}: {
  readonly command?: {
    readonly request: LocalCommandRequest
    readonly started: boolean
  }
  readonly diagnostic?: string
}) {
  const [copied, setCopied] = useState(false)

  if (command === undefined && !diagnostic) return null

  let literalCommand = ''
  if (command !== undefined) {
    literalCommand = formatLiteralShellCommand(command.request)
  }

  const handleCopyCommand = async () => {
    if (!literalCommand) return
    try {
      await navigator.clipboard.writeText(literalCommand)
      setCopied(true)
      toast.success('Comando copiado para a área de transferência.')
    } catch {
      toast.error('Não foi possível copiar o comando.')
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {command !== undefined && (
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => void handleCopyCommand()}
            >
              {copied ? (
                <Check className="size-3 text-emerald-500" />
              ) : (
                <Copy className="size-3" />
              )}
              {copied ? 'Copiado' : 'Copiar comando'}
            </Button>
          </div>
          <pre className="bg-muted/50 max-h-64 overflow-auto rounded-md p-3 font-mono text-xs break-all whitespace-pre-wrap select-all">
            {literalCommand}
          </pre>
          {command.request.files && command.request.files.length > 0 && (
            <p className="text-muted-foreground text-xs break-words">
              Arquivos preparados ·{' '}
              {command.request.files.map((file) => file.name).join(', ')}
            </p>
          )}
        </div>
      )}
      {diagnostic && (
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="text-xs font-medium">Saída técnica</h3>
          <pre className="bg-muted/50 rounded-md p-2 text-xs break-words whitespace-pre-wrap">
            {diagnostic}
          </pre>
        </div>
      )}
    </div>
  )
}

function formatExecutionTimestamp(iso: string | undefined): string | null {
  if (!iso) return null
  const parsed = new Date(iso)
  if (!Number.isFinite(parsed.getTime())) return null

  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(parsed)
}

export function AgentActionResponseDialog({
  open,
  onOpenChange,
  result,
  saving,
  busy,
  progressText,
  onCancel,
  onEdit,
  loadActivitiesByConnection,
  onSaveDrafts,
  onRerun,
  onDismissResult,
}: AgentActionResponseDialogProps) {
  const { dataSourceConnections } = useDataSourceConnections()
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  )
  const [activityIds, setActivityIds] = useState<
    Readonly<Record<string, string>>
  >({})
  const [activitiesByConnection, setActivitiesByConnection] = useState<
    Readonly<Record<string, SyncMetadataItem[]>>
  >({})
  const [copied, setCopied] = useState(false)
  const [detailTab, setDetailTab] = useState('resposta')

  const sourceInfoByConnection = useMemo(() => {
    const map = new Map<
      string,
      { readonly logo: string; readonly name: string }
    >()
    for (const conn of dataSourceConnections) {
      const logo = conn.addon?.logo
      const name = conn.addon?.name || 'Conexão'
      if (logo) {
        map.set(conn.connectionId, { logo, name })
      }
    }
    return map
  }, [dataSourceConnections])

  useEffect(() => {
    if (!open || !result) return

    setCopied(false)
    setDetailTab('resposta')

    if (result.mode !== 'time-suggestions') {
      setSelectedIds(new Set())
      setActivityIds({})
      return
    }

    setSelectedIds(new Set(result.drafts.map((draft) => draft.block.id)))

    const initialActivities: Record<string, string> = {}
    for (const draft of result.drafts) {
      if (draft.activityId) {
        initialActivities[draft.block.id] = String(draft.activityId)
      }
    }
    setActivityIds(initialActivities)

    void loadActivitiesByConnection().then((map) => {
      setActivitiesByConnection(map)
    })
  }, [loadActivitiesByConnection, open, result])

  if (!result) return null

  const running = result.mode === 'running'
  const failure = result.failure

  let totalSuggestedSeconds = 0
  let selectedSuggestedSeconds = 0
  for (const draft of result.drafts) {
    totalSuggestedSeconds += draft.block.seconds
    if (selectedIds.has(draft.block.id)) {
      selectedSuggestedSeconds += draft.block.seconds
    }
  }

  const meta = result.meta ?? null
  const formattedTimestamp = formatExecutionTimestamp(result.completedAt)
  let executionTimestampLabel = result.date
  if (formattedTimestamp !== null) {
    executionTimestampLabel = formattedTimestamp
  }

  const metaParts: string[] = [result.agentCommand]
  if (meta?.model) metaParts.push(meta.model)
  if (meta?.accountLabel) metaParts.push(meta.accountLabel)
  if (running) metaParts.push('Em execução...')
  if (!running) metaParts.push(executionTimestampLabel)
  if (meta?.totalTokens !== null && meta?.totalTokens !== undefined) {
    metaParts.push(`${formatTokenCount(meta.totalTokens)} tokens`)
  }
  const metaLine = metaParts.join(' · ')

  const toggleDraft = (blockId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) {
        next.add(blockId)
      }
      if (!checked) {
        next.delete(blockId)
      }
      return next
    })
  }

  const handleToggleAll = () => {
    if (selectedIds.size === result.drafts.length) {
      setSelectedIds(new Set())
      return
    }
    setSelectedIds(new Set(result.drafts.map((draft) => draft.block.id)))
  }

  const handleSaveSelected = async () => {
    const outcome = await onSaveDrafts({
      date: result.date,
      drafts: result.drafts,
      selectedIds,
      activityIds,
    })

    if (outcome.error) {
      toast.error(outcome.error)
      return
    }

    if (outcome.savedCount === 0) {
      toast.info('Nenhuma sugestão nova foi criada (conflitos ou desmarcadas).')
      return
    }

    toast.success(`${outcome.savedCount} sugestão(ões) salva(s) para revisão.`)
    onDismissResult(result.actionId)
    onOpenChange(false)
  }

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(result.markdown)
      setCopied(true)
      toast.success('Resposta copiada para a área de transferência.')
    } catch {
      toast.error('Não foi possível copiar o texto.')
    }
  }

  const hasTechnicalTabs =
    result.commandDetails !== undefined || Boolean(result.failure?.details)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-9 bottom-0 my-auto flex h-fit max-h-[85vh] w-[95vw] max-w-3xl min-w-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-3xl">
        <DialogHeader className="shrink-0 gap-0.5 px-6 py-4 pr-10">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            <AgentBrandIcon command={result.agentCommand} size="sm" />
            <span className="min-w-0 truncate">{result.actionName}</span>
          </DialogTitle>
          <DialogDescription className="text-muted-foreground truncate text-xs tabular-nums">
            {metaLine}
          </DialogDescription>
        </DialogHeader>

        {result.fallbackReason && (
          <div className="bg-muted/40 text-muted-foreground flex shrink-0 items-center gap-2 border-b px-5 py-2 text-xs">
            <FileText className="size-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 flex-1">{result.fallbackReason}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4">
          <Tabs
            value={detailTab}
            onValueChange={setDetailTab}
            className="gap-4"
          >
            {hasTechnicalTabs && (
              <TabsList className="h-8 self-start">
                <TabsTrigger value="resposta" className="px-3 text-xs">
                  {failure ? 'Resultado' : 'Resposta'}
                </TabsTrigger>
                {result.commandDetails !== undefined && (
                  <TabsTrigger value="previa" className="px-3 text-xs">
                    Prévia
                  </TabsTrigger>
                )}
                <TabsTrigger value="comando" className="px-3 text-xs">
                  Comando
                </TabsTrigger>
              </TabsList>
            )}
            <TabsContent value="resposta" className="mt-0">
              {running && (
                <div
                  role="status"
                  className="flex items-center gap-2 py-3 text-sm"
                >
                  <LoaderCircle
                    aria-hidden="true"
                    className="text-primary size-4 motion-safe:animate-spin"
                  />
                  {progressText}
                </div>
              )}
              {failure && (
                <section role="alert" className="flex flex-col gap-2">
                  <Badge variant="destructive" className="w-fit">
                    Falha na execução
                  </Badge>
                  <h3 className="text-sm font-semibold">{failure.title}</h3>
                  <p className="text-foreground text-sm break-words whitespace-pre-wrap">
                    {failure.message}
                  </p>
                  {typeof failure.exitCode === 'number' && (
                    <p className="text-muted-foreground text-xs">
                      Código de saída {failure.exitCode}
                    </p>
                  )}
                </section>
              )}
              {failure?.action === 'install' && (
                <Collapsible className="mt-2">
                  <CollapsibleTrigger asChild>
                    <Button type="button" variant="ghost" size="sm">
                      Ver como instalar
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="text-muted-foreground px-3 py-2 text-sm">
                    Instale a CLI oficial do agente e confira se o executável
                    está no PATH. Se ela já estiver instalada, edite o comando e
                    informe o caminho do executável.
                  </CollapsibleContent>
                </Collapsible>
              )}
              {result.mode === 'time-suggestions' && (
                <div className="flex min-w-0 flex-col gap-2">
                  {result.summary && (
                    <p className="text-muted-foreground text-sm break-words">
                      {result.summary}
                    </p>
                  )}
                  {result.drafts.length > 0 && (
                    <>
                      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2.5">
                          <span>
                            {selectedIds.size} de {result.drafts.length}{' '}
                            selecionada(s)
                          </span>
                          <span className="bg-muted/70 text-foreground inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums">
                            <Clock className="text-primary size-3" />
                            {selectedIds.size === result.drafts.length
                              ? `Total sugerido: ${formatDurationLabel(totalSuggestedSeconds)}`
                              : `Selecionado: ${formatDurationLabel(selectedSuggestedSeconds)} / ${formatDurationLabel(totalSuggestedSeconds)}`}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleToggleAll}
                          className="text-primary hover:underline"
                        >
                          {selectedIds.size === result.drafts.length
                            ? 'Desmarcar todas'
                            : 'Selecionar todas'}
                        </button>
                      </div>

                      <div className="divide-border/60 border-border/80 bg-card/30 min-w-0 divide-y overflow-hidden rounded-lg border">
                        {result.drafts.map((draft) => {
                          const isChecked = selectedIds.has(draft.block.id)
                          const activities =
                            activitiesByConnection[
                              draft.task.connectionInstanceId
                            ]
                          const selectedActivity = activityIds[draft.block.id]
                          const sourceInfo = sourceInfoByConnection.get(
                            draft.task.connectionInstanceId,
                          )

                          return (
                            <div
                              key={draft.block.id}
                              className={cn(
                                'hover:bg-muted/30 flex min-w-0 flex-col gap-1 px-3 py-2 transition-colors',
                                !isChecked && 'opacity-50',
                              )}
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <Checkbox
                                  checked={isChecked}
                                  onCheckedChange={(checked) =>
                                    toggleDraft(
                                      draft.block.id,
                                      checked === true,
                                    )
                                  }
                                  className="shrink-0"
                                />

                                <span className="text-foreground shrink-0 font-mono text-[11px] font-medium tabular-nums">
                                  {formatTimeRange(
                                    draft.block.start,
                                    draft.block.end,
                                  )}
                                </span>

                                <Badge
                                  variant="secondary"
                                  className="shrink-0 px-1.5 py-0 text-[10px] tabular-nums"
                                >
                                  {formatDurationLabel(draft.block.seconds)}
                                </Badge>

                                {sourceInfo && (
                                  <img
                                    src={sourceInfo.logo}
                                    alt={sourceInfo.name}
                                    title={sourceInfo.name}
                                    className="size-3.5 shrink-0 rounded-xs object-contain"
                                  />
                                )}

                                {draft.task.sourceId && (
                                  <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
                                    #{draft.task.sourceId}
                                  </span>
                                )}

                                <span
                                  title={draft.task.title}
                                  className="text-foreground min-w-0 flex-1 truncate text-xs font-medium"
                                >
                                  {draft.task.title}
                                </span>

                                {activities && activities.length > 0 && (
                                  <div className="w-36 shrink-0">
                                    <Select
                                      value={selectedActivity}
                                      onValueChange={(value) =>
                                        setActivityIds((prev) => ({
                                          ...prev,
                                          [draft.block.id]: value,
                                        }))
                                      }
                                    >
                                      <SelectTrigger className="h-6 w-full px-2 text-[11px]">
                                        <SelectValue placeholder="Atividade" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        {activities.map((act) => (
                                          <SelectItem
                                            key={act.id}
                                            value={String(act.id)}
                                            className="text-xs"
                                          >
                                            {act.name}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                )}
                              </div>

                              {(draft.description || draft.reason) && (
                                <div className="flex min-w-0 items-center gap-1.5 pl-6">
                                  <p
                                    title={draft.description}
                                    className="text-muted-foreground min-w-0 flex-1 truncate text-[11px]"
                                  >
                                    {draft.description}
                                  </p>

                                  {draft.reason && (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <button
                                          type="button"
                                          aria-label="Ver motivo da associação"
                                          className="text-muted-foreground/70 hover:text-foreground shrink-0"
                                        >
                                          <Info className="size-3.5" />
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent
                                        side="left"
                                        className="max-w-xs text-xs"
                                      >
                                        {draft.reason}
                                      </TooltipContent>
                                    </Tooltip>
                                  )}
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    </>
                  )}
                  {result.markdown.trim() && (
                    <AgentMarkdown markdown={result.markdown} />
                  )}
                </div>
              )}
              {result.mode === 'markdown' && (
                <AgentMarkdown markdown={result.markdown} />
              )}
            </TabsContent>
            {result.commandDetails !== undefined && (
              <TabsContent value="previa" className="mt-0">
                <pre className="bg-muted/50 max-h-80 overflow-auto rounded-md p-4 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
                  {result.commandDetails.request.stdin}
                </pre>
              </TabsContent>
            )}
            {hasTechnicalTabs && (
              <TabsContent value="comando" className="mt-0">
                <AgentExecutionDetails
                  command={result.commandDetails}
                  diagnostic={result.failure?.details}
                />
              </TabsContent>
            )}
          </Tabs>
        </div>

        <DialogFooter
          className={cn(
            'bg-muted/20 flex shrink-0 flex-row flex-wrap items-center gap-2 border-t px-6 py-3',
            running || failure !== undefined
              ? 'justify-between sm:justify-between'
              : 'justify-end sm:justify-end',
          )}
        >
          {(running || failure !== undefined) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Fechar
            </Button>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            {running && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onCancel}
              >
                Cancelar execução
              </Button>
            )}
            {failure?.action === 'edit' && (
              <Button
                type="button"
                size="sm"
                onClick={() => onEdit(result.actionId)}
              >
                Editar comando
              </Button>
            )}
            {result.mode === 'markdown' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleCopyMarkdown}
              >
                {copied ? (
                  <Check className="size-3.5 text-emerald-500" />
                ) : (
                  <Copy className="size-3.5" />
                )}
                {copied ? 'Copiado' : 'Copiar Markdown'}
              </Button>
            )}

            {!running && failure?.action !== 'edit' && (
              <Button
                type="button"
                variant={failure ? 'default' : 'outline'}
                size="sm"
                disabled={busy || saving}
                onClick={() => onRerun(result.actionId)}
              >
                <RotateCcw data-icon="inline-start" />
                {failure && 'Tentar novamente'}
                {!failure && 'Executar novamente'}
              </Button>
            )}

            {result.mode === 'time-suggestions' && result.drafts.length > 0 && (
              <Button
                type="button"
                size="sm"
                disabled={saving || selectedIds.size === 0}
                onClick={handleSaveSelected}
              >
                {saving
                  ? 'Salvando…'
                  : `Salvar ${selectedIds.size} sugestão(ões)`}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
