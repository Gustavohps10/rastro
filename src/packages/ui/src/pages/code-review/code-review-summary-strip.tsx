import type { CodeReviewItemDTO } from '@rastrokit/application'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  GitMerge,
  GitPullRequest,
  XCircle,
} from 'lucide-react'
import { useMemo } from 'react'

import { cn } from '@/lib/utils'

export type CodeReviewQuickFilter =
  'all' | 'open' | 'needs-review' | 'ci-failed' | 'reviewed-today' | 'merged'

interface CodeReviewSummaryStripProps {
  readonly items: readonly CodeReviewItemDTO[]
  readonly quickFilter: CodeReviewQuickFilter
  readonly onSelectFilter: (filter: CodeReviewQuickFilter) => void
}

function isSameLocalDay(iso: string | null): boolean {
  if (!iso) return false
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return false
  const now = new Date()
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  )
}

export function CodeReviewSummaryStrip({
  items,
  quickFilter,
  onSelectFilter,
}: CodeReviewSummaryStripProps) {
  const stats = useMemo(() => {
    let openCount = 0
    let needsReviewCount = 0
    let ciFailedCount = 0
    let reviewedTodayCount = 0
    let mergedCount = 0
    let conflictsCount = 0
    const repoSet = new Set<string>()

    for (const item of items) {
      repoSet.add(`${item.connectionInstanceId}::${item.repoId}`)

      if (item.state === 'merged') {
        mergedCount += 1
        continue
      }

      if (item.state === 'open') {
        openCount += 1
        if (item.hasConflicts) conflictsCount += 1
        if (item.pipelineStatus === 'failed') ciFailedCount += 1
      }

      if (
        item.myReviewDecision !== null &&
        isSameLocalDay(item.myReviewDecidedAt)
      ) {
        reviewedTodayCount += 1
        continue
      }

      if (item.state === 'open' && !item.isAuthoredByMe) {
        needsReviewCount += 1
      }
    }

    return {
      openCount,
      needsReviewCount,
      ciFailedCount,
      reviewedTodayCount,
      mergedCount,
      conflictsCount,
      repoCount: repoSet.size,
    }
  }, [items])

  const handleToggle = (target: CodeReviewQuickFilter) => {
    if (quickFilter === target) {
      onSelectFilter('all')
      return
    }
    onSelectFilter(target)
  }

  return (
    <div className="border-border/70 bg-background/60 grid shrink-0 grid-cols-2 gap-2 border-b px-3 py-2 sm:grid-cols-3 lg:grid-cols-5">
      <button
        type="button"
        onClick={() => handleToggle('open')}
        className={cn(
          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
          quickFilter === 'open'
            ? 'border-primary bg-primary/10'
            : 'border-border/70 bg-card/50 hover:bg-muted/50',
        )}
      >
        <div>
          <div className="text-muted-foreground text-[11px] font-medium">
            MRs Abertos
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-foreground text-base font-semibold tabular-nums">
              {stats.openCount}
            </span>
            <span className="text-muted-foreground text-[10px]">
              em {stats.repoCount} repo(s)
            </span>
          </div>
        </div>
        <GitPullRequest className="text-primary size-4 shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => handleToggle('needs-review')}
        className={cn(
          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
          quickFilter === 'needs-review'
            ? 'border-primary bg-primary/10'
            : 'border-border/70 bg-card/50 hover:bg-muted/50',
        )}
      >
        <div>
          <div className="text-muted-foreground text-[11px] font-medium">
            Minha revisão
          </div>
          <div className="mt-0.5 flex items-baseline gap-1.5">
            <span className="text-foreground text-base font-semibold tabular-nums">
              {stats.needsReviewCount}
            </span>
            {stats.conflictsCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-500">
                <AlertTriangle className="size-2.5" />
                {stats.conflictsCount} conflito(s)
              </span>
            )}
          </div>
        </div>
        <Eye className="text-muted-foreground size-4 shrink-0" />
      </button>

      <button
        type="button"
        onClick={() => handleToggle('ci-failed')}
        className={cn(
          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
          quickFilter === 'ci-failed'
            ? 'border-destructive bg-destructive/10'
            : 'border-border/70 bg-card/50 hover:bg-muted/50',
        )}
      >
        <div>
          <div className="text-muted-foreground text-[11px] font-medium">
            CI falhando
          </div>
          <div
            className={cn(
              'mt-0.5 text-base font-semibold tabular-nums',
              stats.ciFailedCount > 0
                ? 'text-destructive'
                : 'text-muted-foreground',
            )}
          >
            {stats.ciFailedCount}
          </div>
        </div>
        <XCircle
          className={cn(
            'size-4 shrink-0',
            stats.ciFailedCount > 0
              ? 'text-destructive'
              : 'text-muted-foreground/60',
          )}
        />
      </button>

      <button
        type="button"
        onClick={() => handleToggle('reviewed-today')}
        className={cn(
          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
          quickFilter === 'reviewed-today'
            ? 'border-emerald-500 bg-emerald-500/10'
            : 'border-border/70 bg-card/50 hover:bg-muted/50',
        )}
      >
        <div>
          <div className="text-muted-foreground text-[11px] font-medium">
            Revisados hoje
          </div>
          <div className="mt-0.5 text-base font-semibold text-emerald-500 tabular-nums">
            {stats.reviewedTodayCount}
          </div>
        </div>
        <CheckCircle2 className="size-4 shrink-0 text-emerald-500" />
      </button>

      <button
        type="button"
        onClick={() => handleToggle('merged')}
        className={cn(
          'flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors',
          quickFilter === 'merged'
            ? 'border-primary bg-primary/10'
            : 'border-border/70 bg-card/50 hover:bg-muted/50',
        )}
      >
        <div>
          <div className="text-muted-foreground text-[11px] font-medium">
            Mesclados recentes
          </div>
          <div className="text-foreground mt-0.5 text-base font-semibold tabular-nums">
            {stats.mergedCount}
          </div>
        </div>
        <GitMerge className="text-muted-foreground size-4 shrink-0" />
      </button>
    </div>
  )
}
