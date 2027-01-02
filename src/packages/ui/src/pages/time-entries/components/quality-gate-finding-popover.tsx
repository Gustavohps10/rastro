'use client'

import type {
  QualityGateEntryEvaluation,
  QualityGateFinding,
  QualityGateOverrideReceipt,
  QualityGateQuickFix,
} from '@rastrokit/application'
import {
  AlertTriangle,
  ArrowLeftRight,
  Clock,
  Hash,
  MessageSquare,
  RefreshCcw,
  Scissors,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import React, { useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export const MAX_OVERRIDE_REASON_LENGTH = 600

export interface QualityGateFindingPopoverProps {
  readonly evaluation?: QualityGateEntryEvaluation
  readonly entryId: string
  readonly fallbackBlockedMessage?: string | null
  readonly compact?: boolean
  readonly prominent?: boolean
  readonly onApplyQuickFix?: (
    entryId: string,
    quickFix: QualityGateQuickFix,
  ) => Promise<void> | void
  readonly onApproveOverride?: (
    receipt: QualityGateOverrideReceipt,
  ) => Promise<void> | void
  readonly onRetrySync?: (entryId: string) => Promise<void> | void
}

type ResolvedGateVisualStatus = 'blocked' | 'warn' | 'overridden'

function resolveVisualStatus(
  evaluation: QualityGateEntryEvaluation | undefined,
  hasFallbackBlocked: boolean,
): ResolvedGateVisualStatus | null {
  if (!evaluation) {
    if (hasFallbackBlocked) return 'blocked'
    return null
  }

  if (evaluation.status === 'blocked' || evaluation.isPushBlocked) {
    return 'blocked'
  }

  if (evaluation.status === 'warn') {
    return 'warn'
  }

  if (evaluation.status === 'overridden') {
    return 'overridden'
  }

  if (evaluation.findings.length > 0) {
    return 'warn'
  }

  return null
}

function getHeaderTitle(status: ResolvedGateVisualStatus): string {
  switch (status) {
    case 'blocked':
      return 'Retido pelas regras de qualidade'
    case 'warn':
      return 'Avisos de qualidade'
    case 'overridden':
      return 'Liberado com justificativa'
  }
}

function getTriggerTestId(status: ResolvedGateVisualStatus): string {
  switch (status) {
    case 'blocked':
      return 'quality-gate-blocked-badge'
    case 'warn':
      return 'quality-gate-warn-badge'
    case 'overridden':
      return 'quality-gate-overridden-badge'
  }
}

function getFindingBadgeMeta(finding: QualityGateFinding): {
  readonly label: string
  readonly className: string
} {
  if (finding.overridden) {
    return {
      label: 'Justificado',
      className:
        'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
    }
  }

  if (finding.severity === 'error') {
    return {
      label: 'Bloqueio',
      className: 'border-destructive/40 bg-destructive/10 text-destructive',
    }
  }

  return {
    label: 'Aviso',
    className:
      'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400',
  }
}

function QuickFixIcon({
  kind,
}: {
  readonly kind: QualityGateQuickFix['kind']
}) {
  switch (kind) {
    case 'round_duration':
    case 'adjust_min_duration':
      return <Clock className="h-3 w-3 shrink-0" />
    case 'sanitize_comment':
      return <Sparkles className="h-3 w-3 shrink-0" />
    case 'split_entry':
      return <Scissors className="h-3 w-3 shrink-0" />
    case 'prefix_task_reference':
      return <Hash className="h-3 w-3 shrink-0" />
    case 'focus_comment':
      return <MessageSquare className="h-3 w-3 shrink-0" />
    case 'change_task':
      return <ArrowLeftRight className="h-3 w-3 shrink-0" />
  }
}

function shouldCloseAfterQuickFix(
  fix: QualityGateQuickFix,
  activeFindingsCount: number,
): boolean {
  if (
    fix.kind === 'focus_comment' ||
    fix.kind === 'change_task' ||
    fix.kind === 'split_entry'
  ) {
    return true
  }

  return activeFindingsCount <= 1
}

interface QualityGateTriggerIconProps {
  readonly visualStatus: ResolvedGateVisualStatus
  readonly iconSizeClass: string
}

function QualityGateTriggerIcon({
  visualStatus,
  iconSizeClass,
}: QualityGateTriggerIconProps) {
  switch (visualStatus) {
    case 'blocked':
      return <ShieldAlert className={cn(iconSizeClass, 'shrink-0')} />
    case 'warn':
      return <AlertTriangle className={cn(iconSizeClass, 'shrink-0')} />
    case 'overridden':
      return <ShieldCheck className={cn(iconSizeClass, 'shrink-0')} />
  }
}

export const QualityGateFindingPopover = React.memo(
  function QualityGateFindingPopover({
    evaluation,
    entryId,
    fallbackBlockedMessage,
    compact = false,
    prominent = false,
    onApplyQuickFix,
    onApproveOverride,
    onRetrySync,
  }: QualityGateFindingPopoverProps) {
    const [open, setOpen] = useState(false)
    const [overrideReason, setOverrideReason] = useState('')
    const [isSubmittingOverride, setIsSubmittingOverride] = useState(false)
    const [isRetryingSync, setIsRetryingSync] = useState(false)
    const [applyingFixKey, setApplyingFixKey] = useState<string | null>(null)

    const trimmedFallbackMessage = fallbackBlockedMessage
      ? fallbackBlockedMessage.trim()
      : ''
    const hasFallbackBlocked = trimmedFallbackMessage.length > 0
    const visualStatus = resolveVisualStatus(evaluation, hasFallbackBlocked)

    if (visualStatus === null) {
      return null
    }

    const findings = evaluation ? evaluation.findings : []
    const activeFindingsCount = findings.filter(
      (item) => !item.overridden,
    ).length
    const badgeCount =
      activeFindingsCount > 0 ? activeFindingsCount : findings.length
    const headerTitle = getHeaderTitle(visualStatus)
    const triggerTestId = getTriggerTestId(visualStatus)

    const canOverride =
      evaluation !== undefined &&
      evaluation.isPushBlocked &&
      evaluation.allowOverrideWithReason &&
      onApproveOverride !== undefined
    const minReasonLength = evaluation ? evaluation.minOverrideReasonLength : 10
    const trimmedReason = overrideReason.trim()
    const canSubmitOverride =
      canOverride &&
      trimmedReason.length >= minReasonLength &&
      trimmedReason.length <= MAX_OVERRIDE_REASON_LENGTH &&
      !isSubmittingOverride

    const handleOpenChange = (nextOpen: boolean) => {
      if (!nextOpen) {
        setOverrideReason('')
      }

      setOpen(nextOpen)
    }

    const handleQuickFixClick = async (
      findingKey: string,
      quickFix: QualityGateQuickFix,
    ) => {
      if (!onApplyQuickFix || applyingFixKey !== null) return

      const fixKey = `${findingKey}:${quickFix.kind}`
      setApplyingFixKey(fixKey)

      try {
        await onApplyQuickFix(entryId, quickFix)

        if (shouldCloseAfterQuickFix(quickFix, activeFindingsCount)) {
          setOpen(false)
        }
      } finally {
        setApplyingFixKey(null)
      }
    }

    const handleSubmitOverride = async (
      event: React.FormEvent<HTMLFormElement>,
    ) => {
      event.preventDefault()

      if (!canSubmitOverride || !evaluation || !onApproveOverride) return

      setIsSubmittingOverride(true)

      try {
        await onApproveOverride({
          entryId: evaluation.entryId,
          ruleIds: [...evaluation.activeErrorRuleIds],
          reason: trimmedReason.slice(0, MAX_OVERRIDE_REASON_LENGTH),
          contentFingerprint: evaluation.contentFingerprint,
          approvedAt: new Date().toISOString(),
        })
        setOverrideReason('')
        setOpen(false)
      } finally {
        setIsSubmittingOverride(false)
      }
    }

    const handleRetryFallbackSync = async () => {
      if (!onRetrySync || isRetryingSync) return

      setIsRetryingSync(true)

      try {
        await onRetrySync(entryId)
        setOpen(false)
      } finally {
        setIsRetryingSync(false)
      }
    }

    const triggerColorClass =
      visualStatus === 'blocked'
        ? 'border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/15'
        : visualStatus === 'warn'
          ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 hover:bg-amber-500/20 dark:text-amber-400'
          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400'

    const iconSizeClass = compact ? 'h-2.5 w-2.5' : 'h-3 w-3'

    const showGateLabel = !compact && (prominent || visualStatus === 'blocked')
    const showBadgeCount = badgeCount > 0 && visualStatus !== 'overridden'

    return (
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={triggerTestId}
            aria-label={headerTitle}
            title={headerTitle}
            onClick={(event) => {
              event.stopPropagation()
            }}
            onDoubleClick={(event) => {
              event.stopPropagation()
            }}
            className={cn(
              'font-semibold shadow-2xs transition-colors',
              triggerColorClass,
              compact
                ? 'h-4 gap-0.5 rounded-sm px-1 text-[9px]'
                : prominent
                  ? 'h-6 gap-1 rounded-md px-2 text-[10px]'
                  : 'h-5 gap-1 rounded-md px-1.5 text-[10px]',
            )}
          >
            <QualityGateTriggerIcon
              visualStatus={visualStatus}
              iconSizeClass={iconSizeClass}
            />
            {showGateLabel && <span>Gate</span>}
            {showBadgeCount && (
              <span className="font-mono tabular-nums">{badgeCount}</span>
            )}
          </Button>
        </PopoverTrigger>

        <PopoverContent
          side="bottom"
          align="center"
          sideOffset={6}
          onClick={(event) => {
            event.stopPropagation()
          }}
          onDoubleClick={(event) => {
            event.stopPropagation()
          }}
          className="border-border bg-popover text-popover-foreground w-80 overflow-hidden rounded-lg p-0 shadow-md sm:w-96"
        >
          <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-2.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={cn(
                  'shrink-0',
                  visualStatus === 'blocked' && 'text-destructive',
                  visualStatus === 'warn' &&
                    'text-amber-600 dark:text-amber-400',
                  visualStatus === 'overridden' &&
                    'text-emerald-600 dark:text-emerald-400',
                )}
              >
                <QualityGateTriggerIcon
                  visualStatus={visualStatus}
                  iconSizeClass={iconSizeClass}
                />
              </span>
              <span className="text-foreground truncate text-xs font-semibold">
                {headerTitle}
              </span>
            </div>

            {findings.length > 0 && (
              <Badge
                variant="outline"
                className="border-border text-muted-foreground shrink-0 font-mono text-[10px] tabular-nums"
              >
                {findings.length} {findings.length === 1 ? 'regra' : 'regras'}
              </Badge>
            )}
          </div>

          <div className="divide-border max-h-72 divide-y overflow-y-auto overscroll-contain">
            {findings.length === 0 && hasFallbackBlocked && (
              <div className="space-y-2 px-3 py-2.5">
                <div className="space-y-1">
                  <p className="text-foreground text-xs font-medium">
                    Envio retido pelas regras de qualidade
                  </p>
                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {trimmedFallbackMessage}
                  </p>
                </div>

                {onRetrySync !== undefined && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="quality-gate-fallback-retry-btn"
                    disabled={isRetryingSync}
                    onClick={() => {
                      void handleRetryFallbackSync()
                    }}
                    className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground h-7 gap-1.5 px-2 text-[11px] font-medium"
                  >
                    <RefreshCcw
                      className={cn(
                        'h-3 w-3 shrink-0',
                        isRetryingSync && 'animate-spin',
                      )}
                    />
                    <span>{isRetryingSync ? 'Reenviando...' : 'Reenviar'}</span>
                  </Button>
                )}
              </div>
            )}

            {findings.map((finding, index) => {
              const badgeMeta = getFindingBadgeMeta(finding)
              const findingKey = `${finding.ruleId}-${index}`

              return (
                <div key={findingKey} className="space-y-2 px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-foreground min-w-0 flex-1 text-xs leading-snug font-semibold">
                      {finding.title}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        'shrink-0 px-1.5 py-0 text-[10px] font-semibold',
                        badgeMeta.className,
                      )}
                    >
                      {badgeMeta.label}
                    </Badge>
                  </div>

                  <p className="text-muted-foreground text-xs leading-relaxed">
                    {finding.message}
                  </p>

                  {!finding.overridden &&
                    finding.quickFixes.length > 0 &&
                    onApplyQuickFix !== undefined && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {finding.quickFixes.map((quickFix) => {
                          const fixKey = `${findingKey}:${quickFix.kind}`
                          const isApplying = applyingFixKey === fixKey

                          return (
                            <Button
                              key={quickFix.kind}
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`quality-gate-quickfix-${quickFix.kind}`}
                              disabled={applyingFixKey !== null}
                              onClick={() => {
                                void handleQuickFixClick(findingKey, quickFix)
                              }}
                              className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground h-7 gap-1.5 px-2 text-[11px] font-medium"
                            >
                              <QuickFixIcon kind={quickFix.kind} />
                              <span>
                                {isApplying ? 'Aplicando...' : quickFix.label}
                              </span>
                            </Button>
                          )
                        })}
                      </div>
                    )}
                </div>
              )
            })}
          </div>

          {evaluation !== undefined && evaluation.overrideReceipt !== null && (
            <div
              data-testid="quality-gate-override-receipt"
              className="border-border bg-muted/30 space-y-1 border-t px-3 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Justificativa registrada</span>
              </div>
              <p className="text-foreground text-xs leading-relaxed">
                {evaluation.overrideReceipt.reason}
              </p>
            </div>
          )}

          {canOverride && (
            <form
              onSubmit={handleSubmitOverride}
              className="border-border bg-muted/20 space-y-2 border-t px-3 py-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-foreground text-[11px] font-semibold">
                  Enviar com justificativa
                </span>
                <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
                  {trimmedReason.length}/{minReasonLength}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Input
                  data-testid="quality-gate-override-reason-input"
                  value={overrideReason}
                  maxLength={MAX_OVERRIDE_REASON_LENGTH}
                  onChange={(event) => {
                    setOverrideReason(event.target.value)
                  }}
                  placeholder={`Motivo (mín. ${minReasonLength} caracteres)...`}
                  className="bg-background h-8 min-w-0 flex-1 text-xs"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  data-testid="quality-gate-override-submit-btn"
                  disabled={!canSubmitOverride}
                  className="border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground h-8 shrink-0 px-2.5 text-xs font-medium"
                >
                  {isSubmittingOverride ? 'Liberando...' : 'Liberar'}
                </Button>
              </div>
            </form>
          )}
        </PopoverContent>
      </Popover>
    )
  },
)
