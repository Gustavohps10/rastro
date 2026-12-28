import { Shield, ShieldCheck } from 'lucide-react'
import { DateRange } from 'react-day-picker'

import { DatePickerWithRange } from '@/components'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { TimeEntriesSyncIndicator } from '@/pages/time-entries/components/time-entries-sync-indicator'

interface TimeEntriesHeaderProps {
  range: { from: Date; to: Date }
  onRangeChange: (range: DateRange | undefined) => void
  isSyncing?: boolean
  isPulling?: boolean
  isPushing?: boolean
  syncResult?: 'success' | 'error' | null
  syncErrorMessage?: string | null
  isGrouped?: boolean
  onToggleGrouped?: (grouped: boolean) => void
  hasActiveQualityGate?: boolean
  onOpenQualityGateSettings?: () => void
  compact?: boolean
}

export function TimeEntriesHeader({
  range,
  onRangeChange,
  isSyncing = false,
  isPulling = false,
  isPushing = false,
  syncResult = null,
  syncErrorMessage = null,
  isGrouped = true,
  onToggleGrouped,
  hasActiveQualityGate = false,
  onOpenQualityGateSettings,
  compact = false,
}: TimeEntriesHeaderProps) {
  return (
    <div
      className={cn(
        'mb-4 flex flex-wrap items-center justify-end gap-2.5',
        compact && 'mb-1 gap-1.5',
      )}
    >
      {!compact && onOpenQualityGateSettings && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="time-entries-quality-gate-btn"
          onClick={onOpenQualityGateSettings}
          title={
            hasActiveQualityGate
              ? 'Quality Gate ativo — configurar regras'
              : 'Configurar regras do Quality Gate'
          }
          className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground h-8 gap-1.5 px-2.5 text-xs font-medium shadow-2xs"
        >
          {hasActiveQualityGate ? (
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <Shield className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>Quality Gate</span>
          {hasActiveQualityGate && (
            <span
              className="size-1.5 shrink-0 rounded-full bg-emerald-500"
              aria-hidden="true"
            />
          )}
        </Button>
      )}
      {onToggleGrouped && (
        <div
          className={cn(
            'border-border/60 bg-background/50 flex h-8 items-center gap-2 rounded-md border px-2.5 shadow-2xs',
            compact && 'h-6 gap-1 px-1.5',
          )}
        >
          <Switch
            id="group-by-task-switch"
            checked={isGrouped}
            onCheckedChange={onToggleGrouped}
            className={compact ? 'scale-60' : 'scale-75'}
          />
          <Label
            htmlFor="group-by-task-switch"
            className={cn(
              'text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium select-none',
              compact && 'text-[10px]',
            )}
          >
            {compact ? 'Agrupar' : 'Agrupar por tarefa'}
          </Label>
        </div>
      )}

      <TimeEntriesSyncIndicator
        isSyncing={isSyncing}
        isPulling={isPulling}
        isPushing={isPushing}
        syncResult={syncResult}
        syncErrorMessage={syncErrorMessage}
      />

      <DatePickerWithRange
        date={{ from: range.from, to: range.to }}
        setDate={onRangeChange}
        className={compact ? 'origin-right scale-90' : undefined}
      />
    </div>
  )
}
