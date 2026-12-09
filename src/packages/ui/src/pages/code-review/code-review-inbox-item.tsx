import type { CodeReviewItemDTO } from '@rastrokit/application'
import type { ConfiguredFieldMapping } from '@rastrokit/sdk'
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  User,
  UserCheck,
  XCircle,
} from 'lucide-react'
import type { CSSProperties } from 'react'

import { DynamicIcon } from '@/components/mapping-config-modal'
import { Badge } from '@/components/ui/badge'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import {
  type ResolvedEntityMapping,
  resolveEntityMapping,
} from '@/hooks/use-field-mappings'
import { cn } from '@/lib/utils'

import type { ExtractedTaskRef } from './code-review-tasks'

export interface ResolvedRelatedTask {
  readonly sourceId: string
  readonly connectionInstanceId: string
  readonly title: string
  readonly statusId: string
  readonly statusName: string
  readonly priorityId: string | null
  readonly priorityName: string | null
  readonly trackerId: string | null
  readonly trackerName: string | null
  readonly assignedToName: string | null
  readonly authorName: string | null
  readonly projectName: string | null
  readonly url: string | null
  readonly origin: 'cache' | 'remote'
}

interface CodeReviewInboxItemProps {
  readonly item: CodeReviewItemDTO
  readonly isSelected: boolean
  readonly taskRefs: readonly ExtractedTaskRef[]
  readonly resolvedTasks: ReadonlyMap<string, ResolvedRelatedTask>
  readonly relatedItems: readonly CodeReviewItemDTO[]
  readonly mappings: Record<string, ConfiguredFieldMapping>
  readonly providerLogo: string | null
  readonly dataSourceLogoByConnectionId: ReadonlyMap<string, string>
  readonly relativeTime: string
  readonly onSelect: (id: string) => void
}

function buildMappingQuery(
  id: string | null,
  name: string | null,
): { id?: string; name?: string } | null {
  if (!id && !name) return null
  const out: { id?: string; name?: string } = {}
  if (id) out.id = id
  if (name) out.name = name
  return out
}

function toMappedBadgeStyle(
  resolved: ResolvedEntityMapping,
): CSSProperties | undefined {
  if (!resolved.backgroundColor && !resolved.textColor) return undefined
  return {
    backgroundColor: resolved.backgroundColor,
    color: resolved.textColor,
  }
}

function InlineMappedMeta({
  label,
  mapping,
}: {
  readonly label: string
  readonly mapping: ResolvedEntityMapping
}) {
  const customStyle = toMappedBadgeStyle(mapping)
  if (customStyle) {
    return (
      <span
        style={customStyle}
        className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] leading-none font-semibold"
      >
        {mapping.icon && (
          <DynamicIcon
            name={mapping.icon}
            color={mapping.badgeColor}
            className="size-2.5"
          />
        )}
        {label}
      </span>
    )
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1 truncate">
      {mapping.icon && (
        <DynamicIcon
          name={mapping.icon}
          color={mapping.badgeColor}
          className="size-2.5"
        />
      )}
      {label}
    </span>
  )
}

export function CodeReviewInboxItem({
  item,
  isSelected,
  taskRefs,
  resolvedTasks,
  relatedItems,
  mappings,
  providerLogo,
  dataSourceLogoByConnectionId,
  relativeTime,
  onSelect,
}: CodeReviewInboxItemProps) {
  const firstRef = taskRefs[0]
  let primaryTask: ResolvedRelatedTask | undefined = undefined
  if (firstRef) {
    primaryTask = resolvedTasks.get(firstRef.lookupId)
  }

  const extraTaskCount = taskRefs.length > 1 ? taskRefs.length - 1 : 0

  let extraTaskMappedDotColor: string | null = null
  if (extraTaskCount > 0) {
    for (let idx = 1; idx < taskRefs.length; idx += 1) {
      const ref = taskRefs[idx]
      if (!ref) continue
      const candidate = resolvedTasks.get(ref.lookupId)
      if (!candidate) continue
      const prioMap = resolveEntityMapping(
        buildMappingQuery(candidate.priorityId, candidate.priorityName),
        'priority',
        mappings,
      )
      if (prioMap.badgeColor) {
        extraTaskMappedDotColor = prioMap.badgeColor
        break
      }
    }
  }

  const primaryPriorityMap = primaryTask
    ? resolveEntityMapping(
        buildMappingQuery(primaryTask.priorityId, primaryTask.priorityName),
        'priority',
        mappings,
      )
    : {}
  const primaryTrackerMap = primaryTask
    ? resolveEntityMapping(
        buildMappingQuery(primaryTask.trackerId, primaryTask.trackerName),
        'tracker',
        mappings,
      )
    : {}
  const primaryStatusMap = primaryTask
    ? resolveEntityMapping(
        buildMappingQuery(primaryTask.statusId, primaryTask.statusName),
        'status',
        mappings,
      )
    : {}

  const hasHoverDetails = taskRefs.length > 0 || relatedItems.length > 0

  let primaryTaskLogo: string | null = null
  if (primaryTask) {
    const foundLogo = dataSourceLogoByConnectionId.get(
      primaryTask.connectionInstanceId,
    )
    if (foundLogo) primaryTaskLogo = foundLogo
  }

  const cardBody = (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      className={cn(
        'w-full cursor-pointer rounded-lg px-2.5 py-2 text-left transition-colors',
        isSelected
          ? 'bg-accent text-foreground'
          : 'hover:bg-muted/60 text-foreground/90',
      )}
    >
      {/* Row 1: 1-line truncated title + CI */}
      <div className="flex items-center justify-between gap-2">
        <span
          className="min-w-0 flex-1 truncate text-xs font-medium"
          title={item.title}
        >
          {item.title}
        </span>
        {item.pipelineStatus === 'failed' && (
          <XCircle className="text-destructive size-3.5 shrink-0" />
        )}
        {item.pipelineStatus === 'success' && (
          <CheckCircle2 className="size-3.5 shrink-0 text-emerald-500" />
        )}
      </div>

      {/* Row 2: Neutral metadata (only colored when user mapped it) + "+N tarefas" */}
      {(primaryTask || extraTaskCount > 0) && (
        <div className="text-muted-foreground mt-1 flex min-w-0 items-center gap-1.5 overflow-hidden text-[10.5px]">
          {primaryTaskLogo && (
            <img
              src={primaryTaskLogo}
              alt=""
              className="size-3 shrink-0 rounded-xs object-contain"
            />
          )}
          {primaryTask && primaryTask.priorityName && (
            <>
              <InlineMappedMeta
                label={primaryTask.priorityName}
                mapping={primaryPriorityMap}
              />
              <span className="text-muted-foreground/40">·</span>
            </>
          )}

          {primaryTask && primaryTask.trackerName && (
            <>
              <InlineMappedMeta
                label={primaryTask.trackerName}
                mapping={primaryTrackerMap}
              />
              <span className="text-muted-foreground/40">·</span>
            </>
          )}

          {primaryTask && (
            <span className="min-w-0 truncate">
              <InlineMappedMeta
                label={primaryTask.statusName}
                mapping={primaryStatusMap}
              />
            </span>
          )}

          {!primaryTask && firstRef && (
            <span className="font-mono">{firstRef.displayKey}</span>
          )}

          {extraTaskCount > 0 && (
            <span className="border-border/80 bg-muted/60 text-foreground/85 ml-auto inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-none font-medium">
              {extraTaskMappedDotColor && (
                <span
                  style={{ backgroundColor: extraTaskMappedDotColor }}
                  className="size-1.5 rounded-full"
                />
              )}
              +{extraTaskCount} {extraTaskCount === 1 ? 'tarefa' : 'tarefas'}
            </span>
          )}
        </div>
      )}

      {/* Row 3: Repo !number -> targetBranch + "+N rel" + time */}
      <div className="text-muted-foreground mt-1.5 flex items-center justify-between gap-1.5 text-[11px]">
        <div className="flex min-w-0 items-center gap-1 overflow-hidden">
          {providerLogo && (
            <img
              src={providerLogo}
              alt=""
              className="size-3 shrink-0 rounded-xs object-contain"
            />
          )}
          <span className="truncate">
            {item.repoName} {item.displayNumber}
          </span>
          {item.targetBranch && (
            <span className="border-border/70 bg-muted/40 text-muted-foreground shrink-0 rounded border px-1 py-0 font-mono text-[10px] leading-4">
              → {item.targetBranch}
            </span>
          )}
          {relatedItems.length > 0 && (
            <span className="border-primary/30 bg-primary/10 text-primary shrink-0 rounded border px-1 py-0 text-[10px] leading-4 font-medium">
              +{relatedItems.length} rel
            </span>
          )}
        </div>
        <span className="shrink-0 tabular-nums">{relativeTime}</span>
      </div>
    </button>
  )

  if (!hasHoverDetails) return cardBody

  const allDeliveryMrs = [item, ...relatedItems]

  return (
    <Tooltip delayDuration={350}>
      <TooltipTrigger asChild>{cardBody}</TooltipTrigger>
      <TooltipContent
        side="right"
        align="start"
        className="border-border bg-popover text-popover-foreground w-80 max-w-80 space-y-3 rounded-xl p-3 shadow-xl"
      >
        {taskRefs.length > 0 && (
          <div className="space-y-2.5">
            {taskRefs.map((ref, idx) => {
              const task = resolvedTasks.get(ref.lookupId)
              if (!task) {
                return (
                  <div
                    key={ref.lookupId}
                    className={cn(
                      'space-y-0.5',
                      idx > 0 && 'border-border/60 border-t pt-2',
                    )}
                  >
                    <div className="font-mono text-xs font-semibold">
                      {ref.displayKey}
                    </div>
                    <div className="text-muted-foreground text-[11px]">
                      Tarefa não encontrada nos DataSources conectados.
                    </div>
                  </div>
                )
              }

              const prioMap = resolveEntityMapping(
                buildMappingQuery(task.priorityId, task.priorityName),
                'priority',
                mappings,
              )
              const trackerMap = resolveEntityMapping(
                buildMappingQuery(task.trackerId, task.trackerName),
                'tracker',
                mappings,
              )
              const prioStyle = toMappedBadgeStyle(prioMap)
              const trackerStyle = toMappedBadgeStyle(trackerMap)
              const taskUrl = task.url
              const taskLogo = dataSourceLogoByConnectionId.get(
                task.connectionInstanceId,
              )

              return (
                <div
                  key={ref.lookupId}
                  className={cn(
                    'space-y-1.5',
                    idx > 0 && 'border-border/60 border-t pt-2.5',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      style={trackerStyle}
                      className={cn(
                        'inline-flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase',
                        trackerStyle
                          ? 'rounded px-1.5 py-0.5'
                          : 'text-muted-foreground',
                      )}
                    >
                      {trackerMap.icon && (
                        <DynamicIcon
                          name={trackerMap.icon}
                          color={trackerMap.badgeColor}
                          className="size-3"
                        />
                      )}
                      {task.trackerName ? task.trackerName : 'Tarefa'}
                    </span>

                    {task.priorityName && (
                      <Badge
                        variant="secondary"
                        style={prioStyle}
                        className="h-4 px-1.5 py-0 text-[10px] uppercase"
                      >
                        {prioMap.icon && (
                          <DynamicIcon
                            name={prioMap.icon}
                            color={prioMap.badgeColor}
                            className="size-2.5"
                          />
                        )}
                        {task.priorityName}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div className="text-foreground flex items-start gap-1.5 text-xs leading-snug font-semibold">
                      {taskLogo && (
                        <img
                          src={taskLogo}
                          alt=""
                          className="mt-0.5 size-3.5 shrink-0 rounded-xs object-contain"
                        />
                      )}
                      <span className="line-clamp-2">
                        {ref.displayKey} - {task.title}
                      </span>
                    </div>
                    {taskUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          window.open(taskUrl, '_blank', 'noopener,noreferrer')
                        }}
                        className="text-muted-foreground hover:text-primary mt-0.5 shrink-0 cursor-pointer"
                        title="Abrir tarefa"
                      >
                        <ExternalLink className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="text-muted-foreground grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 pt-0.5 text-[11px]">
                    <span>Status</span>
                    <span className="text-foreground/90 truncate font-medium">
                      {task.statusName}
                    </span>

                    {task.assignedToName && (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <UserCheck className="size-3" />
                          Responsável
                        </span>
                        <span className="text-foreground/90 truncate">
                          {task.assignedToName}
                        </span>
                      </>
                    )}

                    {task.authorName && (
                      <>
                        <span className="inline-flex items-center gap-1">
                          <User className="size-3" />
                          Autor
                        </span>
                        <span className="text-foreground/90 truncate">
                          {task.authorName}
                        </span>
                      </>
                    )}

                    {task.projectName && (
                      <>
                        <span>Projeto</span>
                        <span className="text-foreground/90 truncate">
                          {task.projectName}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* PRs & Target Branches section */}
        <div
          className={cn(
            'space-y-1.5',
            taskRefs.length > 0 && 'border-border/60 border-t pt-2.5',
          )}
        >
          <div className="text-muted-foreground flex items-center gap-1 text-[10.5px] font-medium">
            <GitBranch className="size-3" />
            <span>PRs & Branches Alvo ({allDeliveryMrs.length})</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {allDeliveryMrs.map((mr) => {
              const isCurrent = mr.id === item.id
              return (
                <button
                  key={mr.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect(mr.id)
                  }}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono text-[10.5px] transition-colors',
                    isCurrent
                      ? 'border-primary/50 bg-primary/10 text-foreground font-semibold'
                      : 'border-border bg-muted/40 hover:border-primary/40 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className="max-w-28 truncate">{mr.repoName}</span>
                  <span>{mr.displayNumber}</span>
                  {mr.targetBranch && <span>→ {mr.targetBranch}</span>}
                  {mr.pipelineStatus === 'success' && (
                    <CheckCircle2 className="size-3 text-emerald-500" />
                  )}
                  {mr.pipelineStatus === 'failed' && (
                    <XCircle className="text-destructive size-3" />
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </TooltipContent>
    </Tooltip>
  )
}
