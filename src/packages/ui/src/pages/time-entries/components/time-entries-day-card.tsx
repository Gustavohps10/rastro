import type { QualityGateDayEvaluation } from '@rastrokit/application'
import { ColumnDef, ExpandedState } from '@tanstack/react-table'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Wand2,
} from 'lucide-react'
import * as React from 'react'
import { useMemo, useState } from 'react'

import {
  type AgentActionsContextValue,
  useAgentActionsOptional,
} from '@/components/time-bar/agent-actions-context'
import { AgentBrandIcon } from '@/components/time-bar/agent-actions-modals'
import { makeAgentResultKey } from '@/components/time-bar/agent-actions-store'
import { DataTable } from '@/components/time-entries-table/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { SyncTimeEntryRxDBDTO } from '@/local-db/schemas/time-entries-sync-schema'
import { TimeEntrySuggestionBanner } from '@/pages/time-entries/components/time-entry-suggestion-banner'
import {
  formatSecondsToHMDisplay,
  getEntryLocalDayKey,
  getLocalDayKey,
  groupByIssue,
  sortFlatEntries,
  SuggestionRow,
} from '@/pages/time-entries/lib/time-entries-utils'

function getTimeEntryRowClassName(row: SuggestionRow, depth: number): string {
  const isGroup = (row.subRows?.length ?? 0) > 1
  const hasRunningChild = row.subRows?.some((s) => s.timeStatus === 'running')
  const hasPausedChild = row.subRows?.some((s) => s.timeStatus === 'paused')

  // 1. Linha Mestre de Grupo
  if (isGroup) {
    if (hasRunningChild) {
      return 'bg-muted/50 hover:bg-muted/70 dark:bg-muted/40 dark:hover:bg-muted/60 font-semibold border-y border-border/60 border-l-4 border-l-primary transition-colors'
    }

    if (hasPausedChild) {
      return 'bg-muted/50 hover:bg-muted/70 dark:bg-muted/40 dark:hover:bg-muted/60 font-semibold border-y border-border/60 border-l-4 border-l-amber-500 transition-colors'
    }

    return 'bg-muted/40 hover:bg-muted/60 dark:bg-muted/30 dark:hover:bg-muted/50 font-semibold border-y border-border/60 transition-colors'
  }

  // 2. Entrada de Tempo Rodando
  if (row.timeStatus === 'running') {
    return 'bg-primary/10 dark:bg-primary/15 border-l-4 border-l-primary font-medium hover:bg-primary/15 transition-colors shadow-xs'
  }

  // 3. Entrada de Tempo Pausado
  if (row.timeStatus === 'paused') {
    return 'bg-amber-500/10 dark:bg-amber-500/15 border-l-4 border-l-amber-500 font-medium hover:bg-amber-500/15 transition-colors shadow-xs'
  }

  // 4. Linha de Sugestão (Ghostline com borda tracejada e destaque âmbar com lâmpada)
  if (row.isSuggestion || row.timeStatus === 'suggestion') {
    return 'bg-primary/5 dark:bg-primary/10 border-l-4 border-l-primary border-y border-dashed border-primary/30 text-foreground font-medium hover:bg-primary/10 transition-all shadow-xs'
  }

  // 5. Sublinhas de grupo (filhas dentro de grupo expandido)
  if (depth > 0) {
    return 'bg-background/40 hover:bg-muted/20 text-muted-foreground/90 transition-colors'
  }

  // 6. Entrada de Tempo Único (registro único para tarefa, depth === 0)
  return 'bg-muted/25 hover:bg-muted/45 dark:bg-muted/20 dark:hover:bg-muted/35 font-medium border-y border-border/40 transition-colors'
}

interface TimeEntriesDayCardProps {
  day: Date
  entries: SyncTimeEntryRxDBDTO[]
  draftEntries?: SuggestionRow[]
  tempData?: Record<string, Partial<SyncTimeEntryRxDBDTO>>
  editingRowIds?: Record<string, boolean>
  columns: ColumnDef<SuggestionRow>[]
  expandedRows: ExpandedState
  onExpandedChange: React.Dispatch<React.SetStateAction<ExpandedState>>
  isGrouped?: boolean
  isPulling?: boolean
  onAcceptAllSuggestions?: (rows: SuggestionRow[]) => void
  onDismissAllSuggestions?: (rows: SuggestionRow[]) => void
  onAddNewEntry?: (day: Date) => void
  onRowClick?: (row: SuggestionRow) => void
  onRowDoubleClick?: (row: SuggestionRow) => void
  focusedRowId?: string | null
  qualityGateDayEvaluation?: QualityGateDayEvaluation
  onAutoFixDayQualityGate?: (dayKey: string) => Promise<void> | void
  compact?: boolean
}

interface DayQualityGatePillProps {
  readonly dayKey: string
  readonly evaluation: QualityGateDayEvaluation
  readonly onAutoFix?: (dayKey: string) => Promise<void> | void
}

function DayQualityGatePill({
  dayKey,
  evaluation,
  onAutoFix,
}: DayQualityGatePillProps) {
  const [open, setOpen] = useState(false)
  const [isAutoFixing, setIsAutoFixing] = useState(false)

  const topFindingTitles = useMemo(() => {
    const titles: string[] = []
    const seen = new Set<string>()

    for (const entryEval of Object.values(evaluation.entriesById)) {
      for (const finding of entryEval.findings) {
        if (finding.overridden || seen.has(finding.title)) continue
        seen.add(finding.title)
        titles.push(finding.title)

        if (titles.length >= 4) {
          return titles
        }
      }
    }

    return titles
  }, [evaluation.entriesById])

  const hasBlocked = evaluation.totalBlocked > 0
  const hasWarnings = evaluation.totalWarnings > 0

  if (!hasBlocked && !hasWarnings) {
    return null
  }

  const blockedLabel = `${evaluation.totalBlocked} ${
    evaluation.totalBlocked === 1 ? 'bloqueio' : 'bloqueios'
  }`
  const warningLabel = `${evaluation.totalWarnings} ${
    evaluation.totalWarnings === 1 ? 'aviso' : 'avisos'
  }`

  const pillLabel =
    hasBlocked && hasWarnings
      ? `${blockedLabel} · ${warningLabel}`
      : hasBlocked
        ? blockedLabel
        : warningLabel

  const handleAutoFixClick = async () => {
    if (!onAutoFix || isAutoFixing) return

    setIsAutoFixing(true)

    try {
      await onAutoFix(dayKey)
      setOpen(false)
    } finally {
      setIsAutoFixing(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid={`day-quality-gate-pill-${dayKey}`}
          className={cn(
            'h-6 gap-1 rounded-md px-2 text-[11px] font-semibold shadow-2xs transition-colors',
            hasBlocked
              ? 'border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/15'
              : 'border-amber-500/50 bg-amber-500/15 text-amber-600 hover:bg-amber-500/20 dark:text-amber-400',
          )}
        >
          {hasBlocked ? (
            <ShieldAlert className="h-3 w-3 shrink-0" />
          ) : (
            <AlertTriangle className="h-3 w-3 shrink-0" />
          )}
          <span>{pillLabel}</span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        side="bottom"
        align="end"
        sideOffset={6}
        className="border-border bg-popover text-popover-foreground w-72 overflow-hidden rounded-lg p-0 shadow-md"
      >
        <div className="border-border flex items-center justify-between border-b px-3 py-2">
          <span className="text-foreground text-xs font-semibold">
            Qualidade do dia
          </span>
          <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
            {dayKey}
          </span>
        </div>

        <div className="space-y-2 px-3 py-2.5 text-xs">
          <div className="space-y-1">
            {hasBlocked && (
              <div className="text-destructive flex items-center gap-1.5 font-medium">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                <span>{blockedLabel} impedindo envio</span>
              </div>
            )}

            {hasWarnings && (
              <div className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{warningLabel} para revisão</span>
              </div>
            )}

            {evaluation.totalOverridden > 0 && (
              <div className="flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {evaluation.totalOverridden}{' '}
                  {evaluation.totalOverridden === 1
                    ? 'entrada justificada'
                    : 'entradas justificadas'}
                </span>
              </div>
            )}
          </div>

          {topFindingTitles.length > 0 && (
            <div className="border-border space-y-1 border-t pt-2">
              <p className="text-muted-foreground text-[10px] font-semibold tracking-wide uppercase">
                Regras acionadas
              </p>
              <ul className="text-muted-foreground space-y-0.5 text-[11px]">
                {topFindingTitles.map((title) => (
                  <li key={title} className="truncate">
                    • {title}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {evaluation.totalAutoFixable > 0 && onAutoFix !== undefined && (
          <div className="border-border bg-muted/20 border-t px-3 py-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`day-quality-gate-autofix-btn-${dayKey}`}
              disabled={isAutoFixing}
              onClick={() => {
                void handleAutoFixClick()
              }}
              className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground h-7 w-full justify-center gap-1.5 text-xs font-medium"
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isAutoFixing
                  ? 'Corrigindo...'
                  : `Corrigir auto-fixáveis (${evaluation.totalAutoFixable})`}
              </span>
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

function getResultStatusDotClass(mode: string | undefined): string | null {
  if (mode === undefined) return null
  if (mode === 'failure') return 'bg-destructive'
  if (mode === 'cancelled') return 'bg-amber-500'
  return 'bg-emerald-500'
}

interface DayAgentMenuActionItemProps {
  readonly action: AgentActionsContextValue['actions'][number]
  readonly dayKey: string
  readonly runningAttempt: AgentActionsContextValue['runner']['runningAttempt']
  readonly results: AgentActionsContextValue['runner']['results']
  readonly onSelect: (actionId: string) => void
}

function DayAgentMenuActionItem({
  action,
  dayKey,
  runningAttempt,
  results,
  onSelect,
}: DayAgentMenuActionItemProps) {
  const isActionRunningForDay =
    runningAttempt !== null &&
    runningAttempt.actionId === action.id &&
    runningAttempt.date === dayKey
  const previousForDay = results[makeAgentResultKey(action.id, dayKey)]
  const dotClass = getResultStatusDotClass(previousForDay?.mode)

  return (
    <Button
      type="button"
      variant="ghost"
      title={action.description}
      className={cn(
        'h-auto w-full justify-start gap-2 rounded-md px-2 py-1.5 text-left',
        isActionRunningForDay && 'bg-primary/5',
      )}
      onClick={() => onSelect(action.id)}
    >
      <AgentBrandIcon
        command={action.command}
        isSpinning={isActionRunningForDay}
        size="sm"
      />
      <span className="min-w-0 flex-1 truncate text-xs">{action.name}</span>
      {isActionRunningForDay && (
        <span className="text-primary shrink-0 text-[10px] font-medium">
          Executando…
        </span>
      )}
      {!isActionRunningForDay && dotClass !== null && (
        <span
          className={cn('size-1.5 shrink-0 rounded-full', dotClass)}
          aria-hidden="true"
        />
      )}
    </Button>
  )
}

function DayAgentSplitButton({
  dayKey,
  formattedDayLabel,
  aiContext,
}: {
  readonly dayKey: string
  readonly formattedDayLabel: string
  readonly aiContext: AgentActionsContextValue
}) {
  const [open, setOpen] = useState(false)
  const { actions, runner } = aiContext

  let primaryAction = actions.find((item) => item.id === 'day-close')

  if (!primaryAction) {
    primaryAction = actions.find((item) => item.id.length > 0)
  }

  if (!primaryAction) return null

  const secondaryActions = actions.filter(
    (item) => item.id !== primaryAction.id,
  )
  const builtinSecondary = secondaryActions.filter((item) => item.isBuiltin)
  const customSecondary = secondaryActions.filter((item) => !item.isBuiltin)

  const runningAttempt = runner.runningAttempt
  const isDayRunning = runningAttempt !== null && runningAttempt.date === dayKey
  const primaryResult =
    runner.results[makeAgentResultKey(primaryAction.id, dayKey)]
  const primaryDotClass = getResultStatusDotClass(primaryResult?.mode)

  const handleSelectMenuAction = (actionId: string) => {
    setOpen(false)
    aiContext.openResponse(actionId, dayKey)
  }

  const handlePrimaryClick = () => {
    setOpen(false)

    if (isDayRunning) {
      aiContext.openResponse(runningAttempt.actionId, dayKey)
      return
    }

    aiContext.openResponse(primaryAction.id, dayKey)
  }

  let primaryCommand = primaryAction.command

  if (isDayRunning) {
    primaryCommand = runningAttempt.agentCommand
  }

  let primaryLabel = primaryAction.name

  if (isDayRunning) {
    primaryLabel = `${runningAttempt.actionName}…`
  }

  let primaryTitle = `${primaryAction.name} (${formattedDayLabel})`

  if (isDayRunning && runner.progressText) {
    primaryTitle = runner.progressText
  }

  return (
    <div
      className={cn(
        'bg-background border-border text-foreground inline-flex h-6 items-center overflow-hidden rounded-md border transition-colors',
        isDayRunning && 'bg-accent/50',
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid={`day-ai-actions-btn-${dayKey}`}
        aria-label={`${primaryAction.name} para ${dayKey}`}
        title={primaryTitle}
        onClick={handlePrimaryClick}
        className="text-foreground hover:bg-accent hover:text-accent-foreground h-6 gap-1.5 rounded-none border-0 px-2 text-[11px] font-medium"
      >
        <AgentBrandIcon
          command={primaryCommand}
          isSpinning={isDayRunning}
          size="xs"
        />
        <span>{primaryLabel}</span>
        {!isDayRunning && primaryDotClass !== null && (
          <span
            className={cn('size-1.5 shrink-0 rounded-full', primaryDotClass)}
            aria-hidden="true"
          />
        )}
      </Button>

      {secondaryActions.length > 0 && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid={`day-ai-actions-menu-btn-${dayKey}`}
              aria-label={`Outras ações de IA para ${dayKey}`}
              title={`Outras ações de IA (${formattedDayLabel})`}
              className="border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground h-6 w-6 rounded-none border-0 border-l"
            >
              <ChevronDown className="h-3 w-3" />
            </Button>
          </PopoverTrigger>

          <PopoverContent
            side="bottom"
            align="start"
            sideOffset={6}
            className="w-64 overflow-hidden rounded-lg p-0"
          >
            <div className="border-border flex items-center justify-between border-b px-3 py-2">
              <span className="text-foreground truncate text-xs font-semibold">
                Agentes &amp; Comandos
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                title="Configurar agentes e comandos"
                aria-label="Configurar agentes e comandos"
                className="text-muted-foreground hover:text-foreground size-6 shrink-0"
                onClick={() => {
                  setOpen(false)
                  aiContext.openConfig(false, primaryAction.id)
                }}
              >
                <Settings2 className="size-3.5" />
              </Button>
            </div>

            <div className="flex max-h-72 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5">
              {builtinSecondary.length > 0 && (
                <>
                  {customSecondary.length > 0 && (
                    <span className="text-muted-foreground px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide uppercase">
                      Padrão
                    </span>
                  )}
                  {builtinSecondary.map((action) => (
                    <DayAgentMenuActionItem
                      key={action.id}
                      action={action}
                      dayKey={dayKey}
                      runningAttempt={runningAttempt}
                      results={runner.results}
                      onSelect={handleSelectMenuAction}
                    />
                  ))}
                </>
              )}

              {customSecondary.length > 0 && (
                <>
                  <span className="text-muted-foreground px-2 pt-1.5 pb-0.5 text-[10px] font-semibold tracking-wide uppercase">
                    Personalizados
                  </span>
                  {customSecondary.map((action) => (
                    <DayAgentMenuActionItem
                      key={action.id}
                      action={action}
                      dayKey={dayKey}
                      runningAttempt={runningAttempt}
                      results={runner.results}
                      onSelect={handleSelectMenuAction}
                    />
                  ))}
                </>
              )}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

export const TimeEntriesDayCard = React.memo(function TimeEntriesDayCard({
  day,
  entries,
  draftEntries = [],
  tempData,
  editingRowIds,
  columns,
  expandedRows,
  onExpandedChange,
  isGrouped = true,
  isPulling = false,
  onAcceptAllSuggestions,
  onDismissAllSuggestions,
  onAddNewEntry,
  onRowClick,
  onRowDoubleClick,
  focusedRowId,
  qualityGateDayEvaluation,
  onAutoFixDayQualityGate,
  compact = false,
}: TimeEntriesDayCardProps) {
  const dayKey = useMemo(() => getLocalDayKey(day), [day])
  const aiContext = useAgentActionsOptional()

  const persistedDayEntries: SuggestionRow[] = useMemo(() => {
    const safeTemp = tempData ? tempData : {}
    const list: SuggestionRow[] = []

    for (const entry of entries) {
      if (!entry.id) continue

      const changes = safeTemp[entry.id]
      if (changes === undefined && entry.timeStatus !== 'suggestion') {
        if (getEntryLocalDayKey(entry) !== dayKey) continue
        list.push(entry)
        continue
      }

      const merged: SuggestionRow = changes
        ? {
            ...entry,
            ...changes,
            isSuggestion: entry.timeStatus === 'suggestion',
          }
        : {
            ...entry,
            isSuggestion: true,
          }

      if (getEntryLocalDayKey(merged) !== dayKey) continue
      list.push(merged)
    }

    return list
  }, [entries, tempData, dayKey])

  const draftDayEntries: SuggestionRow[] = useMemo(() => {
    if (draftEntries.length === 0) return []

    const safeTemp = tempData ? tempData : {}
    const list: SuggestionRow[] = []

    for (const draft of draftEntries) {
      if (!draft.id) continue

      const changes = safeTemp[draft.id]
      const merged: SuggestionRow = changes ? { ...draft, ...changes } : draft

      if (getEntryLocalDayKey(merged) !== dayKey) continue
      list.push(merged)
    }

    return list
  }, [draftEntries, tempData, dayKey])

  const dayEntries: SuggestionRow[] = useMemo(() => {
    if (draftDayEntries.length === 0) return persistedDayEntries

    const seen = new Set<string>()
    const combined: SuggestionRow[] = []

    for (const item of persistedDayEntries) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      combined.push(item)
    }

    for (const draft of draftDayEntries) {
      if (seen.has(draft.id)) continue
      seen.add(draft.id)
      combined.push(draft)
    }

    return combined
  }, [persistedDayEntries, draftDayEntries])

  const groupedData = useMemo(() => {
    if (!isGrouped) return sortFlatEntries(dayEntries)
    return groupByIssue(dayEntries)
  }, [dayEntries, isGrouped])

  const suggestions = useMemo(() => {
    return dayEntries.filter((e) => e.isSuggestion)
  }, [dayEntries])

  const totalDaySeconds = useMemo(() => {
    return dayEntries
      .filter((e) => !e.isSuggestion && !e.isDraft)
      .reduce((acc, curr) => acc + (curr.timeSpent || 0) * 3600, 0)
  }, [dayEntries])

  const formattedDayTitle = useMemo(() => {
    const formatted = format(day, "EEEE, d 'de' MMMM", { locale: ptBR })
    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  }, [day])

  return (
    <div className={cn('flex flex-col', compact ? 'gap-1' : 'gap-3')}>
      <div
        className={cn(
          'flex flex-wrap items-center justify-between border-b',
          compact ? 'gap-1 pb-1' : 'gap-2 pb-3',
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3
            className={cn(
              'font-semibold tracking-tight',
              compact ? 'text-[11px] font-bold' : 'text-sm',
            )}
          >
            {formattedDayTitle}
          </h3>
          <span
            className={cn(
              'text-muted-foreground font-mono tabular-nums',
              compact ? 'text-[10px]' : 'text-xs',
            )}
          >
            {format(day, 'dd/MM/yyyy')}
          </span>
          {onAddNewEntry && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`day-add-entry-btn-${dayKey}`}
              className={cn(
                'text-primary hover:bg-primary/10 hover:text-primary border-primary/20 hover:border-primary/40 h-6 gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors',
                compact && 'h-5 px-1.5 text-[10px]',
              )}
              onClick={() => onAddNewEntry(day)}
              title="Adicionar nova entrada de tempo"
            >
              <Plus className={cn(compact ? 'h-2.5 w-2.5' : 'h-3 w-3')} />
              <span>Adicionar</span>
            </Button>
          )}
          {!compact && aiContext !== null && (
            <DayAgentSplitButton
              dayKey={dayKey}
              formattedDayLabel={format(day, 'dd/MM')}
              aiContext={aiContext}
            />
          )}
          {isPulling && (
            <span
              className="relative flex h-2 w-2"
              title="Sincronizando entradas de tempo..."
            >
              <span className="bg-primary absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" />
              <span className="bg-primary relative inline-flex h-2 w-2 rounded-full" />
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {!compact &&
            qualityGateDayEvaluation !== undefined &&
            (qualityGateDayEvaluation.totalBlocked > 0 ||
              qualityGateDayEvaluation.totalWarnings > 0) && (
              <DayQualityGatePill
                dayKey={dayKey}
                evaluation={qualityGateDayEvaluation}
                onAutoFix={onAutoFixDayQualityGate}
              />
            )}
          <Badge
            variant={totalDaySeconds > 0 ? 'secondary' : 'outline'}
            className={cn(
              'flex items-center gap-1 font-mono font-medium tabular-nums',
              compact ? 'h-4 px-1.5 text-[10px]' : 'text-xs',
            )}
          >
            <Clock
              className={cn('opacity-70', compact ? 'h-2.5 w-2.5' : 'h-3 w-3')}
            />
            <span>{formatSecondsToHMDisplay(totalDaySeconds)}</span>
          </Badge>
        </div>
      </div>

      <TimeEntrySuggestionBanner
        count={suggestions.length}
        suggestions={suggestions}
        onAcceptAll={
          onAcceptAllSuggestions
            ? () => onAcceptAllSuggestions(suggestions)
            : undefined
        }
        onDismissAll={
          onDismissAllSuggestions
            ? () => onDismissAllSuggestions(suggestions)
            : undefined
        }
      />

      <DataTable
        columns={columns}
        data={groupedData}
        expanded={expandedRows}
        onExpandedChange={onExpandedChange}
        onRowClick={onRowClick}
        onRowDoubleClick={onRowDoubleClick}
        focusedRowId={focusedRowId}
        editingRowIds={editingRowIds}
        compact={compact}
        getRowClassName={getTimeEntryRowClassName}
      />
    </div>
  )
})
