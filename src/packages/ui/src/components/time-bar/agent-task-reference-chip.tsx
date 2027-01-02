'use client'

import { useQuery } from '@tanstack/react-query'
import { MessageSquareDiff } from 'lucide-react'
import type { ReactNode } from 'react'

import { DataSourceLogo } from '@/components/datasource-logo'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { useSyncStore } from '@/stores/syncStore'

const TASK_REF_TOKEN_REGEX = /(#\d+|\b[A-Z][A-Z0-9]+-\d+\b)/g

export const EMPTY_REFERENCED_TASKS_MAP: ReadonlyMap<string, SyncTaskRxDBDTO> =
  new Map()

function normalizeReferenceToken(token: string): string {
  const trimmed = token.trim()

  if (trimmed.startsWith('#')) {
    return trimmed.slice(1)
  }

  return trimmed
}

export function extractTaskReferenceIds(texts: readonly string[]): string[] {
  const unique = new Set<string>()

  for (const text of texts) {
    if (!text) continue

    for (const match of text.matchAll(TASK_REF_TOKEN_REGEX)) {
      const token = match[1]
      if (!token) continue
      unique.add(normalizeReferenceToken(token))
    }
  }

  return Array.from(unique).sort((first, second) => first.localeCompare(second))
}

export function useReferencedTasksQuery(referencedIds: readonly string[]) {
  const db = useSyncStore((state) => state.db)
  const cacheKey = referencedIds.join(',')

  return useQuery({
    queryKey: ['agent-referenced-tasks', db ? db.name : 'none', cacheKey],
    enabled: db !== null && referencedIds.length > 0,
    queryFn: async (): Promise<ReadonlyMap<string, SyncTaskRxDBDTO>> => {
      if (!db || referencedIds.length === 0) {
        return EMPTY_REFERENCED_TASKS_MAP
      }

      const docs = await db.tasks
        .find({
          selector: {
            _deleted: false,
            sourceId: { $in: [...referencedIds] },
          },
        })
        .exec()

      const map = new Map<string, SyncTaskRxDBDTO>()

      for (const doc of docs) {
        const task = doc.toMutableJSON()

        if (!map.has(task.sourceId)) {
          map.set(task.sourceId, task)
        }
      }

      return map
    },
    staleTime: 60_000,
  })
}

function formatReferencePrefix(sourceId: string): string {
  if (/^\d+$/.test(sourceId)) {
    return `#${sourceId}`
  }

  return sourceId
}

export function AgentTaskReferenceChip({
  task,
  compact = false,
  idOnly = false,
}: {
  readonly task: SyncTaskRxDBDTO
  readonly compact?: boolean
  readonly idOnly?: boolean
}) {
  const refLabel = formatReferencePrefix(task.sourceId)
  const assigneeName = task.assignedTo?.name ? task.assignedTo.name : null
  const statusName = task.status.name ? task.status.name : null

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          data-testid={`task-ref-chip-${task.sourceId}`}
          className={cn(
            'border-border/70 bg-background/95 text-foreground inline-flex max-w-full items-center gap-1 rounded border align-middle font-normal shadow-2xs',
            compact
              ? 'mx-0.5 px-1.5 py-0 text-[11px]'
              : 'px-1.5 py-0.5 text-[11px]',
          )}
        >
          <DataSourceLogo
            connectionInstanceId={task.connectionInstanceId}
            dataSourceId={task.dataSourceId}
            className="size-3 shrink-0 rounded-xs"
            fallback={
              <MessageSquareDiff className="text-primary size-3 shrink-0" />
            }
          />
          <span className="shrink-0 font-mono text-[10px] font-medium">
            {refLabel}
          </span>
          {!idOnly && (
            <span
              className={cn(
                'truncate',
                compact ? 'max-w-[140px]' : 'max-w-[200px]',
              )}
            >
              {task.title}
            </span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" className="flex max-w-xs flex-col gap-0.5 p-2">
        <span className="text-xs font-medium">
          {refLabel} - {task.title}
        </span>
        {(statusName !== null || assigneeName !== null) && (
          <span className="text-[11px] opacity-80">
            {statusName !== null && statusName}
            {statusName !== null && assigneeName !== null && ' · '}
            {assigneeName !== null && assigneeName}
          </span>
        )}
      </TooltipContent>
    </Tooltip>
  )
}

export interface InlineTextWithTaskChipsProps {
  readonly text: string
  readonly tasksByRef: ReadonlyMap<string, SyncTaskRxDBDTO>
}

export function InlineTextWithTaskChips({
  text,
  tasksByRef,
}: InlineTextWithTaskChipsProps): ReactNode {
  if (tasksByRef.size === 0) return text

  const parts = text.split(TASK_REF_TOKEN_REGEX)
  if (parts.length <= 1) return text

  let matchedCount = 0

  for (const part of parts) {
    if (!part) continue
    if (/^#\d+$/.test(part) || /^[A-Z][A-Z0-9]+-\d+$/.test(part)) {
      const normalized = normalizeReferenceToken(part)
      if (tasksByRef.has(normalized)) {
        matchedCount += 1
      }
    }
  }

  if (matchedCount === 0) return text

  const useIdOnlyChips = matchedCount > 1

  const nodes = parts.map((part, index) => {
    if (!part) return null

    if (/^#\d+$/.test(part) || /^[A-Z][A-Z0-9]+-\d+$/.test(part)) {
      const normalized = normalizeReferenceToken(part)
      const task = tasksByRef.get(normalized)

      if (task) {
        return (
          <AgentTaskReferenceChip
            key={`${index}-${task.id}`}
            task={task}
            compact
            idOnly={useIdOnlyChips}
          />
        )
      }
    }

    return part
  })

  return nodes
}
