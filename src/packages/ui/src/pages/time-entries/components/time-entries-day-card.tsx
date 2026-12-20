import { ColumnDef, ExpandedState } from '@tanstack/react-table'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Clock, Plus } from 'lucide-react'
import * as React from 'react'
import { useMemo } from 'react'

import { DataTable } from '@/components/time-entries-table/data-table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  compact?: boolean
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
  compact = false,
}: TimeEntriesDayCardProps) {
  const dayKey = useMemo(() => getLocalDayKey(day), [day])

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
