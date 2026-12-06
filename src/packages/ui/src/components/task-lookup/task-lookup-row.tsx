'use client'

import { FolderKanban, Hash, User } from 'lucide-react'
import React, { memo } from 'react'

import type {
  ConnectionMetadataBundle,
  TaskLookupConnectionOption,
} from '@/components/task-lookup/task-lookup-types'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { SyncTaskRxDBDTO } from '@/local-db/schemas/tasks-sync-schema'
import { cleanTaskId } from '@/pages/time-entries/lib/time-entries-utils'

interface TaskLookupRowProps {
  index: number
  task: SyncTaskRxDBDTO
  connection: TaskLookupConnectionOption | undefined
  metadataBundle: ConnectionMetadataBundle | undefined
  myMemberId: string | null | undefined
  isSelected: boolean
  measureRef: (node: HTMLDivElement | null) => void
  onSelect: (task: SyncTaskRxDBDTO) => void
  onHover: (taskId: string) => void
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('pt-BR')
}

export const TaskLookupRow = memo(function TaskLookupRow({
  index,
  task,
  connection,
  metadataBundle,
  myMemberId,
  isSelected,
  measureRef,
  onSelect,
  onHover,
}: TaskLookupRowProps) {
  const displayId = cleanTaskId(task.sourceId || task.id)
  const formattedDate = formatShortDate(task.updatedAt)

  const myParticipant = myMemberId
    ? task.participants?.find((participant) => participant.id === myMemberId)
    : undefined

  const myRoleName = myParticipant?.role?.id
    ? metadataBundle?.roles.find((role) => role.id === myParticipant.role.id)
        ?.name
    : undefined

  return (
    <div
      ref={measureRef}
      data-index={index}
      data-testid="task-lookup-row"
      onClick={(event) => {
        event.stopPropagation()
        onSelect(task)
      }}
      onMouseEnter={() => onHover(task.id)}
      className={cn(
        'border-border/25 flex w-full cursor-pointer items-start justify-between gap-3 border-b px-4 py-3 transition-colors select-none',
        isSelected
          ? 'bg-primary/10 text-foreground border-l-primary border-l-2'
          : 'hover:bg-muted/40 text-foreground/90 border-l-2 border-l-transparent',
      )}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* Line 1: Provider logo + #sourceId + Title (natural height, up to 2 lines) */}
        <div className="flex items-start gap-2">
          <span className="border-border/60 bg-muted/60 text-foreground mt-0.5 inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] leading-none font-semibold">
            {connection?.logo ? (
              <img
                src={connection.logo}
                alt=""
                className="size-3.5 shrink-0 rounded-xs object-contain"
              />
            ) : (
              <Hash className="text-muted-foreground size-3 shrink-0" />
            )}
            <span>#{displayId}</span>
          </span>

          <span className="text-foreground line-clamp-2 min-w-0 flex-1 text-xs leading-snug font-medium break-words">
            {task.title}
          </span>
        </div>

        {/* Line 2: Agnostic metadata pills */}
        <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-[11px]">
          {task.projectName && (
            <span className="text-foreground/75 inline-flex max-w-[200px] items-center gap-1 truncate font-medium">
              <FolderKanban className="size-3 shrink-0 opacity-60" />
              <span className="truncate">{task.projectName}</span>
            </span>
          )}

          {task.status?.name && (
            <Badge
              variant="outline"
              className="border-border/60 bg-background/70 text-foreground/85 h-4.5 rounded px-1.5 text-[10px] font-medium"
            >
              {task.status.name}
            </Badge>
          )}

          {task.priority?.name && (
            <Badge
              variant="outline"
              className="border-border/50 bg-muted/30 text-muted-foreground h-4.5 rounded px-1.5 text-[10px] font-medium"
            >
              {task.priority.name}
            </Badge>
          )}

          {connection?.label && (
            <span className="bg-muted/50 text-muted-foreground inline-flex h-4.5 items-center rounded px-1.5 text-[10px] font-medium">
              {connection.label}
            </span>
          )}

          {myParticipant && (
            <Badge
              variant="outline"
              className="border-primary/40 text-primary h-4.5 gap-1 rounded px-1.5 text-[10px] font-semibold"
            >
              <User className="size-2.5" />
              <span>Eu{myRoleName ? ` · ${myRoleName}` : ''}</span>
            </Badge>
          )}
        </div>
      </div>

      {/* Right column: select hint or updatedAt */}
      <div className="flex shrink-0 flex-col items-end pt-0.5">
        {isSelected ? (
          <Badge className="bg-primary text-primary-foreground h-5 px-2 text-[10px] font-semibold">
            ↵ Selecionar
          </Badge>
        ) : (
          <span className="text-muted-foreground font-mono text-[10px] tabular-nums">
            {formattedDate}
          </span>
        )}
      </div>
    </div>
  )
})
