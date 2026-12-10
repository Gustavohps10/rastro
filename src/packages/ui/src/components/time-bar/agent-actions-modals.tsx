'use client'

import {
  Check,
  Clock,
  Copy,
  Cpu,
  FileText,
  Info,
  Plus,
  RotateCcw,
  SquareTerminal,
  Trash2,
  User,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import antigravityImg from '@/assets/day-close/antigravity.png'
import claudeImg from '@/assets/day-close/claudecode.png'
import codexImg from '@/assets/day-close/codex.png'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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

import {
  AGENT_CONTEXT_PARAMETERS,
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  DEFAULT_DAILY_SUMMARY_PROMPT,
} from './agent-actions-store'

function OpenCodeIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect
        x="3.5"
        y="3.5"
        width="17"
        height="17"
        rx="2.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="currentColor" />
    </svg>
  )
}

export interface AgentPresetOption {
  readonly kind: DayCloseAgentKind
  readonly label: string
  readonly defaultCommand: string
  readonly imageSrc: string | null
}

export const AGENT_PRESET_OPTIONS: readonly AgentPresetOption[] = [
  {
    kind: 'codex',
    label: 'Codex',
    defaultCommand: 'codex',
    imageSrc: codexImg,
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
    imageSrc: null,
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

function PresetGlyph({
  preset,
  className,
}: {
  readonly preset: AgentPresetOption
  readonly className: string
}) {
  if (preset.imageSrc) {
    return (
      <img
        src={preset.imageSrc}
        alt={preset.label}
        className={cn('rounded-xs object-contain', className)}
      />
    )
  }

  if (preset.kind === 'opencode') {
    return <OpenCodeIcon className={cn('text-foreground', className)} />
  }

  return <SquareTerminal className={cn('text-muted-foreground', className)} />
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
}

export function AgentActionsConfigDialog({
  open,
  onOpenChange,
  workspaceId,
  actions,
  initialActionId,
  createNewInitially,
  onSaveActions,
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

    onSaveActions(cleaned)
    toast.success('Comandos de IA salvos.')
    onOpenChange(false)
  }

  const currentKind = selectedAction
    ? resolveAgentKind(selectedAction.command)
    : 'custom'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[95vw] max-w-4xl min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="agent-action-name" className="text-xs">
                      Nome
                    </Label>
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

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="agent-action-desc" className="text-xs">
                        Descrição curta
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
                      id="agent-action-desc"
                      value={selectedAction.description}
                      onChange={(event) =>
                        updateSelected({ description: event.target.value })
                      }
                      placeholder="O que este comando faz"
                    />
                  </div>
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
                        className="h-auto flex-col gap-1.5 rounded-lg border px-2 py-2.5 text-xs whitespace-normal first:rounded-lg last:rounded-lg"
                      >
                        <PresetGlyph preset={preset} className="size-5" />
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
                    placeholder="Ex: Analise {{observer}} em {{date}} e gere sugestões de apontamento, ou escreva um resumo da daily em Markdown…"
                  />
                </div>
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

function renderMarkdownBlocks(markdown: string) {
  const lines = markdown.split(/\r?\n/)
  const nodes: Array<{
    readonly key: string
    readonly kind: 'h1' | 'h2' | 'h3' | 'li' | 'code' | 'p'
    readonly text: string
  }> = []

  let inCode = false
  let codeLines: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const trimmed = line.trim()

    if (trimmed.startsWith('```')) {
      if (inCode) {
        nodes.push({
          key: `code-${index}`,
          kind: 'code',
          text: codeLines.join('\n'),
        })
        codeLines = []
        inCode = false
        continue
      }

      inCode = true
      continue
    }

    if (inCode) {
      codeLines.push(line)
      continue
    }

    if (!trimmed) continue

    if (trimmed.startsWith('### ')) {
      nodes.push({ key: `h3-${index}`, kind: 'h3', text: trimmed.slice(4) })
      continue
    }

    if (trimmed.startsWith('## ')) {
      nodes.push({ key: `h2-${index}`, kind: 'h2', text: trimmed.slice(3) })
      continue
    }

    if (trimmed.startsWith('# ')) {
      nodes.push({ key: `h1-${index}`, kind: 'h1', text: trimmed.slice(2) })
      continue
    }

    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      nodes.push({ key: `li-${index}`, kind: 'li', text: trimmed.slice(2) })
      continue
    }

    nodes.push({ key: `p-${index}`, kind: 'p', text: line })
  }

  if (inCode && codeLines.length > 0) {
    nodes.push({
      key: 'code-tail',
      kind: 'code',
      text: codeLines.join('\n'),
    })
  }

  return nodes.map((node) => {
    if (node.kind === 'h1') {
      return (
        <h3 key={node.key} className="text-foreground text-sm font-semibold">
          {node.text}
        </h3>
      )
    }

    if (node.kind === 'h2') {
      return (
        <h4
          key={node.key}
          className="text-foreground pt-1 text-[13px] font-semibold"
        >
          {node.text}
        </h4>
      )
    }

    if (node.kind === 'h3') {
      return (
        <h5 key={node.key} className="text-foreground text-xs font-semibold">
          {node.text}
        </h5>
      )
    }

    if (node.kind === 'li') {
      return (
        <div
          key={node.key}
          className="text-foreground/90 flex items-start gap-2 pl-1 text-xs leading-relaxed"
        >
          <span className="bg-primary/70 mt-1.5 size-1 shrink-0 rounded-full" />
          <span className="min-w-0 break-words">{node.text}</span>
        </div>
      )
    }

    if (node.kind === 'code') {
      return (
        <pre
          key={node.key}
          className="border-border bg-muted/60 text-foreground overflow-x-auto rounded-md border p-3 font-mono text-[11px] leading-relaxed"
        >
          {node.text}
        </pre>
      )
    }

    return (
      <p
        key={node.key}
        className="text-foreground/90 text-xs leading-relaxed break-words whitespace-pre-wrap"
      >
        {node.text}
      </p>
    )
  })
}

interface AgentActionResponseDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly result: AgentActionExecutionResult | null
  readonly saving: boolean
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
  readonly onDismissResult: () => void
}

export function AgentActionResponseDialog({
  open,
  onOpenChange,
  result,
  saving,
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

  let totalSuggestedSeconds = 0
  let selectedSuggestedSeconds = 0
  for (const draft of result.drafts) {
    totalSuggestedSeconds += draft.block.seconds
    if (selectedIds.has(draft.block.id)) {
      selectedSuggestedSeconds += draft.block.seconds
    }
  }

  const meta = result.meta ?? null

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
    onDismissResult()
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] w-[95vw] max-w-2xl min-w-0 flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="shrink-0 border-b px-5 py-3.5 pr-10">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <AgentBrandIcon command={result.agentCommand} size="sm" />
            <span className="truncate">{result.actionName}</span>
            <Badge variant="outline" className="text-[11px] font-normal">
              {result.date}
            </Badge>
            <Badge
              variant="secondary"
              className="font-mono text-[11px] font-normal"
            >
              {result.agentCommand}
            </Badge>
            {meta?.model && (
              <Badge
                variant="outline"
                className="text-muted-foreground gap-1 text-[11px] font-normal"
              >
                <Cpu className="size-3" />
                {meta.model}
              </Badge>
            )}
            {meta?.accountLabel && (
              <Badge
                variant="outline"
                className="text-muted-foreground gap-1 text-[11px] font-normal"
              >
                <User className="size-3" />
                {meta.accountLabel}
              </Badge>
            )}
            {meta?.totalTokens !== null && meta?.totalTokens !== undefined && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge
                    variant="secondary"
                    className="text-muted-foreground cursor-help text-[11px] font-normal tabular-nums"
                  >
                    {formatTokenCount(meta.totalTokens)} tokens
                  </Badge>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs tabular-nums">
                  <div className="flex flex-col gap-0.5">
                    <span>Entrada: {meta.inputTokens ?? 0}</span>
                    {meta.cachedTokens !== null && meta.cachedTokens > 0 && (
                      <span>Cache: {meta.cachedTokens}</span>
                    )}
                    <span>Saída: {meta.outputTokens ?? 0}</span>
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {result.mode === 'time-suggestions'
              ? 'Revise e ajuste as sugestões antes de salvar como rascunho.'
              : 'Resposta retornada pelo agente em Markdown.'}
          </DialogDescription>
        </DialogHeader>

        {result.fallbackReason && (
          <div className="bg-muted/40 text-muted-foreground flex shrink-0 items-center gap-2 border-b px-5 py-2 text-xs">
            <FileText className="size-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 flex-1">{result.fallbackReason}</span>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-3.5">
          {result.mode === 'time-suggestions' ? (
            <div className="flex min-w-0 flex-col gap-2">
              {result.drafts.length === 0 ? (
                <div className="border-border text-muted-foreground rounded-lg border border-dashed p-6 text-center text-xs">
                  {result.summary
                    ? result.summary
                    : 'Nenhuma sugestão de apontamento encontrada para este dia.'}
                </div>
              ) : (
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
                        activitiesByConnection[draft.task.connectionInstanceId]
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
                                toggleDraft(draft.block.id, checked === true)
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
            </div>
          ) : (
            <div className="flex min-w-0 flex-col gap-2.5">
              {renderMarkdownBlocks(result.markdown)}
            </div>
          )}
        </div>

        <DialogFooter className="bg-background flex shrink-0 flex-row items-center justify-between gap-2 border-t px-5 py-3 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onDismissResult()
              onOpenChange(false)
            }}
          >
            Descartar
          </Button>

          <div className="flex items-center gap-2">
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

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => {
                onOpenChange(false)
                onRerun(result.actionId)
              }}
            >
              <RotateCcw className="size-3.5" />
              Rodar novamente
            </Button>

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
