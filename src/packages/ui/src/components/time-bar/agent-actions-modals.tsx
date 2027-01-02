'use client'

import type { LocalCommandRequest } from '@rastrokit/application'
import { useQuery } from '@tanstack/react-query'
import {
  Check,
  ChevronDown,
  Copy,
  FileText,
  Loader2,
  MessageCircleQuestion,
  Plus,
  RotateCcw,
  Save,
  SquareTerminal,
  Terminal,
  Trash2,
} from 'lucide-react'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { toast } from 'sonner'

import antigravityImg from '@/assets/ia-agents/antigravity/icon.png'
import claudeImg from '@/assets/ia-agents/claude-code/icon.svg'
import codexColorImg from '@/assets/ia-agents/codex/icon-color.svg'
import opencodeDarkImg from '@/assets/ia-agents/opencode/icon-dark.svg'
import opencodeLightImg from '@/assets/ia-agents/opencode/icon-light.svg'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { useFastModelsCatalogQuery } from '@/hooks/queries'
import { cn } from '@/lib/utils'
import type { SyncMetadataItem } from '@/local-db/schemas/metadata-sync-schema'
import {
  DAY_CLOSE_PROMPT_LIMIT,
  type DayCloseDraft,
  saveDayClosePrompt,
} from '@/pages/time-entries/lib/day-close'
import {
  type AgentClarificationQuestion,
  buildAutoAgentCommand,
  type DayCloseAgentKind,
  parseDayCloseCommandLine,
} from '@/pages/time-entries/lib/day-close-command'

import type {
  AgentLiveLogEntry,
  AgentQuestionAnswer,
} from './agent-actions-runner'
import {
  AGENT_CONTEXT_PARAMETERS,
  type AgentActionDefinition,
  type AgentActionExecutionResult,
  makeAgentResultKey,
  resolveBuiltinDefaultPrompt,
} from './agent-actions-store'
import { resolveFastPresetCommand } from './agent-fast-model-catalog'
import { AgentResponseMarkdownContent } from './agent-markdown'
import {
  AgentTaskReferenceChip,
  EMPTY_REFERENCED_TASKS_MAP,
  extractTaskReferenceIds,
  InlineTextWithTaskChips,
  useReferencedTasksQuery,
} from './agent-task-reference-chip'
import {
  DayRebuildEditableTable,
  draftsToEditableRebuildRows,
  type EditableRebuildRow,
  validateAndBuildRebuildDrafts,
} from './day-rebuild-editable-table'

const EMPTY_LIVE_LOGS: readonly AgentLiveLogEntry[] = []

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

const EXECUTE_PROVIDER_NAMES: Readonly<
  Record<DayCloseAgentKind, string | null>
> = {
  codex: 'Codex',
  claude: 'Claude',
  agy: 'Antigravity',
  opencode: 'OpenCode',
  custom: null,
}

export function resolveExecuteWithAgentLabel(command: string): string {
  const kind = resolveAgentKind(command)
  const providerName = EXECUTE_PROVIDER_NAMES[kind]

  if (providerName !== null) {
    return `Executar com ${providerName}`
  }

  return 'Executar comando'
}

function collectClarificationAnswers(
  questions: readonly AgentClarificationQuestion[],
  answersById: Readonly<Record<string, string>>,
): AgentQuestionAnswer[] {
  const collected: AgentQuestionAnswer[] = []

  for (const question of questions) {
    const raw = answersById[question.id]
    if (!raw) continue
    const trimmed = raw.trim()
    if (!trimmed) continue

    collected.push({
      questionId: question.id,
      question: question.prompt,
      answer: trimmed,
    })
  }

  return collected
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
  decorative = false,
}: {
  readonly preset: AgentPresetOption
  readonly className: string
  readonly opticalNormalize?: boolean
  readonly decorative?: boolean
}) {
  let sizedClass = className
  if (opticalNormalize) {
    sizedClass = getPresetOpticalClass(preset.kind, className)
  }

  let imgAlt = preset.label
  if (decorative) {
    imgAlt = ''
  }

  if (preset.imageSrc && preset.darkImageSrc) {
    return (
      <>
        <img
          src={preset.imageSrc}
          alt={imgAlt}
          aria-hidden={decorative}
          className={cn('rounded-xs object-contain dark:hidden', sizedClass)}
        />
        <img
          src={preset.darkImageSrc}
          alt={imgAlt}
          aria-hidden={decorative}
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
        alt={imgAlt}
        aria-hidden={decorative}
        className={cn('rounded-xs object-contain', sizedClass)}
      />
    )
  }

  return (
    <SquareTerminal
      aria-hidden={decorative}
      className={cn('text-muted-foreground', sizedClass)}
    />
  )
}

export function AgentBrandIcon({
  command,
  isSpinning = false,
  size = 'md',
  decorative = false,
}: {
  readonly command: string
  readonly isSpinning?: boolean
  readonly size?: 'xs' | 'sm' | 'md'
  readonly decorative?: boolean
}) {
  const preset = resolveAgentPreset(command)
  let boxClass = 'size-7'
  let imgClass = 'size-4'

  if (size === 'sm') {
    boxClass = 'size-6'
    imgClass = 'size-3.5'
  }

  if (size === 'xs') {
    boxClass = 'size-4'
    imgClass = 'size-3.5'
  }

  const isFrameless = size === 'xs' && !isSpinning

  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center',
        !isFrameless && 'border-border/70 bg-background/80 border',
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
      <PresetGlyph
        preset={preset}
        className={imgClass}
        decorative={decorative}
      />
    </span>
  )
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1000) {
    const k = tokens / 1000
    return `${k >= 10 ? Math.round(k) : k.toFixed(1)}k`
  }
  return String(tokens)
}

function createDraftAction(command: string): AgentActionDefinition {
  return {
    id: `custom-${Date.now()}`,
    name: '',
    description: '',
    command,
    prompt: '',
    isBuiltin: false,
  }
}

function normalizeActionForDirtyCheck(action: AgentActionDefinition) {
  return {
    id: action.id,
    name: action.name.trim(),
    description: action.description.trim(),
    command: action.command.trim(),
    prompt: action.prompt.slice(0, DAY_CLOSE_PROMPT_LIMIT),
    isBuiltin: action.isBuiltin,
    usePunchConstraints: action.usePunchConstraints !== false,
  }
}

function areAgentActionListsEqual(
  baseline: readonly AgentActionDefinition[],
  draft: readonly AgentActionDefinition[],
): boolean {
  if (baseline.length !== draft.length) {
    return false
  }

  for (let index = 0; index < baseline.length; index += 1) {
    const leftItem = baseline[index]
    const rightItem = draft[index]

    if (!leftItem || !rightItem) {
      return false
    }

    const left = normalizeActionForDirtyCheck(leftItem)
    const right = normalizeActionForDirtyCheck(rightItem)

    if (
      left.id !== right.id ||
      left.name !== right.name ||
      left.description !== right.description ||
      left.command !== right.command ||
      left.prompt !== right.prompt ||
      left.isBuiltin !== right.isBuiltin ||
      left.usePunchConstraints !== right.usePunchConstraints
    ) {
      return false
    }
  }

  return true
}

interface AgentActionsConfigDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly workspaceId: string
  readonly actions: readonly AgentActionDefinition[]
  readonly initialActionId: string | null
  readonly createNewInitially: boolean
  readonly onSaveActions: (
    actions: readonly AgentActionDefinition[],
  ) => void | Promise<void>
}

function AgentConfigCommandPreview({
  action,
}: {
  readonly action: AgentActionDefinition
}) {
  const [open, setOpen] = useState(false)

  const previewRequest = useMemo(() => {
    if (!open) return null

    const parsed = parseDayCloseCommandLine(action.command)
    if (!parsed) return null

    return buildAutoAgentCommand(parsed, 'preview', action.prompt)
  }, [action.command, action.prompt, open])

  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className="border-border border-t pt-2"
    >
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-muted-foreground hover:text-foreground w-full justify-between px-2"
        >
          <span>Ver comando completo</span>
          <ChevronDown
            className={cn(
              'size-3.5 transition-transform',
              open && 'rotate-180',
            )}
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-2">
        {previewRequest !== null ? (
          <AgentExecutionDetails
            command={{ request: previewRequest, started: false }}
          />
        ) : (
          <p className="text-muted-foreground px-2 text-xs">
            Informe um comando de CLI válido para visualizar o comando completo.
          </p>
        )}
      </CollapsibleContent>
    </Collapsible>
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
}: AgentActionsConfigDialogProps) {
  const [baselineActions, setBaselineActions] = useState<
    AgentActionDefinition[]
  >([])
  const [draftActions, setDraftActions] = useState<AgentActionDefinition[]>([])
  const [selectedId, setSelectedId] = useState<string>('')
  const [isSaving, setIsSaving] = useState(false)
  const fastCatalog = useFastModelsCatalogQuery({ enabled: open })
  const nameInputRef = useRef<HTMLInputElement | null>(null)
  const promptTextareaRef = useRef<HTMLTextAreaElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      setIsSaving(false)
      return
    }

    if (wasOpenRef.current) return
    wasOpenRef.current = true

    const baseline = actions.map((item) => ({ ...item }))
    setBaselineActions(baseline)

    if (createNewInitially) {
      const cloned = baseline.map((item) => ({ ...item }))
      const created = createDraftAction(
        resolveFastPresetCommand('codex', fastCatalog),
      )
      cloned.push(created)
      setDraftActions(cloned)
      setSelectedId(created.id)
      return
    }

    const cloned = baseline.map((item) => ({ ...item }))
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
  }, [actions, createNewInitially, fastCatalog, initialActionId, open])

  const hasChanges = useMemo(
    () => !areAgentActionListsEqual(baselineActions, draftActions),
    [baselineActions, draftActions],
  )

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
    const created = createDraftAction(
      resolveFastPresetCommand('codex', fastCatalog),
    )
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

  const handleSaveAll = async () => {
    if (isSaving || !hasChanges) return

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

      cleaned.push({
        ...item,
        name: trimmedName,
        description: item.description.trim(),
        command: trimmedCommand,
        prompt: item.prompt.slice(0, DAY_CLOSE_PROMPT_LIMIT),
      })
    }

    setIsSaving(true)

    try {
      for (const item of cleaned) {
        if (item.id === 'day-close') {
          saveDayClosePrompt(workspaceId, item.prompt.trim())
        }
      }

      await Promise.resolve(onSaveActions(cleaned))
      setDraftActions(cleaned)
      setBaselineActions(cleaned)
      toast.success('Comandos de IA salvos.')
    } finally {
      setIsSaving(false)
    }
  }

  const currentKind = selectedAction
    ? resolveAgentKind(selectedAction.command)
    : 'custom'
  const builtinDefaultPrompt = selectedAction
    ? resolveBuiltinDefaultPrompt(selectedAction.id)
    : null

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (isSaving) return
        onOpenChange(nextOpen)
      }}
    >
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
                          if (preset.kind === 'custom') return
                          const nextCommand = resolveFastPresetCommand(
                            preset.kind,
                            fastCatalog,
                          )
                          updateSelected({ command: nextCommand })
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
                    <p className="text-muted-foreground text-[11px]">
                      Presets preenchem o modelo mais rápido e econômico via
                      Models.dev; edite livremente para alterar.
                    </p>
                  </div>

                  <div className="bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <Label
                        htmlFor="agent-action-punch-switch"
                        className="cursor-pointer text-xs font-medium"
                      >
                        Considerar batidas de ponto
                      </Label>
                      <span className="text-muted-foreground text-[11px]">
                        Inclui marcações do dia e histórico habitual do usuário;
                        se houver incoerência, a IA pergunta antes de fechar.
                      </span>
                    </div>
                    <Switch
                      id="agent-action-punch-switch"
                      checked={selectedAction.usePunchConstraints !== false}
                      onCheckedChange={(checked) =>
                        updateSelected({ usePunchConstraints: checked })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="agent-action-prompt" className="text-xs">
                      Instruções para o agente
                    </Label>
                    <div className="flex items-center gap-2">
                      {builtinDefaultPrompt !== null && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => {
                            updateSelected({ prompt: builtinDefaultPrompt })
                          }}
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
            disabled={isSaving}
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!hasChanges || isSaving}
            onClick={() => {
              void handleSaveAll()
            }}
          >
            {isSaving && (
              <>
                <Loader2 data-icon="inline-start" className="animate-spin" />
                Salvando…
              </>
            )}
            {!isSaving && (
              <>
                <Save data-icon="inline-start" />
                Salvar alterações
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const KNOWN_PARAMETER_TOKENS = new Set(
  AGENT_CONTEXT_PARAMETERS.map((param) => param.token),
)

function HighlightedPrompt({ text }: { readonly text: string }) {
  const parts = text.split(/(\{\{[a-zA-Z0-9_]+\}\})/g)

  return (
    <>
      {parts.map((part, index) => {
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
      })}
    </>
  )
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
        {value ? <HighlightedPrompt text={backdropText} /> : null}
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

interface AgentPendingExecutionTarget {
  readonly action: AgentActionDefinition
  readonly date: string
}

interface AgentActionResponseDialogProps {
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly result: AgentActionExecutionResult | null
  readonly pendingAction?: AgentPendingExecutionTarget | null
  readonly saving: boolean
  readonly busy: boolean
  readonly progressText: string | null
  readonly subscribeRunLogs?: (
    runId: string,
    listener: () => void,
  ) => () => void
  readonly getRunLogs?: (runId: string) => readonly AgentLiveLogEntry[]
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
    readonly replacePendingSuggestions?: boolean
    readonly applyDirectly?: boolean
    readonly allowSuggestionOverlaps?: boolean
  }) => Promise<{
    readonly savedCount: number
    readonly skippedCount?: number
    readonly savedDraftIds?: readonly string[]
    readonly error: string | null
  }>
  readonly onRerun: (
    actionId: string,
    date: string,
    userAnswers?: readonly AgentQuestionAnswer[],
  ) => void
  readonly onDismissResult: (resultKey: string) => void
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
          {command.request.stdin.trim().length > 0 && (
            <Collapsible className="border-border/70 rounded-md border">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="hover:bg-muted/40 flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors"
                >
                  <span>Entrada enviada (stdin)</span>
                  <ChevronDown className="text-muted-foreground size-3.5" />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="border-border/60 border-t">
                <pre className="bg-muted/30 max-h-72 overflow-auto overscroll-contain p-3 font-mono text-xs leading-5 break-words whitespace-pre-wrap">
                  {command.request.stdin}
                </pre>
              </CollapsibleContent>
            </Collapsible>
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

function formatElapsedClock(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

function resolveLiveStageLabel(
  logs: readonly AgentLiveLogEntry[],
  fallbackText: string | null,
): string {
  const last = logs.length > 0 ? logs[logs.length - 1] : undefined

  if (last) {
    if (last.tone === 'thinking') {
      return 'Raciocinando sobre o contexto do dia…'
    }

    if (last.tone === 'output') {
      return 'Recebendo resposta do agente…'
    }

    if (last.tone === 'status') {
      return last.text
    }
  }

  if (fallbackText) return fallbackText
  return 'Iniciando execução do agente…'
}

function getLogEntryToneClass(entry: AgentLiveLogEntry): string {
  if (entry.stream === 'stderr' || entry.tone === 'error') {
    return 'text-amber-600 dark:text-amber-400'
  }

  if (entry.tone === 'thinking') {
    return 'text-muted-foreground italic'
  }

  if (entry.tone === 'status') {
    return 'text-muted-foreground'
  }

  return 'text-foreground/90'
}

function AgentExecutionStatusBar({
  runId,
  agentCommand,
  progressText,
  subscribeRunLogs,
  getRunLogs,
}: {
  readonly runId: string
  readonly agentCommand: string
  readonly progressText: string | null
  readonly subscribeRunLogs?: (
    runId: string,
    listener: () => void,
  ) => () => void
  readonly getRunLogs?: (runId: string) => readonly AgentLiveLogEntry[]
}) {
  const [elapsedSeconds, setElapsedSeconds] = useState(0)

  useEffect(() => {
    const startedAt = Date.now()
    const interval = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)

    return () => {
      window.clearInterval(interval)
    }
  }, [runId])

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!subscribeRunLogs) return () => undefined
      return subscribeRunLogs(runId, listener)
    },
    [runId, subscribeRunLogs],
  )

  const getSnapshot = useCallback(() => {
    if (!getRunLogs) return EMPTY_LIVE_LOGS
    return getRunLogs(runId)
  }, [getRunLogs, runId])

  const logs = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const stageLabel = resolveLiveStageLabel(logs, progressText)

  return (
    <div
      role="status"
      className="border-border bg-muted/30 flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <AgentBrandIcon command={agentCommand} isSpinning size="sm" />
        <span className="text-foreground truncate text-xs font-medium">
          {stageLabel}
        </span>
      </div>
      <span className="text-muted-foreground shrink-0 font-mono text-[11px] tabular-nums">
        {formatElapsedClock(elapsedSeconds)}
      </span>
    </div>
  )
}

function AgentLiveLogsSection({
  runId,
  running,
  subscribeRunLogs,
  getRunLogs,
}: {
  readonly runId: string
  readonly running: boolean
  readonly subscribeRunLogs?: (
    runId: string,
    listener: () => void,
  ) => () => void
  readonly getRunLogs?: (runId: string) => readonly AgentLiveLogEntry[]
}) {
  const [logsOpen, setLogsOpen] = useState(running)
  const wasRunningRef = useRef(running)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (wasRunningRef.current && !running) {
      setLogsOpen(false)
    }

    wasRunningRef.current = running
  }, [running])

  const subscribe = useCallback(
    (listener: () => void) => {
      if (!subscribeRunLogs) return () => undefined
      return subscribeRunLogs(runId, listener)
    },
    [runId, subscribeRunLogs],
  )

  const getSnapshot = useCallback(() => {
    if (!getRunLogs) return EMPTY_LIVE_LOGS
    return getRunLogs(runId)
  }, [getRunLogs, runId])

  const logs = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
  const lastLogEntry = logs.length > 0 ? logs[logs.length - 1] : undefined
  const lastLogTextLength = lastLogEntry ? lastLogEntry.text.length : 0

  useEffect(() => {
    if (!running || !logsOpen) return

    const container = scrollContainerRef.current
    if (!container) return
    container.scrollTop = container.scrollHeight
  }, [running, logsOpen, logs.length, lastLogTextLength])

  if (!running && logs.length === 0) return null

  return (
    <Collapsible
      open={logsOpen}
      onOpenChange={setLogsOpen}
      className="border-border/80 bg-muted/20 rounded-lg border"
    >
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="hover:bg-muted/40 flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-medium transition-colors"
        >
          <span className="flex items-center gap-2">
            <Terminal className="text-muted-foreground size-3.5" />
            <span>Logs de Execução</span>
            <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
              {logs.length}
            </Badge>
          </span>
          <ChevronDown
            className={cn(
              'text-muted-foreground size-3.5 transition-transform',
              logsOpen && 'rotate-180',
            )}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="border-border/60 border-t">
        {logs.length === 0 ? (
          <p className="text-muted-foreground px-3 py-2.5 font-mono text-[11px]">
            Aguardando saída do agente em segundo plano…
          </p>
        ) : (
          <div
            ref={scrollContainerRef}
            className="max-h-52 overflow-y-auto overscroll-contain px-3 py-2 font-mono text-[11px] leading-relaxed"
          >
            {logs.map((entry) => (
              <div
                key={entry.id}
                className={cn(
                  'flex items-start gap-2 py-0.5 break-words',
                  getLogEntryToneClass(entry),
                )}
              >
                <span className="text-muted-foreground shrink-0 text-[10px] tabular-nums">
                  {entry.timestamp}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap">
                  {entry.text}
                </span>
              </div>
            ))}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  )
}

function AgentClarificationQuestionsSection({
  questions,
  answersById,
  answeredCount,
  busy,
  onSelectAnswer,
}: {
  readonly questions: readonly AgentClarificationQuestion[]
  readonly answersById: Readonly<Record<string, string>>
  readonly answeredCount: number
  readonly busy: boolean
  readonly onSelectAnswer: (questionId: string, value: string) => void
}) {
  const referencedIds = useMemo(() => {
    const texts: string[] = []

    for (const question of questions) {
      texts.push(question.prompt)
      if (question.reason) texts.push(question.reason)

      for (const option of question.options) {
        texts.push(option.label)
      }
    }

    return extractTaskReferenceIds(texts)
  }, [questions])

  const { data: tasksByRef = EMPTY_REFERENCED_TASKS_MAP } =
    useReferencedTasksQuery(referencedIds)

  return (
    <section
      aria-label="Perguntas de esclarecimento da IA"
      className="border-primary/30 bg-primary/5 flex flex-col gap-3 rounded-lg border p-3"
    >
      <div className="flex items-center gap-2 text-xs font-semibold">
        <MessageCircleQuestion className="text-primary size-4 shrink-0" />
        <span>A IA precisa de uma confirmação para fechar melhor o dia</span>
        {questions.length > 1 && (
          <span className="text-muted-foreground ml-auto text-[11px] font-normal tabular-nums">
            {answeredCount}/{questions.length} respondidas
          </span>
        )}
      </div>

      <div className="flex flex-col gap-3">
        {questions.map((questionItem) => {
          const savedAnswer = answersById[questionItem.id]
          const currentValue = savedAnswer !== undefined ? savedAnswer : ''
          const isAnswered = currentValue.trim().length > 0
          const selectedPresetOption = questionItem.options.find(
            (option) => option.value === currentValue,
          )
          const customInputValue = selectedPresetOption ? '' : currentValue
          const promptRefs = extractTaskReferenceIds([
            questionItem.prompt,
            questionItem.reason ? questionItem.reason : '',
          ])
          const resolvedPromptTasks = promptRefs
            .map((refId) => tasksByRef.get(refId))
            .filter(
              (item): item is NonNullable<typeof item> => item !== undefined,
            )

          return (
            <div
              key={questionItem.id}
              data-answered={isAnswered ? 'true' : 'false'}
              className={cn(
                'bg-background/80 flex flex-col gap-2 rounded-md border p-2.5 transition-colors',
                isAnswered && 'border-primary/40',
              )}
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-foreground text-xs font-medium">
                    {questionItem.prompt}
                  </p>
                  {isAnswered && (
                    <span className="text-primary inline-flex shrink-0 items-center gap-1 text-[11px] font-medium">
                      <Check className="size-3" />
                      Respondida
                    </span>
                  )}
                </div>
                {resolvedPromptTasks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {resolvedPromptTasks.map((task) => (
                      <AgentTaskReferenceChip key={task.id} task={task} />
                    ))}
                  </div>
                )}
                {questionItem.reason && (
                  <p className="text-muted-foreground text-[11px]">
                    {questionItem.reason}
                  </p>
                )}
              </div>

              {questionItem.options.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {questionItem.options.map((option) => {
                    const isSelected = currentValue === option.value

                    return (
                      <Button
                        key={option.id}
                        type="button"
                        size="sm"
                        variant={isSelected ? 'default' : 'outline'}
                        disabled={busy}
                        className="h-auto min-h-7 justify-start px-2.5 py-1.5 text-left text-xs leading-relaxed whitespace-normal"
                        onClick={() =>
                          onSelectAnswer(questionItem.id, option.value)
                        }
                      >
                        <span className="leading-relaxed">
                          <InlineTextWithTaskChips
                            text={option.label}
                            tasksByRef={tasksByRef}
                          />
                        </span>
                      </Button>
                    )
                  })}
                </div>
              )}

              {(questionItem.allowCustomAnswer ||
                questionItem.options.length === 0) && (
                <Input
                  value={customInputValue}
                  disabled={busy}
                  aria-label={`Resposta para ${questionItem.prompt}`}
                  placeholder={
                    selectedPresetOption
                      ? 'Ou digite outra resposta personalizada…'
                      : 'Escolha uma opção acima ou digite sua resposta…'
                  }
                  onChange={(event) =>
                    onSelectAnswer(questionItem.id, event.target.value)
                  }
                  className="h-7 px-2 text-xs"
                />
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function AgentActionResponseDialog({
  open,
  onOpenChange,
  result,
  pendingAction = null,
  saving,
  busy,
  progressText,
  subscribeRunLogs,
  getRunLogs,
  onCancel,
  onEdit,
  loadActivitiesByConnection,
  onSaveDrafts,
  onRerun,
  onDismissResult,
}: AgentActionResponseDialogProps) {
  const [rebuildRows, setRebuildRows] = useState<readonly EditableRebuildRow[]>(
    [],
  )
  const [replacePendingSuggestions, setReplacePendingSuggestions] =
    useState(true)
  const [applyDirectly, setApplyDirectly] = useState(true)
  const [bypassQuestions, setBypassQuestions] = useState(false)
  const [questionAnswersState, setQuestionAnswersState] = useState<{
    readonly runId: string
    readonly answersById: Readonly<Record<string, string>>
  }>({ runId: '', answersById: {} })
  const [copied, setCopied] = useState(false)
  const [detailTab, setDetailTab] = useState('resposta')

  const { data: activitiesByConnection = {} } = useQuery({
    queryKey: [
      'agent-response-activities',
      open,
      result ? result.runId : 'none',
      result ? result.mode : 'none',
    ],
    enabled: open && result !== null && result.mode === 'time-suggestions',
    queryFn: loadActivitiesByConnection,
    staleTime: 60_000,
  })

  const safeDate = result ? result.date : ''
  const rebuildValidation = useMemo(
    () => validateAndBuildRebuildDrafts(safeDate, rebuildRows),
    [rebuildRows, safeDate],
  )

  const confirmedExtraTasks = useMemo(() => {
    if (!result?.confirmedEntries) return []
    return result.confirmedEntries.map((item) => item.task)
  }, [result])

  useEffect(() => {
    if (!open || !result) return

    setCopied(false)
    setDetailTab('resposta')
    setBypassQuestions(false)

    if (result.mode !== 'time-suggestions') {
      setRebuildRows([])
      return
    }

    const isRebuildResult = result.actionId === 'day-rebuild'
    const confirmedEntriesList = result.confirmedEntries
      ? result.confirmedEntries
      : []
    const hasConfirmedEntries = confirmedEntriesList.length > 0

    let existingToDisplay = confirmedEntriesList
    if (isRebuildResult) {
      existingToDisplay = []
    }

    let shouldApplyDirectly = !result.drafts.some(
      (draft) => draft.task === null,
    )
    if (isRebuildResult && hasConfirmedEntries) {
      shouldApplyDirectly = false
    }

    setRebuildRows(
      draftsToEditableRebuildRows(result.drafts, existingToDisplay),
    )
    setReplacePendingSuggestions(true)
    setApplyDirectly(shouldApplyDirectly)
  }, [open, result])

  if (!result) {
    if (!pendingAction) return null

    const { action: idleAction, date: idleDate } = pendingAction

    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="top-9 bottom-0 my-auto flex h-fit max-h-[85vh] w-[95vw] max-w-2xl min-w-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-lg p-0 sm:max-w-2xl">
          <DialogHeader className="shrink-0 gap-0.5 border-b px-6 py-4 pr-10">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
              <AgentBrandIcon command={idleAction.command} size="sm" />
              <span className="min-w-0 truncate">{idleAction.name}</span>
              {idleDate && (
                <Badge
                  variant="outline"
                  className="ml-1 shrink-0 font-mono text-[10px] font-normal tabular-nums"
                >
                  {idleDate}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground truncate font-mono text-xs tabular-nums">
              {idleAction.command}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col items-center justify-center gap-4 px-6 py-8 text-center">
            {idleAction.description && (
              <p className="text-muted-foreground max-w-md text-sm">
                {idleAction.description}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={busy || saving}
              onClick={() => onRerun(idleAction.id, idleDate)}
            >
              <AgentBrandIcon
                command={idleAction.command}
                size="xs"
                decorative
              />
              {resolveExecuteWithAgentLabel(idleAction.command)}
            </Button>
          </div>

          <DialogFooter className="bg-muted/20 flex shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-t px-6 py-3 sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Fechar
            </Button>
            <span className="text-muted-foreground text-xs">
              Nenhuma execução realizada ainda para este dia.
            </span>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  const running = result.mode === 'running'
  const failure = result.failure

  const meta = result.meta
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

  const isRebuildMode =
    result.mode === 'time-suggestions' && result.actionId === 'day-rebuild'
  const rebuildConfirmedCount = result.confirmedEntries
    ? result.confirmedEntries.length
    : 0
  const pendingQuestions = result.questions ? result.questions : []
  const hasPendingQuestions = pendingQuestions.length > 0
  const isClarificationStep = hasPendingQuestions && !bypassQuestions
  let activeClarificationAnswersById: Readonly<Record<string, string>> = {}

  if (questionAnswersState.runId === result.runId) {
    activeClarificationAnswersById = questionAnswersState.answersById
  }

  const collectedClarificationAnswers = collectClarificationAnswers(
    pendingQuestions,
    activeClarificationAnswersById,
  )
  const allClarificationQuestionsAnswered =
    hasPendingQuestions &&
    collectedClarificationAnswers.length === pendingQuestions.length
  const handleSelectClarificationAnswer = (
    questionId: string,
    value: string,
  ) => {
    setQuestionAnswersState((previous) => {
      let baseAnswers: Readonly<Record<string, string>> = {}

      if (previous.runId === result.runId) {
        baseAnswers = previous.answersById
      }

      return {
        runId: result.runId,
        answersById: { ...baseAnswers, [questionId]: value },
      }
    })
  }
  const hasSuggestionsTable =
    result.mode === 'time-suggestions' && !isClarificationStep
  const hasPartialDraftsDuringQuestions =
    isClarificationStep &&
    result.mode === 'time-suggestions' &&
    result.drafts.length > 0

  const hasTasklessApplyConflict =
    applyDirectly && rebuildValidation.hasTasklessSelectedRows

  const handleApplySuggestions = async () => {
    if (rebuildValidation.hasErrors || hasTasklessApplyConflict) return

    const outcome = await onSaveDrafts({
      date: result.date,
      drafts: rebuildValidation.drafts,
      selectedIds: rebuildValidation.selectedIds,
      activityIds: rebuildValidation.activityIds,
      replacePendingSuggestions,
      applyDirectly,
      allowSuggestionOverlaps: isRebuildMode,
    })

    if (outcome.error) {
      toast.error(outcome.error)
      return
    }

    if (outcome.savedCount === 0) {
      toast.info(
        'Nenhuma entrada de tempo aplicada (conflito com entradas já confirmadas no dia).',
      )
      return
    }

    const skippedCount =
      outcome.skippedCount !== undefined ? outcome.skippedCount : 0

    if (skippedCount > 0) {
      const savedSet = new Set(
        outcome.savedDraftIds !== undefined ? outcome.savedDraftIds : [],
      )

      if (savedSet.size > 0) {
        setRebuildRows((previous) =>
          previous.filter((row) => !savedSet.has(row.id)),
        )
      }

      toast.warning(
        `${outcome.savedCount} entrada(s) aplicada(s), mas ${skippedCount} ficaram pendentes por sobreposição com horários já confirmados. Ajuste os horários restantes antes de aplicar.`,
      )
      return
    }

    let successLabel = `${outcome.savedCount} sugestão(ões) salva(s) para revisão.`

    if (applyDirectly) {
      successLabel = isRebuildMode
        ? `${outcome.savedCount} entrada(s) de tempo aplicada(s) na reconstrução do dia.`
        : `${outcome.savedCount} entrada(s) de tempo aplicada(s) no fechamento do dia.`
    }

    toast.success(successLabel)
    onDismissResult(makeAgentResultKey(result.actionId, result.date))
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

  const headerTitle = (
    <>
      <AgentBrandIcon command={result.agentCommand} size="sm" />
      <span className="min-w-0 truncate">{result.actionName}</span>
      {result.date && (
        <Badge
          variant="outline"
          className="ml-1 shrink-0 font-mono text-[10px] font-normal tabular-nums"
        >
          {result.date}
        </Badge>
      )}
    </>
  )

  const responseBody = (
    <>
      {result.fallbackReason && (
        <div className="bg-muted/40 text-muted-foreground flex shrink-0 items-center gap-2 border-b px-5 py-2 text-xs">
          <FileText className="size-3.5 shrink-0 text-amber-500" />
          <span className="min-w-0 flex-1">{result.fallbackReason}</span>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4">
        <Tabs value={detailTab} onValueChange={setDetailTab} className="gap-4">
          {hasTechnicalTabs && (
            <TabsList className="h-8 self-start">
              <TabsTrigger value="resposta" className="px-3 text-xs">
                {failure ? 'Resultado' : 'Resposta'}
              </TabsTrigger>
              <TabsTrigger value="comando" className="px-3 text-xs">
                Comando
              </TabsTrigger>
            </TabsList>
          )}
          <TabsContent value="resposta" className="mt-0 flex flex-col gap-3">
            {running && (
              <AgentExecutionStatusBar
                key={`status-${result.runId}`}
                runId={result.runId}
                agentCommand={result.agentCommand}
                progressText={progressText}
                subscribeRunLogs={subscribeRunLogs}
                getRunLogs={getRunLogs}
              />
            )}
            <AgentLiveLogsSection
              key={`logs-${result.runId}`}
              runId={result.runId}
              running={running}
              subscribeRunLogs={subscribeRunLogs}
              getRunLogs={getRunLogs}
            />
            {isClarificationStep && result.questions && (
              <AgentClarificationQuestionsSection
                key={`questions-${result.runId}`}
                questions={result.questions}
                answersById={activeClarificationAnswersById}
                answeredCount={collectedClarificationAnswers.length}
                busy={busy || saving}
                onSelectAnswer={handleSelectClarificationAnswer}
              />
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
                {failure.exitCode !== undefined &&
                  failure.exitCode !== null && (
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
                  Instale a CLI oficial do agente e confira se o executável está
                  no PATH. Se ela já estiver instalada, edite o comando e
                  informe o caminho do executável.
                </CollapsibleContent>
              </Collapsible>
            )}
            {result.mode === 'cancelled' && (
              <p className="text-muted-foreground text-sm">
                Execução cancelada. Utilize o botão abaixo se desejar rodar uma
                nova análise.
              </p>
            )}
            {hasSuggestionsTable && (
              <div className="flex min-w-0 flex-col gap-3">
                {result.markdown.trim() && (
                  <div className="border-border/70 bg-muted/25 text-muted-foreground rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap">
                    {result.markdown.trim()}
                  </div>
                )}
                {result.summary && !result.markdown.trim() && (
                  <p className="text-muted-foreground text-sm break-words">
                    {result.summary}
                  </p>
                )}
                {isRebuildMode && rebuildConfirmedCount > 0 && (
                  <div
                    role="status"
                    data-testid="day-rebuild-existing-notice"
                    className="border-border bg-muted/40 text-muted-foreground rounded-md border px-3 py-2 text-xs leading-relaxed"
                  >
                    Este dia já possui {rebuildConfirmedCount} entrada(s)
                    confirmada(s) (desconsideradas no cálculo desta reconstrução
                    do zero). Salve como sugestões pendentes para comparar na
                    tabela ou remova as entradas anteriores antes de aplicar
                    diretamente nos mesmos horários.
                  </div>
                )}
                <DayRebuildEditableTable
                  date={result.date}
                  rows={rebuildRows}
                  onChangeRows={setRebuildRows}
                  activitiesByConnection={activitiesByConnection}
                  replacePendingSuggestions={replacePendingSuggestions}
                  onChangeReplacePendingSuggestions={
                    setReplacePendingSuggestions
                  }
                  applyDirectly={applyDirectly}
                  onChangeApplyDirectly={setApplyDirectly}
                  punchGoalSeconds={result.punchGoalSeconds}
                  punchLabel={result.punchLabel}
                  extraTasks={confirmedExtraTasks}
                />
              </div>
            )}
            {result.mode === 'markdown' && !isClarificationStep && (
              <AgentResponseMarkdownContent markdown={result.markdown} />
            )}
          </TabsContent>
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
    </>
  )

  const hasActionableSuggestions =
    hasSuggestionsTable && rebuildValidation.actionableCount > 0
  const showFooterClose =
    running ||
    failure !== undefined ||
    isClarificationStep ||
    (hasSuggestionsTable && !hasActionableSuggestions)

  const footerContent = (
    <>
      {showFooterClose && (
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
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            Cancelar execução
          </Button>
        )}
        {hasPartialDraftsDuringQuestions && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setBypassQuestions(true)}
          >
            Pular perguntas e revisar prévia ({result.drafts.length})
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
        {result.mode === 'markdown' && !isClarificationStep && (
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
            {copied ? 'Copiado' : 'Copiar tudo'}
          </Button>
        )}

        {!running && failure?.action !== 'edit' && (
          <Button
            type="button"
            variant={failure ? 'default' : 'outline'}
            size="sm"
            className="gap-1.5"
            disabled={busy || saving}
            onClick={() => onRerun(result.actionId, result.date)}
          >
            {failure && (
              <>
                <RotateCcw data-icon="inline-start" />
                Tentar novamente
              </>
            )}
            {!failure && (
              <>
                <AgentBrandIcon
                  command={result.agentCommand}
                  size="xs"
                  decorative
                />
                {resolveExecuteWithAgentLabel(result.agentCommand)}
              </>
            )}
          </Button>
        )}

        {!running && isClarificationStep && (
          <Button
            type="button"
            size="sm"
            disabled={busy || saving || !allClarificationQuestionsAnswered}
            onClick={() =>
              onRerun(
                result.actionId,
                result.date,
                collectedClarificationAnswers,
              )
            }
          >
            Responder e reanalisar
          </Button>
        )}

        {hasActionableSuggestions && (
          <Button
            type="button"
            size="sm"
            disabled={
              saving || rebuildValidation.hasErrors || hasTasklessApplyConflict
            }
            onClick={handleApplySuggestions}
          >
            {saving && (
              <>
                <Loader2 data-icon="inline-start" className="animate-spin" />
                Aplicando…
              </>
            )}
            {!saving &&
              applyDirectly &&
              isRebuildMode &&
              `Aplicar reconstrução no dia (${rebuildValidation.actionableCount})`}
            {!saving &&
              applyDirectly &&
              !isRebuildMode &&
              `Aplicar fechamento no dia (${rebuildValidation.actionableCount})`}
            {!saving &&
              !applyDirectly &&
              `Salvar ${rebuildValidation.actionableCount} sugestão(ões)`}
          </Button>
        )}
      </div>
    </>
  )

  const footerLayoutClass = cn(
    'bg-muted/20 flex shrink-0 flex-row flex-wrap items-center gap-2 border-t px-6 py-3',
    showFooterClose
      ? 'justify-between sm:justify-between'
      : 'justify-end sm:justify-end',
  )

  const dialogSizeClass = hasSuggestionsTable
    ? 'max-w-6xl sm:max-w-6xl'
    : 'max-w-3xl sm:max-w-3xl'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'top-9 bottom-0 my-auto flex h-fit max-h-[85vh] w-[95vw] min-w-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-lg p-0',
          dialogSizeClass,
        )}
      >
        <DialogHeader className="shrink-0 gap-0.5 border-b px-6 py-4 pr-10">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold">
            {headerTitle}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground truncate text-xs tabular-nums">
            {metaLine}
          </DialogDescription>
        </DialogHeader>

        {responseBody}

        <DialogFooter className={footerLayoutClass}>
          {footerContent}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
